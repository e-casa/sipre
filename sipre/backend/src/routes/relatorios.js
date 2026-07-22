import { Router } from 'express';
import { autenticar, exigirPerfil } from '../middleware/auth.js';
import { gerarExcelConsolidado } from '../services/excel.js';
import { gerarPdfEscola } from '../services/pdf.js';
import pool from '../db.js';

const router = Router();
router.use(autenticar);

/** GET /api/relatorios/excel?id_escola=  — admin: todas; acompanhamento: só suas */
router.get('/excel', async (req, res, next) => {
  try {
    const idEscola = req.query.id_escola ? Number(req.query.id_escola) : null;

    // Acompanhamento só pode exportar de escolas vinculadas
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

/** GET /api/relatorios/pdf/:id_escola?tipo=todos|presentes|ausentes|novos|conferencia|pendencias */
router.get('/pdf/:id_escola', async (req, res, next) => {
  try {
    const idEscola = Number(req.params.id_escola);
    const tipo = req.query.tipo || 'todos';

    if (req.user.perfil !== 'admin') {
      const [acl] = await pool.query(
        `SELECT 1 FROM sipre_usuario_escola WHERE id_usuario = ? AND id_escola = ?`,
        [req.user.id, idEscola]
      );
      if (!acl.length) return res.status(403).json({ error: 'Acesso negado' });
    }

    const buffer = await gerarPdfEscola({ id_escola: idEscola, tipo });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="sipre_${idEscola}_${tipo}.pdf"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

export default router;
