import { Router } from 'express';
import { z } from 'zod';
import pool from '../db.js';
import { autenticar } from '../middleware/auth.js';
import { logAuditoria } from '../services/audit.js';

const router = Router();
router.use(autenticar);

const CATEGORIAS = [
  'cadastro_incompleto',
  'possivel_duplicidade',
  'estudante_nao_localizado',
  'turma_nao_localizada',
  'remanejamento_pendente',
  'transferencia_pendente',
  'educacao_especial_conferencia',
  'frequencia_divergente',
  'documentacao_pendente',
  'erro_tecnico',
  'baixa_frequencia',
  'faltas_consecutivas',
  'nunca_frequentou',
  'atendimento_domiciliar',
  'desistencia',
  'abandono',
  'transferencia',
];

const STATUS = ['aberta', 'em_analise', 'devolvida_escola', 'resolvida', 'cancelada'];
const PRIORIDADES = ['baixa', 'normal', 'alta', 'critica'];

async function podeAcessar(user, idEscola) {
  if (user.perfil === 'admin') return true;
  const [rows] = await pool.query(
    `SELECT 1 FROM sipre_usuario_escola WHERE id_usuario = ? AND id_escola = ?`,
    [user.id, idEscola],
  );
  return rows.length > 0;
}

router.get('/', async (req, res, next) => {
  try {
    const { id_escola, categoria, status, id_responsavel } = req.query;
    const where = ['1=1'];
    const params = [];

    if (req.user.perfil !== 'admin') {
      where.push(`EXISTS (
        SELECT 1 FROM sipre_usuario_escola ue
         WHERE ue.id_usuario = ? AND ue.id_escola = p.id_escola
      )`);
      params.push(req.user.id);
    }
    if (id_escola) { where.push('p.id_escola = ?'); params.push(Number(id_escola)); }
    if (categoria) { where.push('p.categoria = ?'); params.push(categoria); }
    if (status) { where.push('p.status = ?'); params.push(status); }
    if (id_responsavel) { where.push('p.id_responsavel = ?'); params.push(Number(id_responsavel)); }

    const [rows] = await pool.query(
      `SELECT p.*, e.nome_escola,
              COALESCE(eb.nome_completo, rc.novo_nome_completo) AS nome_estudante,
              u.nome AS nome_responsavel
         FROM sipre_pendencias p
         JOIN sipre_escolas e ON e.id_escola = p.id_escola
         LEFT JOIN sipre_estudantes_base eb ON eb.id_estudante = p.id_estudante
         LEFT JOIN sipre_registros_censo rc ON rc.id_registro = p.id_registro
         LEFT JOIN sipre_usuarios u ON u.id_usuario = p.id_responsavel
        WHERE ${where.join(' AND ')}
        ORDER BY FIELD(p.prioridade, 'critica','alta','normal','baixa'), p.atualizado_em DESC`,
      params,
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

const criarSchema = z.object({
  id_escola: z.number().int().positive(),
  id_estudante: z.number().int().positive().optional().nullable(),
  id_registro: z.number().int().positive().optional().nullable(),
  categoria: z.enum(CATEGORIAS),
  titulo: z.string().min(3).max(200),
  descricao: z.string().optional().nullable(),
  prioridade: z.enum(PRIORIDADES).optional().default('normal'),
  id_responsavel: z.number().int().positive().optional().nullable(),
  prazo: z.string().optional().nullable(),
  encaminhamento: z.string().optional().nullable(),
});

router.post('/', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const dados = criarSchema.parse(req.body);
    if (!await podeAcessar(req.user, dados.id_escola)) {
      return res.status(403).json({ error: 'Acesso negado a esta escola' });
    }

    await conn.beginTransaction();
    const [result] = await conn.query(
      `INSERT INTO sipre_pendencias
        (id_escola, id_estudante, id_registro, categoria, titulo, descricao,
         prioridade, id_responsavel, prazo, encaminhamento, criado_por)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        dados.id_escola, dados.id_estudante || null, dados.id_registro || null,
        dados.categoria, dados.titulo, dados.descricao || null, dados.prioridade,
        dados.id_responsavel || null, dados.prazo || null,
        dados.encaminhamento || null, req.user.id,
      ],
    );
    await conn.query(
      `INSERT INTO sipre_pendencia_historico
        (id_pendencia, id_usuario, status_anterior, status_novo, observacao)
       VALUES (?, ?, NULL, 'aberta', 'Pendência criada')`,
      [result.insertId, req.user.id],
    );
    await conn.commit();

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_pendencias',
      id_registro_afetado: result.insertId,
      acao: 'criacao',
      valor_novo: dados,
    });
    res.status(201).json({ id_pendencia: result.insertId });
  } catch (error) {
    await conn.rollback();
    next(error);
  } finally {
    conn.release();
  }
});

const atualizarSchema = z.object({
  status: z.enum(STATUS),
  id_responsavel: z.number().int().positive().optional().nullable(),
  prazo: z.string().optional().nullable(),
  encaminhamento: z.string().optional().nullable(),
  resolucao: z.string().optional().nullable(),
  observacao: z.string().optional().nullable(),
});

router.put('/:id', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const id = Number(req.params.id);
    const dados = atualizarSchema.parse(req.body);
    const [rows] = await conn.query(`SELECT * FROM sipre_pendencias WHERE id_pendencia = ?`, [id]);
    if (!rows.length) return res.status(404).json({ error: 'Pendência não encontrada' });
    const anterior = rows[0];
    if (!await podeAcessar(req.user, anterior.id_escola)) {
      return res.status(403).json({ error: 'Acesso negado a esta escola' });
    }

    await conn.beginTransaction();
    await conn.query(
      `UPDATE sipre_pendencias SET
          status = ?, id_responsavel = ?, prazo = ?, encaminhamento = ?, resolucao = ?,
          resolvido_em = CASE WHEN ? IN ('resolvida','cancelada') THEN NOW() ELSE NULL END
        WHERE id_pendencia = ?`,
      [
        dados.status,
        dados.id_responsavel === undefined ? anterior.id_responsavel : dados.id_responsavel,
        dados.prazo === undefined ? anterior.prazo : dados.prazo,
        dados.encaminhamento === undefined ? anterior.encaminhamento : dados.encaminhamento,
        dados.resolucao === undefined ? anterior.resolucao : dados.resolucao,
        dados.status,
        id,
      ],
    );
    await conn.query(
      `INSERT INTO sipre_pendencia_historico
        (id_pendencia, id_usuario, status_anterior, status_novo, observacao)
       VALUES (?, ?, ?, ?, ?)`,
      [id, req.user.id, anterior.status, dados.status, dados.observacao || null],
    );
    await conn.commit();

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_pendencias',
      id_registro_afetado: id,
      acao: 'edicao',
      valor_anterior: anterior,
      valor_novo: dados,
    });
    res.json({ ok: true });
  } catch (error) {
    await conn.rollback();
    next(error);
  } finally {
    conn.release();
  }
});

router.get('/:id/historico', async (req, res, next) => {
  try {
    const [pendencias] = await pool.query(`SELECT * FROM sipre_pendencias WHERE id_pendencia = ?`, [req.params.id]);
    if (!pendencias.length) return res.status(404).json({ error: 'Pendência não encontrada' });
    if (!await podeAcessar(req.user, pendencias[0].id_escola)) {
      return res.status(403).json({ error: 'Acesso negado a esta escola' });
    }
    const [rows] = await pool.query(
      `SELECT h.*, u.nome AS nome_usuario
         FROM sipre_pendencia_historico h
         JOIN sipre_usuarios u ON u.id_usuario = h.id_usuario
        WHERE h.id_pendencia = ? ORDER BY h.criado_em`,
      [req.params.id],
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

export default router;
