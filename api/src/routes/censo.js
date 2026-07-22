import { Router } from 'express';
import { z } from 'zod';
import pool from '../db.js';
import { autenticar } from '../middleware/auth.js';
import { logAuditoria } from '../services/audit.js';

const router = Router();
router.use(autenticar);

const SITUACOES = [
  'presente', 'ausente', 'falta_muito', 'nunca_frequentou',
  'desistente', 'abandono',
  'remanejado_turma', 'transferido_escola',
];
const SITUACOES_CONFERENCIA = [
  'ausente', 'falta_muito', 'nunca_frequentou',
  'desistente', 'abandono', 'transferido_escola',
];
const PCD_VALS = ['sim', 'nao', 'nao_informado'];

async function escolaBloqueada(idEscola) {
  const [rows] = await pool.query(
    `SELECT status FROM sipre_fechamento_escola WHERE id_escola = ?`, [idEscola]
  );
  if (!rows.length) return false;
  return rows[0].status === 'finalizado';
}

async function checarAcesso(user, idEscola) {
  if (user.perfil === 'admin') return true;
  const [rows] = await pool.query(
    `SELECT 1 FROM sipre_usuario_escola WHERE id_usuario = ? AND id_escola = ?`,
    [user.id, idEscola]
  );
  return rows.length > 0;
}

// ---------- Schemas ----------

const baseSchema = z.object({
  situacao_censo: z.enum(SITUACOES),
  turma_informada_censo: z.string().optional().nullable(),
  qtd_faltas_periodo: z.number().int().nonnegative().optional().nullable(),
  faltas_consecutivas: z.boolean().optional().nullable(),
  motivo_falta: z.string().optional().nullable(),
  pcd_censo: z.enum(PCD_VALS).optional().default('nao_informado'),
  possui_laudo: z.enum(PCD_VALS).optional().default('nao_informado'),
  tipo_deficiencia: z.number().int().min(0).max(11).optional().nullable(),
  possui_pei: z.enum(PCD_VALS).optional().default('nao_informado'),
  professor_apoio: z.string().optional().nullable(),
  sala_recursos: z.enum(['sim','nao','nao_informado']).optional().default('nao_informado'),
  observacoes: z.string().optional().nullable(),
  recursos: z.array(z.number().int().positive()).optional().default([]),
}).refine(
  (d) => d.situacao_censo !== 'remanejado_turma' || (d.turma_informada_censo && d.turma_informada_censo.trim() !== ''),
  { message: 'turma_informada_censo é obrigatória para remanejamento', path: ['turma_informada_censo'] }
);

const registroEstudanteBaseSchema = baseSchema.and(z.object({
  id_estudante: z.number().int().positive(),
}));

const registroNovoSchema = z.object({
  id_escola: z.number().int().positive(),
  ano_escolaridade: z.string().optional().nullable(),
  turma_original: z.string().min(1),
  novo_nome_completo: z.string().min(2),
  novo_data_nascimento: z.string().optional().nullable(),
  novo_nome_responsavel: z.string().optional().nullable(),
  novo_cpf: z.string().optional().nullable(),
  confirmado_presencialmente: z.boolean(),
  situacao_censo: z.enum(SITUACOES),
  turma_informada_censo: z.string().optional().nullable(),
  pcd_censo: z.enum(PCD_VALS).optional().default('nao_informado'),
  possui_laudo: z.enum(PCD_VALS).optional().default('nao_informado'),
  tipo_deficiencia: z.number().int().min(0).max(11).optional().nullable(),
  possui_pei: z.enum(PCD_VALS).optional().default('nao_informado'),
  professor_apoio: z.string().optional().nullable(),
  sala_recursos: z.enum(['sim','nao','nao_informado']).optional().default('nao_informado'),
  observacoes: z.string().optional().nullable(),
  recursos: z.array(z.number().int().positive()).optional().default([]),
});

// Schema só pra atualizar PcD (sem mexer em situação)
const pcdSchema = z.object({
  id_estudante: z.number().int().positive(),
  pcd_censo: z.enum(PCD_VALS),
  possui_laudo: z.enum(PCD_VALS).optional().default('nao_informado'),
  tipo_deficiencia: z.number().int().min(0).max(11).optional().nullable(),
  possui_pei: z.enum(PCD_VALS).optional().default('nao_informado'),
  professor_apoio: z.string().optional().nullable(),
  sala_recursos: z.enum(['sim','nao','nao_informado']).optional().default('nao_informado'),
  recursos: z.array(z.number().int().positive()).optional().default([]),
  pcd_adicionado_por_usuario: z.boolean().optional().default(false),
});

