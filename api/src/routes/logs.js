import { Router } from 'express';
import pool from '../db.js';
import { autenticar, exigirPerfil } from '../middleware/auth.js';

const router = Router();
router.use(autenticar, exigirPerfil('admin'));

/** GET /api/logs?tabela=&acao=&id_usuario=&pagina=&limite= */
router.get('/', async (req, res, next) => {
  try {
    const { tabela, acao, id_usuario, pagina = 1, limite = 50 } = req.query;
    const where = ['1=1'];
    const params = [];

    if (tabela) { where.push('l.tabela_afetada = ?'); params.push(tabela); }
    if (acao) { where.push('l.acao = ?'); params.push(acao); }
    if (id_usuario) { where.push('l.id_usuario = ?'); params.push(Number(id_usuario)); }

    const limiteNum = Math.min(Number(limite) || 50, 200);
    const offset = (Math.max(Number(pagina) || 1, 1) - 1) * limiteNum;

    const [rows] = await pool.query(
      `SELECT l.*, u.nome AS nome_usuario, u.email AS email_usuario
         FROM sipre_logs_auditoria l
         LEFT JOIN sipre_usuarios u ON u.id_usuario = l.id_usuario
        WHERE ${where.join(' AND ')}
        ORDER BY l.data_hora DESC
        LIMIT ? OFFSET ?`,
      [...params, limiteNum, offset]
    );

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total FROM sipre_logs_auditoria l WHERE ${where.join(' AND ')}`,
      params
    );

    res.json({ dados: rows, total, pagina: Number(pagina), limite: limiteNum });
  } catch (err) {
    next(err);
  }
});

export default router;
