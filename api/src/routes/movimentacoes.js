import { Router } from 'express';
import { z } from 'zod';
import pool from '../db.js';
import { autenticar } from '../middleware/auth.js';
import { logAuditoria } from '../services/audit.js';

const router = Router();
router.use(autenticar);

async function podeAcessar(user, idEscola) {
  if (user.perfil === 'admin') return true;
  const [rows] = await pool.query(
    `SELECT 1 FROM sipre_usuario_escola WHERE id_usuario = ? AND id_escola = ?`,
    [user.id, idEscola],
  );
  return rows.length > 0;
}

const movimentoSchema = z.object({
  id_estudante: z.number().int().positive(),
  tipo: z.enum(['remanejamento', 'transferencia_rede', 'transferencia_externa', 'transferencia_pendente']),
  id_escola_destino: z.number().int().positive().optional().nullable(),
  turma_destino: z.string().optional().nullable(),
  turno_origem: z.string().optional().nullable(),
  turno_destino: z.string().optional().nullable(),
  data_movimentacao: z.string().min(10),
  motivo: z.string().min(3),
}).superRefine((dados, ctx) => {
  if (dados.tipo === 'remanejamento' && !dados.turma_destino?.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['turma_destino'], message: 'Turma de destino obrigatória' });
  }
  if (dados.tipo === 'transferencia_rede' && !dados.id_escola_destino) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['id_escola_destino'], message: 'Escola de destino obrigatória' });
  }
});

router.post('/', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const dados = movimentoSchema.parse(req.body);
    const [rows] = await conn.query(`SELECT * FROM sipre_estudantes_base WHERE id_estudante = ? AND ativo_base=1`, [dados.id_estudante]);
    if (!rows.length) return res.status(404).json({ error: 'Estudante não encontrado' });
    const estudante = rows[0];
    if (!await podeAcessar(req.user, estudante.id_escola)) {
      return res.status(403).json({ error: 'Acesso negado à escola de origem' });
    }

    const [fechamento] = await conn.query(
      `SELECT 1 FROM sipre_fechamento_escola WHERE id_escola = ? AND status = 'finalizado'`,
      [estudante.id_escola],
    );
    if (fechamento.length) return res.status(409).json({ error: 'A escola está finalizada; solicite reabertura antes de movimentar' });

    const idEscolaDestino = dados.tipo === 'remanejamento'
      ? estudante.id_escola
      : (dados.id_escola_destino || null);
    const statusRecebimento = ['transferencia_rede', 'transferencia_pendente'].includes(dados.tipo)
      ? 'pendente'
      : 'nao_se_aplica';

    await conn.beginTransaction();
    const [result] = await conn.query(
      `INSERT INTO sipre_movimentacoes_estudante
        (id_estudante, tipo, id_escola_origem, turma_origem, turno_origem,
         id_escola_destino, turma_destino, turno_destino, data_movimentacao,
         motivo, status_recebimento, id_usuario_registro)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        dados.id_estudante, dados.tipo, estudante.id_escola, estudante.turma_original,
        dados.turno_origem || null, idEscolaDestino, dados.turma_destino || null,
        dados.turno_destino || null, dados.data_movimentacao, dados.motivo,
        statusRecebimento, req.user.id,
      ],
    );

    if (dados.tipo === 'remanejamento') {
      await conn.query(
        `UPDATE sipre_estudantes_base SET turma_original = ? WHERE id_estudante = ?`,
        [dados.turma_destino.trim(), dados.id_estudante],
      );
    }

    const situacao = dados.tipo === 'remanejamento'
      ? 'remanejado_turma'
      : dados.tipo === 'transferencia_externa'
        ? 'transferido_rede'
        : 'transferencia_pendente';
    const [registroResult] = await conn.query(
      `INSERT INTO sipre_registros_censo
        (id_estudante, id_escola, ano_escolaridade, turma_original, turma_informada_censo,
         situacao_censo, estudante_novo, confirmado_presencialmente, caso_conferencia,
         observacoes, id_usuario_registro)
       VALUES (?, ?, ?, ?, ?, ?, FALSE, TRUE, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         turma_informada_censo = VALUES(turma_informada_censo),
         situacao_censo = VALUES(situacao_censo),
         caso_conferencia = VALUES(caso_conferencia),
         observacoes = VALUES(observacoes),
         id_usuario_registro = VALUES(id_usuario_registro)`,
      [
        dados.id_estudante, estudante.id_escola, estudante.ano_escolaridade,
        estudante.turma_original, dados.turma_destino || null, situacao,
        dados.tipo === 'remanejamento' ? 0 : 1, dados.motivo, req.user.id,
      ],
    );

    const [registroRows] = await conn.query(
      `SELECT id_registro FROM sipre_registros_censo WHERE id_estudante = ?`,
      [dados.id_estudante],
    );
    const idRegistro = registroRows[0]?.id_registro || registroResult.insertId;

    if (['transferencia_rede', 'transferencia_pendente'].includes(dados.tipo)) {
      const [pendencias] = await conn.query(
        `SELECT id_pendencia FROM sipre_pendencias
          WHERE id_estudante = ? AND categoria = 'transferencia_pendente'
            AND status IN ('aberta', 'em_analise', 'devolvida_escola') LIMIT 1`,
        [dados.id_estudante],
      );
      if (!pendencias.length) await conn.query(
        `INSERT INTO sipre_pendencias
          (id_escola, id_estudante, id_registro, categoria, titulo, descricao, prioridade, criado_por)
         VALUES (?, ?, ?, 'transferencia_pendente', ?, ?, 'alta', ?)`,
        [
          estudante.id_escola, dados.id_estudante, idRegistro,
          `Transferência pendente — ${estudante.nome_completo}`,
          dados.motivo, req.user.id,
        ],
      );
    }

    await conn.commit();
    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_movimentacoes_estudante',
      id_registro_afetado: result.insertId,
      acao: 'criacao',
      valor_anterior: { id_escola: estudante.id_escola, turma: estudante.turma_original },
      valor_novo: dados,
    });
    res.status(201).json({ id_movimentacao: result.insertId, situacao_censo: situacao });
  } catch (error) {
    await conn.rollback();
    next(error);
  } finally {
    conn.release();
  }
});

router.get('/:id_estudante', async (req, res, next) => {
  try {
    const [estudantes] = await pool.query(`SELECT id_escola FROM sipre_estudantes_base WHERE id_estudante = ? AND ativo_base=1`, [req.params.id_estudante]);
    if (!estudantes.length) return res.status(404).json({ error: 'Estudante não encontrado' });
    if (!await podeAcessar(req.user, estudantes[0].id_escola)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }
    const [rows] = await pool.query(
      `SELECT m.*, eo.nome_escola AS escola_origem, ed.nome_escola AS escola_destino,
              u.nome AS registrado_por
         FROM sipre_movimentacoes_estudante m
         JOIN sipre_escolas eo ON eo.id_escola = m.id_escola_origem
         LEFT JOIN sipre_escolas ed ON ed.id_escola = m.id_escola_destino
         JOIN sipre_usuarios u ON u.id_usuario = m.id_usuario_registro
        WHERE m.id_estudante = ? ORDER BY m.data_movimentacao DESC, m.criado_em DESC`,
      [req.params.id_estudante],
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

export default router;
