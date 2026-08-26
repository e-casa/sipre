import { Router } from 'express';
import { z } from 'zod';
import pool from '../db.js';
import { autenticar, exigirPerfil } from '../middleware/auth.js';
import { logAuditoria } from '../services/audit.js';

const router = Router();
router.use(autenticar);

/** GET /api/escolas — admin: todas; acompanhamento: vinculadas */
router.get('/', async (req, res, next) => {
  try {
    let rows;
    if (req.user.perfil === 'admin') {
      [rows] = await pool.query(
        `SELECT e.id_escola, e.codigo_escola, e.nome_escola, e.email_institucional, e.ativa,
                COALESCE(f.status, 'aberto') AS status_fechamento,
                (SELECT COUNT(*) FROM sipre_estudantes_base WHERE id_escola = e.id_escola AND ativo_base=1) AS total_base,
                (SELECT COUNT(*) FROM sipre_registros_censo  WHERE id_escola = e.id_escola) AS total_censo
           FROM sipre_escolas e
           LEFT JOIN sipre_fechamento_escola f ON f.id_escola = e.id_escola
          ORDER BY e.nome_escola`
      );
    } else {
      [rows] = await pool.query(
        `SELECT e.id_escola, e.codigo_escola, e.nome_escola, e.email_institucional, e.ativa,
                COALESCE(f.status, 'aberto') AS status_fechamento,
                (SELECT COUNT(*) FROM sipre_estudantes_base WHERE id_escola = e.id_escola AND ativo_base=1) AS total_base,
                (SELECT COUNT(*) FROM sipre_registros_censo  WHERE id_escola = e.id_escola) AS total_censo
           FROM sipre_escolas e
           JOIN sipre_usuario_escola ue ON ue.id_escola = e.id_escola
           LEFT JOIN sipre_fechamento_escola f ON f.id_escola = e.id_escola
          WHERE ue.id_usuario = ?
          ORDER BY e.nome_escola`,
        [req.user.id]
      );
    }
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

/** GET /api/escolas/:id_escola/turmas — turmas com status de fechamento + alertas */
router.get('/:id_escola/turmas', async (req, res, next) => {
  try {
    const idEscola = Number(req.params.id_escola);

    if (req.user.perfil !== 'admin') {
      const [acl] = await pool.query(
        `SELECT 1 FROM sipre_usuario_escola WHERE id_usuario = ? AND id_escola = ?`,
        [req.user.id, idEscola]
      );
      if (!acl.length) return res.status(403).json({ error: 'Acesso negado' });
    }

    const [rows] = await pool.query(
      `SELECT eb.turma_original AS turma, eb.ano_escolaridade,
              COUNT(*) AS total_base,
              SUM(CASE WHEN rc.id_registro IS NOT NULL THEN 1 ELSE 0 END) AS total_registrados,
              SUM(CASE WHEN eb.frequencia_1tri = 'BAIXA FREQUÊNCIA' THEN 1 ELSE 0 END) AS total_baixa_freq,
              SUM(CASE WHEN eb.frequencia_1tri = 'BAIXA FREQUÊNCIA'
                        AND (rc.baixa_frequencia_verificada IS NULL OR rc.baixa_frequencia_verificada = 0)
                       THEN 1 ELSE 0 END) AS baixa_freq_pendentes,
              ft.status AS status_turma,
              ft.finalizado_em,
              ft.nome_diretor,
              ft.matricula_diretor,
              ft.nome_professor,
              ft.matricula_professor
         FROM sipre_estudantes_base eb
         LEFT JOIN sipre_registros_censo rc ON rc.id_estudante = eb.id_estudante
         LEFT JOIN sipre_fechamento_turma ft
                ON ft.id_escola = eb.id_escola AND ft.turma = eb.turma_original
        WHERE eb.id_escola = ? AND eb.ativo_base=1
        GROUP BY eb.turma_original, eb.ano_escolaridade,
                 ft.status, ft.finalizado_em, ft.nome_diretor,
                 ft.matricula_diretor, ft.nome_professor, ft.matricula_professor
        ORDER BY eb.ano_escolaridade, eb.turma_original`,
      [idEscola]
    );

    const enriched = rows.map(r => ({
      ...r,
      percentual: r.total_base > 0
        ? Math.round((r.total_registrados / r.total_base) * 100)
        : 0,
      status_turma: r.status_turma || 'aberto',
    }));

    res.json(enriched);
  } catch (err) {
    next(err);
  }
});

/** Admin: criar/editar escola manualmente (a importação cria automaticamente) */
const escolaSchema = z.object({
  codigo_escola: z.string().optional().nullable(),
  nome_escola: z.string().min(1),
  email_institucional: z.string().email().optional().nullable(),
  ativa: z.boolean().optional().default(true),
});

router.post('/', exigirPerfil('admin'), async (req, res, next) => {
  try {
    const d = escolaSchema.parse(req.body);
    const [r] = await pool.query(
      `INSERT INTO sipre_escolas (codigo_escola, nome_escola, email_institucional, ativa)
       VALUES (?, ?, ?, ?)`,
      [d.codigo_escola || null, d.nome_escola, d.email_institucional || null, d.ativa]
    );
    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_escolas',
      id_registro_afetado: r.insertId,
      acao: 'criacao',
      valor_novo: d,
    });
    res.status(201).json({ id: r.insertId });
  } catch (err) {
    next(err);
  }
});

export default router;
