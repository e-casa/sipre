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
        WHERE eb.id_escola = ? AND rc.id_registro IS NULL`,
      [idEscola]
    );

    const [[{ total_base }]] = await pool.query(
      `SELECT COUNT(*) AS total_base FROM sipre_estudantes_base WHERE id_escola = ?`,
      [idEscola]
    );

    res.json({
      status: fechRows[0]?.status || 'aberto',
      fechamento: fechRows[0] || null,
      pendentes,
      total_base,
      pode_finalizar: pendentes === 0,
    });
  } catch (err) {
    next(err);
  }
});

const finalizarSchema = z.object({
  confirmado_diretor: z.literal(true),
  nome_diretor: z.string().min(2),
  matricula_diretor: z.string().min(1),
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
        WHERE eb.id_escola = ? AND rc.id_registro IS NULL`,
      [idEscola]
    );

    if (pendentes > 0) {
      return res.status(409).json({
        error: `Existem ${pendentes} estudantes sem situação registrada`,
        pendentes,
      });
    }

    await conn.beginTransaction();

    // Upsert manual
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
            confirmado_em = NOW()
          WHERE id_escola = ?`,
        [req.user.id, dados.nome_diretor, dados.matricula_diretor, idEscola]
      );
    } else {
      await conn.query(
        `INSERT INTO sipre_fechamento_escola
          (id_escola, status, finalizado_por, finalizado_em,
           confirmado_diretor, nome_diretor, matricula_diretor, confirmado_em)
         VALUES (?, 'finalizado', ?, NOW(), TRUE, ?, ?, NOW())`,
        [idEscola, req.user.id, dados.nome_diretor, dados.matricula_diretor]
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
