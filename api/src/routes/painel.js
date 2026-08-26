import { Router } from 'express';
import pool from '../db.js';
import { autenticar, exigirPerfil } from '../middleware/auth.js';

const router = Router();
router.use(autenticar);

/** GET /api/painel/geral — admin only */
router.get('/geral', exigirPerfil('admin'), async (req, res, next) => {
  try {
    const [[{ total_base }]] = await pool.query(
      `SELECT COUNT(*) AS total_base FROM sipre_estudantes_base WHERE ativo_base=1`
    );
    const [[{ total_registrado }]] = await pool.query(
      `SELECT COUNT(*) AS total_registrado
         FROM sipre_registros_censo rc
         JOIN sipre_estudantes_base eb ON eb.id_estudante=rc.id_estudante
        WHERE eb.ativo_base=1`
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

    const [[{ total_baixa_freq }]] = await pool.query(
      `SELECT COUNT(*) AS total_baixa_freq FROM sipre_estudantes_base WHERE ativo_base=1 AND frequencia_1tri = 'BAIXA FREQUÊNCIA'`
    );

    const [[{ baixa_freq_pendentes }]] = await pool.query(
      `SELECT COUNT(*) AS baixa_freq_pendentes
         FROM sipre_estudantes_base eb
         LEFT JOIN sipre_registros_censo rc ON rc.id_estudante = eb.id_estudante
        WHERE eb.ativo_base=1 AND eb.frequencia_1tri = 'BAIXA FREQUÊNCIA'
          AND (rc.baixa_frequencia_verificada IS NULL OR rc.baixa_frequencia_verificada = 0)`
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
      total_baixa_freq,
      baixa_freq_pendentes,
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
              (SELECT COUNT(*) FROM sipre_estudantes_base WHERE id_escola = e.id_escola AND ativo_base=1) AS total_base,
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

/** GET /api/painel/registros — lista paginada de registros do censo
 *  Query: id_escola, id_usuario, situacao, busca, pagina, limite
 */
router.get('/registros', exigirPerfil('admin'), async (req, res, next) => {
  try {
    const { id_escola, id_usuario, situacao, busca, pagina = 1, limite = 50 } = req.query;
    const where = ['1=1'];
    const params = [];

    if (id_escola) { where.push('rc.id_escola = ?'); params.push(Number(id_escola)); }
    if (id_usuario) { where.push('rc.id_usuario_registro = ?'); params.push(Number(id_usuario)); }
    if (situacao) { where.push('rc.situacao_censo = ?'); params.push(situacao); }
    if (busca) {
      where.push('(eb.nome_completo LIKE ? OR rc.novo_nome_completo LIKE ?)');
      params.push(`%${busca}%`, `%${busca}%`);
    }

    const limiteNum = Math.min(Number(limite) || 50, 200);
    const offset = (Math.max(Number(pagina) || 1, 1) - 1) * limiteNum;

    const [rows] = await pool.query(
      `SELECT rc.id_registro, rc.situacao_censo, rc.estudante_novo,
              rc.caso_conferencia, rc.registrado_em, rc.atualizado_em,
              rc.turma_original, rc.turma_informada_censo,
              COALESCE(eb.nome_completo, rc.novo_nome_completo) AS nome_estudante,
              rc.id_estudante,
              e.id_escola, e.nome_escola,
              u.id_usuario, u.nome AS nome_usuario, u.email AS email_usuario
         FROM sipre_registros_censo rc
         LEFT JOIN sipre_estudantes_base eb ON eb.id_estudante = rc.id_estudante
         JOIN sipre_escolas e ON e.id_escola = rc.id_escola
         LEFT JOIN sipre_usuarios u ON u.id_usuario = rc.id_usuario_registro
        WHERE ${where.join(' AND ')}
        ORDER BY rc.atualizado_em DESC
        LIMIT ? OFFSET ?`,
      [...params, limiteNum, offset]
    );

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total
         FROM sipre_registros_censo rc
         LEFT JOIN sipre_estudantes_base eb ON eb.id_estudante = rc.id_estudante
        WHERE ${where.join(' AND ')}`,
      params
    );

    res.json({ dados: rows, total, pagina: Number(pagina), limite: limiteNum });
  } catch (err) {
    next(err);
  }
});

/** GET /api/painel/equipe — estatísticas de produtividade por usuário */
router.get('/equipe', exigirPerfil('admin'), async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT u.id_usuario, u.nome, u.email, u.perfil, u.ativo,
              COUNT(rc.id_registro) AS total_registros,
              COUNT(DISTINCT rc.id_escola) AS total_escolas,
              SUM(CASE WHEN rc.estudante_novo = 1 THEN 1 ELSE 0 END) AS registros_novos,
              SUM(CASE WHEN rc.situacao_censo = 'presente' THEN 1 ELSE 0 END) AS marcou_presente,
              SUM(CASE WHEN rc.situacao_censo IN ('ausente','falta_muito','nunca_frequentou') THEN 1 ELSE 0 END) AS marcou_ausente,
              MAX(rc.atualizado_em) AS ultimo_registro
         FROM sipre_usuarios u
         LEFT JOIN sipre_registros_censo rc ON rc.id_usuario_registro = u.id_usuario
        WHERE u.ativo = 1
        GROUP BY u.id_usuario, u.nome, u.email, u.perfil, u.ativo
        ORDER BY total_registros DESC, u.nome`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

export default router;
