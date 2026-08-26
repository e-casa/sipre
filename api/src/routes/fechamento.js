import { Router } from 'express';
import { z } from 'zod';
import pool from '../db.js';
import { autenticar, exigirPerfil } from '../middleware/auth.js';
import { logAuditoria } from '../services/audit.js';

const router = Router();
router.use(autenticar);

/** GET /api/fechamento/:id_escola — status + pendências */
router.get('/:id_escola', async (req, res, next) => {
  try {
    const idEscola = Number(req.params.id_escola);

    if (req.user.perfil !== 'admin') {
      const [acl] = await pool.query(
        `SELECT 1 FROM sipre_usuario_escola WHERE id_usuario = ? AND id_escola = ?`,
        [req.user.id, idEscola]
      );
      if (!acl.length) return res.status(403).json({ error: 'Acesso negado' });
    }

    const [fechRows] = await pool.query(
      `SELECT * FROM sipre_fechamento_escola WHERE id_escola = ?`,
      [idEscola]
    );

    // Pendências: estudantes da base sem registro
    const [[{ pendentes }]] = await pool.query(
      `SELECT COUNT(*) AS pendentes
         FROM sipre_estudantes_base eb
         LEFT JOIN sipre_registros_censo rc ON rc.id_estudante = eb.id_estudante
        WHERE eb.id_escola = ? AND eb.ativo_base=1 AND rc.id_registro IS NULL`,
      [idEscola]
    );

    const [[{ total_base }]] = await pool.query(
      `SELECT COUNT(*) AS total_base FROM sipre_estudantes_base WHERE id_escola = ? AND ativo_base=1`,
      [idEscola]
    );

    const [[{ confs }]] = await pool.query(
      `SELECT COUNT(*) AS confs FROM sipre_registros_censo
        WHERE id_escola = ? AND caso_conferencia = 1`,
      [idEscola]
    );

    const [[{ pendencias_ativas, pendencias_criticas }]] = await pool.query(
      `SELECT COUNT(*) AS pendencias_ativas,
              SUM(CASE WHEN prioridade IN ('alta', 'critica') THEN 1 ELSE 0 END) AS pendencias_criticas
         FROM sipre_pendencias
        WHERE id_escola = ? AND status IN ('aberta', 'em_analise', 'devolvida_escola')`,
      [idEscola],
    );

    const [[{ cadastros_incompletos }]] = await pool.query(
      `SELECT COUNT(*) AS cadastros_incompletos
         FROM sipre_registros_censo
        WHERE id_escola = ? AND estudante_novo = 1 AND cadastro_status = 'incompleto'`,
      [idEscola],
    );

    const [[turmaStats]] = await pool.query(
      `SELECT COUNT(DISTINCT eb.turma_original) AS total_turmas,
              COUNT(DISTINCT CASE WHEN ft.status = 'finalizado' THEN eb.turma_original END) AS turmas_finalizadas
         FROM sipre_estudantes_base eb
         LEFT JOIN sipre_fechamento_turma ft
                ON ft.id_escola = eb.id_escola AND ft.turma = eb.turma_original
        WHERE eb.id_escola = ? AND eb.ativo_base=1`,
      [idEscola]
    );

    const todasTurmasProntas = turmaStats.total_turmas > 0 &&
                               turmaStats.turmas_finalizadas === turmaStats.total_turmas;

    res.json({
      status: fechRows[0]?.status || 'aberto',
      fechamento: fechRows[0] || null,
      pendentes,
      total_base,
      casos_conferencia: confs,
      pendencias_ativas,
      pendencias_criticas: Number(pendencias_criticas || 0),
      cadastros_incompletos,
      total_turmas: turmaStats.total_turmas,
      turmas_finalizadas: turmaStats.turmas_finalizadas,
      todas_turmas_prontas: todasTurmasProntas,
      pode_finalizar: pendentes === 0 && todasTurmasProntas &&
        Number(pendencias_criticas || 0) === 0 && cadastros_incompletos === 0,
    });
  } catch (err) {
    next(err);
  }
});

const finalizarSchema = z.object({
  nome_diretor: z.string().min(2),
  matricula_diretor: z.string().min(1),
  nome_responsavel_sipre: z.string().min(2),
  matricula_responsavel_sipre: z.string().min(1),
  nome_representante_cec: z.string().optional().default('não estava'),
  diretor_presente_censo: z.boolean().optional().default(true),
});

