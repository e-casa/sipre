// src/routes/turmas.js — finalização simples de turma
import { Router } from 'express';
import pool from '../db.js';
import { autenticar, exigirPerfil } from '../middleware/auth.js';
import { logAuditoria } from '../services/audit.js';

const router = Router();
router.use(autenticar);

async function checarAcesso(user, idEscola) {
  if (user.perfil === 'admin') return true;
  const [rows] = await pool.query(
    `SELECT 1 FROM sipre_usuario_escola WHERE id_usuario = ? AND id_escola = ?`,
    [user.id, idEscola]
  );
  return rows.length > 0;
}

async function escolaFinalizada(conn, idEscola) {
  const [rows] = await conn.query(
    `SELECT status FROM sipre_fechamento_escola WHERE id_escola = ?`, [idEscola]
  );
  return rows.length && rows[0].status === 'finalizado';
}

// Calcula se todas as turmas estão finalizadas (pra exibir o aviso de "pode finalizar a escola")
async function checarTodasTurmasProntas(conn, idEscola) {
  const [[stats]] = await conn.query(
    `SELECT COUNT(DISTINCT eb.turma_original) AS total_turmas,
            COUNT(DISTINCT CASE WHEN ft.status = 'finalizado' THEN eb.turma_original END) AS finalizadas
       FROM sipre_estudantes_base eb
       LEFT JOIN sipre_fechamento_turma ft
              ON ft.id_escola = eb.id_escola AND ft.turma = eb.turma_original
      WHERE eb.id_escola = ? AND eb.ativo_base=1`,
    [idEscola]
  );
  return stats.total_turmas > 0 && stats.finalizadas === stats.total_turmas;
}

// ---------- POST /api/turmas/:id_escola/:turma/finalizar ----------
// SEM campos — só finaliza
router.post('/:id_escola/:turma/finalizar', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const idEscola = Number(req.params.id_escola);
    const turma = req.params.turma;

    if (!await checarAcesso(req.user, idEscola)) {
      return res.status(403).json({ error: 'Acesso negado a esta escola' });
    }
    if (await escolaFinalizada(conn, idEscola)) {
      return res.status(409).json({ error: 'Escola já finalizada' });
    }

    const [[exist]] = await conn.query(
      `SELECT COUNT(*) AS c FROM sipre_estudantes_base WHERE id_escola = ? AND turma_original = ? AND ativo_base=1`,
      [idEscola, turma]
    );
    if (exist.c === 0) return res.status(404).json({ error: 'Turma não encontrada' });

    // Pendências (alunos sem registro)
    const [[pendentes]] = await conn.query(
      `SELECT COUNT(*) AS pendentes
         FROM sipre_estudantes_base eb
         LEFT JOIN sipre_registros_censo rc ON rc.id_estudante = eb.id_estudante
        WHERE eb.id_escola = ? AND eb.turma_original = ? AND eb.ativo_base=1 AND rc.id_registro IS NULL`,
      [idEscola, turma]
    );
    if (pendentes.pendentes > 0) {
      return res.status(400).json({
        error: `Há ${pendentes.pendentes} estudante(s) sem registro nesta turma`,
      });
    }

    const [[bloqueios]] = await conn.query(
      `SELECT COUNT(*) AS bloqueios
         FROM sipre_pendencias p
         LEFT JOIN sipre_estudantes_base eb ON eb.id_estudante = p.id_estudante
         LEFT JOIN sipre_registros_censo rc ON rc.id_registro = p.id_registro
        WHERE p.id_escola = ?
          AND COALESCE(eb.turma_original, rc.turma_original) = ?
          AND p.status IN ('aberta', 'em_analise', 'devolvida_escola')
          AND p.prioridade IN ('alta', 'critica')`,
      [idEscola, turma],
    );
    if (bloqueios.bloqueios > 0) {
      return res.status(409).json({
        error: `Resolva ${bloqueios.bloqueios} pendência(s) prioritária(s) desta turma antes de finalizar`,
      });
    }

    await conn.beginTransaction();

    const [existing] = await conn.query(
      `SELECT * FROM sipre_fechamento_turma WHERE id_escola = ? AND turma = ?`,
      [idEscola, turma]
    );

    if (existing.length) {
      if (existing[0].status === 'finalizado') {
        await conn.rollback();
        return res.status(409).json({ error: 'Turma já finalizada' });
      }
      await conn.query(
        `UPDATE sipre_fechamento_turma
            SET status = 'finalizado', finalizado_por = ?, finalizado_em = NOW()
          WHERE id_escola = ? AND turma = ?`,
        [req.user.id, idEscola, turma]
      );
    } else {
      await conn.query(
        `INSERT INTO sipre_fechamento_turma
          (id_escola, turma, status, finalizado_por, finalizado_em)
         VALUES (?, ?, 'finalizado', ?, NOW())`,
        [idEscola, turma, req.user.id]
      );
    }

    const todasProntas = await checarTodasTurmasProntas(conn, idEscola);

    await conn.commit();

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_fechamento_turma',
      acao: 'finalizacao',
      valor_novo: { id_escola: idEscola, turma },
    });

    res.json({ ok: true, todas_turmas_prontas: todasProntas });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

// ---------- POST /api/turmas/:id_escola/:turma/reabrir — admin only ----------
router.post('/:id_escola/:turma/reabrir', exigirPerfil('admin'), async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const idEscola = Number(req.params.id_escola);
    const turma = req.params.turma;
    const { justificativa } = req.body || {};

    if (!justificativa || justificativa.length < 5) {
      return res.status(400).json({ error: 'Justificativa obrigatória' });
    }

    await conn.beginTransaction();

    const [r] = await conn.query(
      `UPDATE sipre_fechamento_turma
          SET status = 'reaberto',
              reaberto_por = ?, reaberto_em = NOW(),
              justificativa_reabertura = ?
        WHERE id_escola = ? AND turma = ? AND status = 'finalizado'`,
      [req.user.id, justificativa, idEscola, turma]
    );
    if (r.affectedRows === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'Turma não encontrada ou não finalizada' });
    }

    await conn.query(
      `UPDATE sipre_fechamento_escola
          SET status = 'reaberto',
              reaberto_por = ?, reaberto_em = NOW(),
              justificativa_reabertura = ?
        WHERE id_escola = ? AND status = 'finalizado'`,
      [req.user.id, `Turma ${turma} reaberta: ${justificativa}`, idEscola]
    );

    await conn.commit();

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_fechamento_turma',
      acao: 'reabertura',
      valor_novo: { id_escola: idEscola, turma, justificativa },
    });

    res.json({ ok: true });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

export default router;