// ---------- Helpers ----------

function calcularConferencia({ situacao_censo, estudante_novo, confirmado_presencialmente }) {
  if (estudante_novo && !confirmado_presencialmente) return true;
  if (SITUACOES_CONFERENCIA.includes(situacao_censo)) return true;
  return false;
}

async function aplicarRecursos(conn, idRegistro, recursos) {
  await conn.query(`DELETE FROM sipre_estudante_recurso WHERE id_registro = ?`, [idRegistro]);
  if (recursos && recursos.length) {
    const values = recursos.map(idR => [idRegistro, idR]);
    await conn.query(
      `INSERT INTO sipre_estudante_recurso (id_registro, id_recurso) VALUES ?`,
      [values]
    );
  }
}

// ---------- POST /api/censo — registrar (estudante da base) ----------

router.post('/', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const dados = registroEstudanteBaseSchema.parse(req.body);

    const [estRows] = await conn.query(
      `SELECT * FROM sipre_estudantes_base WHERE id_estudante = ?`,
      [dados.id_estudante]
    );
    if (!estRows.length) return res.status(404).json({ error: 'Estudante não encontrado' });
    const est = estRows[0];

    if (!await checarAcesso(req.user, est.id_escola)) {
      return res.status(403).json({ error: 'Acesso negado a esta escola' });
    }
    if (await escolaBloqueada(est.id_escola)) {
      return res.status(409).json({ error: 'Escola finalizada — apenas o admin pode reabrir' });
    }

    const caso_conferencia = calcularConferencia({
      situacao_censo: dados.situacao_censo,
      estudante_novo: false,
      confirmado_presencialmente: true,
    });

    await conn.beginTransaction();

    const [existeRows] = await conn.query(
      `SELECT id_registro FROM sipre_registros_censo WHERE id_estudante = ?`,
      [dados.id_estudante]
    );

    let id_registro;
    let valor_anterior = null;

    if (existeRows.length) {
      id_registro = existeRows[0].id_registro;
      const [antesRows] = await conn.query(
        `SELECT * FROM sipre_registros_censo WHERE id_registro = ?`,
        [id_registro]
      );
      valor_anterior = antesRows[0];

      await conn.query(
        `UPDATE sipre_registros_censo SET
            situacao_censo = ?,
            turma_informada_censo = ?,
            qtd_faltas_periodo = ?,
            faltas_consecutivas = ?,
            motivo_falta = ?,
            pcd_censo = ?,
            possui_laudo = ?,
            tipo_deficiencia = ?,
            possui_pei = ?,
            professor_apoio = ?,
            sala_recursos = ?,
            caso_conferencia = ?,
            observacoes = ?,
            id_usuario_registro = ?
          WHERE id_registro = ?`,
        [
          dados.situacao_censo,
          dados.turma_informada_censo || null,
          dados.qtd_faltas_periodo ?? null,
          dados.faltas_consecutivas ?? null,
          dados.motivo_falta || null,
          dados.pcd_censo,
          dados.possui_laudo,
          dados.tipo_deficiencia ?? null,
          dados.possui_pei,
          dados.professor_apoio || null,
          dados.sala_recursos || 'nao_informado',
          caso_conferencia,
          dados.observacoes || null,
          req.user.id,
          id_registro,
        ]
      );
    } else {
      const [r] = await conn.query(
        `INSERT INTO sipre_registros_censo
          (id_estudante, id_escola, ano_escolaridade, turma_original,
           turma_informada_censo, situacao_censo,
           qtd_faltas_periodo, faltas_consecutivas, motivo_falta,
           estudante_novo, confirmado_presencialmente,
           pcd_censo, possui_laudo, tipo_deficiencia, possui_pei, professor_apoio,
           sala_recursos,
           caso_conferencia, observacoes, id_usuario_registro)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE, TRUE, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          dados.id_estudante,
          est.id_escola,
          est.ano_escolaridade,
          est.turma_original,
          dados.turma_informada_censo || null,
          dados.situacao_censo,
          dados.qtd_faltas_periodo ?? null,
          dados.faltas_consecutivas ?? null,
          dados.motivo_falta || null,
          dados.pcd_censo,
          dados.possui_laudo,
          dados.tipo_deficiencia ?? null,
          dados.possui_pei,
          dados.professor_apoio || null,
          dados.sala_recursos || 'nao_informado',
          caso_conferencia,
          dados.observacoes || null,
          req.user.id,
        ]
      );
      id_registro = r.insertId;
    }

    await aplicarRecursos(conn, id_registro, dados.recursos);
    await conn.commit();

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_registros_censo',
      id_registro_afetado: id_registro,
      acao: valor_anterior ? 'edicao' : 'criacao',
      valor_anterior,
      valor_novo: { ...dados, caso_conferencia },
    });

    res.status(valor_anterior ? 200 : 201).json({ id_registro, caso_conferencia });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

// ---------- POST /api/censo/pcd — atualizar APENAS dados de PcD ----------
// Útil quando o usuário detecta PcD num estudante que não estava marcado na base,
// ou quer atualizar dados de PcD sem mexer na situação.
router.post('/pcd', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const d = pcdSchema.parse(req.body);

    const [estRows] = await conn.query(
      `SELECT eb.*, rc.id_registro, rc.situacao_censo
         FROM sipre_estudantes_base eb
         LEFT JOIN sipre_registros_censo rc ON rc.id_estudante = eb.id_estudante
        WHERE eb.id_estudante = ?`,
      [d.id_estudante]
    );
    if (!estRows.length) return res.status(404).json({ error: 'Estudante não encontrado' });
    const est = estRows[0];

    if (!await checarAcesso(req.user, est.id_escola)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }
    if (await escolaBloqueada(est.id_escola)) {
      return res.status(409).json({ error: 'Escola finalizada' });
    }

    await conn.beginTransaction();

    let id_registro;
    let valor_anterior = null;

    if (est.id_registro) {
      // Estudante já tem registro → só atualiza PcD
      id_registro = est.id_registro;
      const [antesRows] = await conn.query(
        `SELECT * FROM sipre_registros_censo WHERE id_registro = ?`, [id_registro]
      );
      valor_anterior = antesRows[0];

      await conn.query(
        `UPDATE sipre_registros_censo SET
            pcd_censo = ?, possui_laudo = ?, tipo_deficiencia = ?,
            possui_pei = ?, professor_apoio = ?, sala_recursos = ?,
            pcd_adicionado_por_usuario = ?,
            id_usuario_registro = ?
          WHERE id_registro = ?`,
        [
          d.pcd_censo, d.possui_laudo, d.tipo_deficiencia ?? null,
          d.possui_pei, d.professor_apoio || null,
          d.sala_recursos || 'nao_informado',
          d.pcd_adicionado_por_usuario, req.user.id,
          id_registro,
        ]
      );
    } else {
      // Não tem registro ainda — precisa criar com situação ainda indefinida.
      // Não vamos forçar uma situação sem ter sido escolhida pelo usuário —
      // exigimos que ele primeiro defina presença, depois marque PcD.
      return res.status(409).json({
        error: 'Defina primeiro a situação do estudante (presente/ausente/etc) antes de marcar PcD',
      });
    }

    await aplicarRecursos(conn, id_registro, d.recursos);
    await conn.commit();

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_registros_censo',
      id_registro_afetado: id_registro,
      acao: 'edicao',
      valor_anterior,
      valor_novo: d,
    });

    res.json({ ok: true, id_registro });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

// ---------- POST /api/censo/novo — adicionar estudante novo ----------

router.post('/novo', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const d = registroNovoSchema.parse(req.body);

    if (!await checarAcesso(req.user, d.id_escola)) {
      return res.status(403).json({ error: 'Acesso negado a esta escola' });
    }
    if (await escolaBloqueada(d.id_escola)) {
      return res.status(409).json({ error: 'Escola finalizada' });
    }

    const caso_conferencia = calcularConferencia({
      situacao_censo: d.situacao_censo,
      estudante_novo: true,
      confirmado_presencialmente: d.confirmado_presencialmente,
    });

    await conn.beginTransaction();

    const [r] = await conn.query(
      `INSERT INTO sipre_registros_censo
        (id_estudante, id_escola, ano_escolaridade, turma_original,
         turma_informada_censo, situacao_censo,
         estudante_novo, confirmado_presencialmente,
         novo_nome_completo, novo_data_nascimento, novo_nome_responsavel, novo_cpf,
         pcd_censo, possui_laudo, tipo_deficiencia, possui_pei, professor_apoio,
         sala_recursos,
         caso_conferencia, observacoes, id_usuario_registro)
       VALUES (NULL, ?, ?, ?, ?, ?, TRUE, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        d.id_escola,
        d.ano_escolaridade || null,
        d.turma_original,
        d.turma_informada_censo || null,
        d.situacao_censo,
        d.confirmado_presencialmente,
        d.novo_nome_completo,
        d.novo_data_nascimento || null,
        d.novo_nome_responsavel || null,
        d.novo_cpf || null,
        d.pcd_censo,
        d.possui_laudo,
        d.tipo_deficiencia ?? null,
        d.possui_pei,
        d.professor_apoio || null,
        d.sala_recursos || 'nao_informado',
        caso_conferencia,
        d.observacoes || null,
        req.user.id,
      ]
    );
    const id_registro = r.insertId;

    await aplicarRecursos(conn, id_registro, d.recursos);
    await conn.commit();

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_registros_censo',
      id_registro_afetado: id_registro,
      acao: 'criacao',
      valor_novo: { ...d, estudante_novo: true, caso_conferencia },
    });

    res.status(201).json({ id_registro, caso_conferencia });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