/** POST /api/fechamento/:id_escola/finalizar */
router.post('/:id_escola/finalizar', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const idEscola = Number(req.params.id_escola);
    const dados = finalizarSchema.parse(req.body);

    if (req.user.perfil !== 'admin') {
      const [acl] = await pool.query(
        `SELECT 1 FROM sipre_usuario_escola WHERE id_usuario = ? AND id_escola = ?`,
        [req.user.id, idEscola]
      );
      if (!acl.length) return res.status(403).json({ error: 'Acesso negado' });
    }

    // Não pode finalizar se houver pendências
    const [[{ pendentes }]] = await conn.query(
      `SELECT COUNT(*) AS pendentes
         FROM sipre_estudantes_base eb
         LEFT JOIN sipre_registros_censo rc ON rc.id_estudante = eb.id_estudante
        WHERE eb.id_escola = ? AND eb.ativo_base=1 AND rc.id_registro IS NULL`,
      [idEscola]
    );

    if (pendentes > 0) {
      return res.status(409).json({
        error: `Existem ${pendentes} estudantes sem situação registrada`,
        pendentes,
      });
    }

    const [[{ bloqueios }]] = await conn.query(
      `SELECT
         (SELECT COUNT(*) FROM sipre_pendencias
           WHERE id_escola = ? AND status IN ('aberta', 'em_analise', 'devolvida_escola')
             AND prioridade IN ('alta', 'critica')) +
         (SELECT COUNT(*) FROM sipre_registros_censo
           WHERE id_escola = ? AND estudante_novo = 1 AND cadastro_status = 'incompleto') AS bloqueios`,
      [idEscola, idEscola],
    );
    if (bloqueios > 0) {
      return res.status(409).json({
        error: `Resolva ${bloqueios} pendência(s) crítica(s) ou cadastro(s) incompleto(s) antes de finalizar`,
        bloqueios,
      });
    }

    // Verifica se todas as turmas estão finalizadas
    const [[turmaStats]] = await conn.query(
      `SELECT COUNT(DISTINCT eb.turma_original) AS total_turmas,
              COUNT(DISTINCT CASE WHEN ft.status = 'finalizado' THEN eb.turma_original END) AS finalizadas
         FROM sipre_estudantes_base eb
         LEFT JOIN sipre_fechamento_turma ft
                ON ft.id_escola = eb.id_escola AND ft.turma = eb.turma_original
        WHERE eb.id_escola = ? AND eb.ativo_base=1`,
      [idEscola]
    );
    if (turmaStats.total_turmas > 0 && turmaStats.finalizadas < turmaStats.total_turmas) {
      return res.status(409).json({
        error: `Finalize todas as turmas antes de finalizar a escola (${turmaStats.finalizadas}/${turmaStats.total_turmas} prontas)`,
      });
    }

    await conn.beginTransaction();

    const [exists] = await conn.query(
      `SELECT id_fechamento FROM sipre_fechamento_escola WHERE id_escola = ?`,
      [idEscola]
    );

    if (exists.length) {
      await conn.query(
        `UPDATE sipre_fechamento_escola SET
            status = 'finalizado',
            finalizado_por = ?,
            finalizado_em = NOW(),
            confirmado_diretor = TRUE,
            nome_diretor = ?,
            matricula_diretor = ?,
            nome_responsavel_sipre = ?,
            matricula_responsavel_sipre = ?,
            nome_representante_cec = ?,
            diretor_presente_censo = ?,
            confirmado_em = NOW()
          WHERE id_escola = ?`,
        [
          req.user.id, dados.nome_diretor, dados.matricula_diretor,
          dados.nome_responsavel_sipre, dados.matricula_responsavel_sipre,
          dados.nome_representante_cec || 'não estava',
          dados.diretor_presente_censo,
          idEscola,
        ]
      );
    } else {
      await conn.query(
        `INSERT INTO sipre_fechamento_escola
          (id_escola, status, finalizado_por, finalizado_em,
           confirmado_diretor, nome_diretor, matricula_diretor,
           nome_responsavel_sipre, matricula_responsavel_sipre,
           nome_representante_cec, diretor_presente_censo, confirmado_em)
         VALUES (?, 'finalizado', ?, NOW(), TRUE, ?, ?, ?, ?, ?, ?, NOW())`,
        [
          idEscola, req.user.id,
          dados.nome_diretor, dados.matricula_diretor,
          dados.nome_responsavel_sipre, dados.matricula_responsavel_sipre,
          dados.nome_representante_cec || 'não estava',
          dados.diretor_presente_censo,
        ]
      );
    }

    await conn.commit();

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_fechamento_escola',
      id_registro_afetado: idEscola,
      acao: 'finalizacao',
      valor_novo: dados,
    });

    res.json({ ok: true });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

const reabrirSchema = z.object({
  justificativa: z.string().min(10),
});

/** POST /api/fechamento/:id_escola/reabrir — apenas admin */
router.post('/:id_escola/reabrir', exigirPerfil('admin'), async (req, res, next) => {
  try {
    const idEscola = Number(req.params.id_escola);
    const { justificativa } = reabrirSchema.parse(req.body);

    const [r] = await pool.query(
      `UPDATE sipre_fechamento_escola SET
          status = 'reaberto',
          reaberto_por = ?,
          reaberto_em = NOW(),
          justificativa_reabertura = ?
        WHERE id_escola = ? AND status = 'finalizado'`,
      [req.user.id, justificativa, idEscola]
    );

    if (!r.affectedRows) {
      return res.status(404).json({ error: 'Escola não está finalizada' });
    }

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_fechamento_escola',
      id_registro_afetado: idEscola,
      acao: 'reabertura',
      valor_novo: { justificativa },
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
