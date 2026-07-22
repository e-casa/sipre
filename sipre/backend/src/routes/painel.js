import { Router } from 'express';
import pool from '../db.js';
import { autenticar, exigirPerfil } from '../middleware/auth.js';

const router = Router();
router.use(autenticar);

/** GET /api/painel/geral — admin only */
router.get('/geral', exigirPerfil('admin'), async (req, res, next) => {
  try {
    const [[{ total_base }]] = await pool.query(
      `SELECT COUNT(*) AS total_base FROM sipre_estudantes_base`
    );
    const [[{ total_registrado }]] = await pool.query(
      `SELECT COUNT(*) AS total_registrado FROM sipre_registros_censo WHERE id_estudante IS NOT NULL`
    );

    const [porSituacao] = await pool.query(
      `SELECT situacao_censo, COUNT(*) AS total
         FROM sipre_registros_censo
        GROUP BY situacao_censo`
    );

    const [[{ total_novos }]] = await pool.query(
      `SELECT COUNT(*) AS total_novos FROM sipre_registros_censo WHERE estudante_novo = 1`
    );
    const [[{ total_conferencia }]] = await pool.query(
      `SELECT COUNT(*) AS total_conferencia FROM sipre_registros_censo WHERE caso_conferencia = 1`
    );
    const [[{ total_pcd }]] = await pool.query(
      `SELECT COUNT(*) AS total_pcd FROM sipre_registros_censo WHERE pcd_censo = 'sim'`
    );
    const [[{ total_pcd_laudo }]] = await pool.query(
      `SELECT COUNT(*) AS total_pcd_laudo
         FROM sipre_registros_censo
        WHERE pcd_censo = 'sim' AND possui_laudo = 'sim'`
    );

    const [[{ escolas_total }]] = await pool.query(
      `SELECT COUNT(*) AS escolas_total FROM sipre_escolas WHERE ativa = 1`
    );
    const [[{ escolas_finalizadas }]] = await pool.query(
      `SELECT COUNT(*) AS escolas_finalizadas FROM sipre_fechamento_escola WHERE status = 'finalizado'`
    );

    const situacoes = Object.fromEntries(porSituacao.map(r => [r.situacao_censo, r.total]));

    const percentual_geral = total_base > 0
      ? Math.round((total_registrado / total_base) * 10000) / 100
      : 0;

    res.json({
      total_base,
      total_registrado,
      percentual_geral,
      presentes: situacoes.presente || 0,
      ausentes: situacoes.ausente || 0,
      falta_muito: situacoes.falta_muito || 0,
      nunca_frequentou: situacoes.nunca_frequentou || 0,
      remanejados: situacoes.remanejado_turma || 0,
      transferidos: situacoes.transferido_escola || 0,
      total_novos,
      total_conferencia,
      total_pcd,
      total_pcd_laudo,
      escolas_total,
      escolas_finalizadas,
      escolas_pendentes: escolas_total - escolas_finalizadas,
    });
  } catch (err) {
    next(err);
  }
});

/** GET /api/painel/por-escola — admin only */
router.get('/por-escola', exigirPerfil('admin'), async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT e.id_escola, e.nome_escola, e.codigo_escola,
              COALESCE(f.status, 'aberto') AS status_fechamento,
              (SELECT COUNT(*) FROM sipre_estudantes_base WHERE id_escola = e.id_escola) AS total_base,
              (SELECT COUNT(*) FROM sipre_registros_censo  WHERE id_escola = e.id_escola AND id_estudante IS NOT NULL) AS total_registrado,
              (SELECT COUNT(*) FROM sipre_registros_censo  WHERE id_escola = e.id_escola AND caso_conferencia = 1) AS total_conferencia,
              (SELECT COUNT(*) FROM sipre_registros_censo  WHERE id_escola = e.id_escola AND estudante_novo = 1) AS total_novos
         FROM sipre_escolas e
         LEFT JOIN sipre_fechamento_escola f ON f.id_escola = e.id_escola
        WHERE e.ativa = 1
        ORDER BY e.nome_escola`
    );

    const enriched = rows.map(r => ({
      ...r,
      percentual: r.total_base > 0
        ? Math.round((r.total_registrado / r.total_base) * 10000) / 100
        : 0,
    }));

    res.json(enriched);
  } catch (err) {
    next(err);
  }
});

export default router;
