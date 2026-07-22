import { Router } from 'express';
import { autenticar } from '../middleware/auth.js';
import { gerarExcelConsolidado } from '../services/excel.js';
import { gerarTermoFinalEscola } from '../services/pdf.js';
import pool from '../db.js';

const router = Router();
router.use(autenticar);

/** GET /api/relatorios/excel?id_escola= */
router.get('/excel', async (req, res, next) => {
  try {
    const idEscola = req.query.id_escola ? Number(req.query.id_escola) : null;

    if (req.user.perfil !== 'admin') {
      if (!idEscola) return res.status(400).json({ error: 'id_escola obrigatório' });
      const [acl] = await pool.query(
        `SELECT 1 FROM sipre_usuario_escola WHERE id_usuario = ? AND id_escola = ?`,
        [req.user.id, idEscola]
      );
      if (!acl.length) return res.status(403).json({ error: 'Acesso negado' });
    }

    const buffer = await gerarExcelConsolidado({ id_escola: idEscola });
    const nome = idEscola ? `sipre_escola_${idEscola}.xlsx` : 'sipre_consolidado.xlsx';
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${nome}"`);
    res.send(Buffer.from(buffer));
  } catch (err) {
    next(err);
  }
});

/** GET /api/relatorios/termo-final/:id_escola — só funciona se escola estiver finalizada */
router.get('/termo-final/:id_escola', async (req, res, next) => {
  try {
    const idEscola = Number(req.params.id_escola);

    if (req.user.perfil !== 'admin') {
      const [acl] = await pool.query(
        `SELECT 1 FROM sipre_usuario_escola WHERE id_usuario = ? AND id_escola = ?`,
        [req.user.id, idEscola]
      );
      if (!acl.length) return res.status(403).json({ error: 'Acesso negado' });
    }

    const buffer = await gerarTermoFinalEscola({ id_escola: idEscola });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="sipre_termo_${idEscola}.pdf"`);
    res.send(buffer);
  } catch (err) {
    if (err.message?.includes('não está finalizada')) {
      return res.status(409).json({ error: err.message });
    }
    next(err);
  }
});

export default router;