// ---------- DELETE /api/censo/:id_registro ----------

router.delete('/:id_registro', async (req, res, next) => {
  try {
    const id = Number(req.params.id_registro);
    const [rows] = await pool.query(`SELECT * FROM sipre_registros_censo WHERE id_registro = ?`, [id]);
    if (!rows.length) return res.status(404).json({ error: 'Registro não encontrado' });

    const reg = rows[0];
    if (!await checarAcesso(req.user, reg.id_escola)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }
    if (await escolaBloqueada(reg.id_escola)) {
      return res.status(409).json({ error: 'Escola finalizada' });
    }

    await pool.query(`DELETE FROM sipre_registros_censo WHERE id_registro = ?`, [id]);

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_registros_censo',
      id_registro_afetado: id,
      acao: 'exclusao',
      valor_anterior: reg,
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---------- GET /api/censo/recursos ----------

router.get('/recursos', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT id_recurso, nome_recurso FROM sipre_recursos_avaliacao WHERE ativo = 1 ORDER BY nome_recurso`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// ---------- GET /api/censo/tipos-deficiencia ----------

router.get('/tipos-deficiencia', async (req, res) => {
  // Lista do Censo MEC
  res.json([
    { id: 0, nome: 'Não informado' },
    { id: 1, nome: 'Baixa visão' },
    { id: 2, nome: 'Visão monocular' },
    { id: 3, nome: 'Cegueira' },
    { id: 4, nome: 'Deficiência auditiva' },
    { id: 5, nome: 'Surdez' },
    { id: 6, nome: 'Surdocegueira' },
    { id: 7, nome: 'Deficiência física' },
    { id: 8, nome: 'Deficiência intelectual' },
    { id: 9, nome: 'Transtorno do espectro autista' },
    { id: 10, nome: 'Altas habilidades / superdotação' },
    { id: 11, nome: 'Não possui' },
  ]);
});

// ---------- POST /api/censo/:id_registro/aceitar-conferencia ----------
// Marca o caso como conferido (tira a flag caso_conferencia)
router.post('/:id_registro/aceitar-conferencia', async (req, res, next) => {
  try {
    const id = Number(req.params.id_registro);
    const [rows] = await pool.query(
      `SELECT * FROM sipre_registros_censo WHERE id_registro = ?`, [id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Registro não encontrado' });

    const reg = rows[0];
    if (!await checarAcesso(req.user, reg.id_escola)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }
    if (await escolaBloqueada(reg.id_escola)) {
      return res.status(409).json({ error: 'Escola finalizada' });
    }

    await pool.query(
      `UPDATE sipre_registros_censo SET caso_conferencia = 0 WHERE id_registro = ?`,
      [id]
    );

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_registros_censo',
      id_registro_afetado: id,
      acao: 'edicao',
      valor_anterior: { caso_conferencia: 1 },
      valor_novo: { caso_conferencia: 0, motivo: 'aceito-em-conferencia' },
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---------- DELETE /api/censo/por-estudante/:id_estudante ----------
// Toggle de registro: usuário clicou de novo no botão marcado, quer limpar.
// Se o estudante for da base, deleta o registro (volta ao estado "sem registro").
// Se for aluno novo (id_estudante NULL), bloqueia (deve usar o DELETE por id_registro).
router.delete('/por-estudante/:id_estudante', async (req, res, next) => {
  try {
    const idEst = Number(req.params.id_estudante);

    const [rows] = await pool.query(
      `SELECT rc.*, eb.id_escola
         FROM sipre_registros_censo rc
         JOIN sipre_estudantes_base eb ON eb.id_estudante = rc.id_estudante
        WHERE rc.id_estudante = ?`,
      [idEst]
    );
    if (!rows.length) return res.status(404).json({ error: 'Sem registro para apagar' });

    const reg = rows[0];
    if (!await checarAcesso(req.user, reg.id_escola)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }
    if (await escolaBloqueada(reg.id_escola)) {
      return res.status(409).json({ error: 'Escola finalizada' });
    }

    await pool.query(`DELETE FROM sipre_registros_censo WHERE id_registro = ?`, [reg.id_registro]);

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_registros_censo',
      id_registro_afetado: reg.id_registro,
      acao: 'exclusao',
      valor_anterior: reg,
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---------- POST /api/censo/baixa-frequencia/justificar ----------
// Acompanhamento marca um caso de baixa frequência prévia como verificado/justificado.
// Cria ou atualiza o registro de censo com a justificativa.
router.post('/baixa-frequencia/justificar', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const schema = z.object({
      id_estudante: z.number().int().positive(),
      justificativa: z.string().min(3),
      situacao_censo: z.enum(SITUACOES).optional(),
    });
    const d = schema.parse(req.body);

    const [estRows] = await conn.query(
      `SELECT eb.id_escola FROM sipre_estudantes_base eb WHERE eb.id_estudante = ?`,
      [d.id_estudante]
    );
    if (!estRows.length) return res.status(404).json({ error: 'Estudante não encontrado' });

    if (!await checarAcesso(req.user, estRows[0].id_escola)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }
    if (await escolaBloqueada(estRows[0].id_escola)) {
      return res.status(409).json({ error: 'Escola finalizada' });
    }

    await conn.beginTransaction();

    const [existeRows] = await conn.query(
      `SELECT id_registro FROM sipre_registros_censo WHERE id_estudante = ?`,
      [d.id_estudante]
    );

    if (existeRows.length) {
      await conn.query(
        `UPDATE sipre_registros_censo
            SET baixa_frequencia_justificativa = ?,
                baixa_frequencia_verificada = 1,
                id_usuario_registro = ?
                ${d.situacao_censo ? ', situacao_censo = ?' : ''}
          WHERE id_registro = ?`,
        d.situacao_censo
          ? [d.justificativa, req.user.id, d.situacao_censo, existeRows[0].id_registro]
          : [d.justificativa, req.user.id, existeRows[0].id_registro]
      );
    } else {
      // Cria registro de "ausente" (default p/ baixa freq) com a justificativa
      const [eb] = await conn.query(
        `SELECT * FROM sipre_estudantes_base WHERE id_estudante = ?`, [d.id_estudante]
      );
      await conn.query(
        `INSERT INTO sipre_registros_censo
          (id_estudante, id_escola, ano_escolaridade, turma_original,
           situacao_censo,
           estudante_novo, confirmado_presencialmente,
           baixa_frequencia_justificativa, baixa_frequencia_verificada,
           id_usuario_registro)
         VALUES (?, ?, ?, ?, ?, FALSE, TRUE, ?, 1, ?)`,
        [
          d.id_estudante, eb[0].id_escola, eb[0].ano_escolaridade, eb[0].turma_original,
          d.situacao_censo || 'ausente',
          d.justificativa, req.user.id,
        ]
      );
    }

    await conn.commit();

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_registros_censo',
      acao: 'edicao',
      valor_novo: { id_estudante: d.id_estudante, justificativa_baixa_freq: d.justificativa },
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
