import { Router } from 'express';
import { z } from 'zod';
import pool from '../db.js';
import { autenticar } from '../middleware/auth.js';
import { logAuditoria } from '../services/audit.js';

const router = Router();
router.use(autenticar);

/**
 * GET /api/estudantes
 * Filtros:
 *  - id_escola (obrigatório p/ acompanhamento)
 *  - turma
 *  - ano_escolaridade
 *  - busca (nome)
 *  - situacao_censo (presente|ausente|falta_muito|nunca_frequentou|remanejado_turma|transferido_escola|sem_registro)
 *  - apenas_novos (true/false)
 *  - apenas_conferencia (true/false)
 *  - pcd, possui_laudo
 *  - pagina, limite
 */
router.get('/', async (req, res, next) => {
  try {
    const {
      id_escola, turma, ano_escolaridade, busca,
      situacao_censo, apenas_novos, apenas_conferencia,
      pcd, possui_laudo,
      pagina = 1, limite = 50,
    } = req.query;

    const idEscolaNum = Number(id_escola);
    if (req.user.perfil !== 'admin') {
      if (!idEscolaNum) return res.status(400).json({ error: 'id_escola obrigatório' });
      const [acl] = await pool.query(
        `SELECT 1 FROM sipre_usuario_escola WHERE id_usuario = ? AND id_escola = ?`,
        [req.user.id, idEscolaNum]
      );
      if (!acl.length) return res.status(403).json({ error: 'Acesso negado' });
    }

    // Para listar alunos novos junto, fazemos UNION:
    // 1) estudantes da base (com LEFT JOIN no censo)
    // 2) registros do censo onde id_estudante IS NULL (alunos novos)
    const where = ['eb.ativo_base = 1'];
    const params = [];

    if (idEscolaNum) {
      where.push('eb.id_escola = ?');
      params.push(idEscolaNum);
    }
    if (turma) {
      where.push('eb.turma_original = ?');
      params.push(turma);
    }
    if (ano_escolaridade) {
      where.push('eb.ano_escolaridade = ?');
      params.push(ano_escolaridade);
    }
    if (busca) {
      where.push('eb.nome_completo LIKE ?');
      params.push(`%${busca}%`);
    }
    if (situacao_censo === 'sem_registro') {
      where.push('rc.id_registro IS NULL');
    } else if (situacao_censo) {
      where.push('rc.situacao_censo = ?');
      params.push(situacao_censo);
    }
    if (apenas_conferencia === 'true') {
      where.push('rc.caso_conferencia = 1');
    }
    if (req.query.apenas_baixa_freq === 'true') {
      where.push("eb.frequencia_1tri = 'BAIXA FREQUÊNCIA'");
    }
    if (req.query.baixa_freq_pendente === 'true') {
      where.push("eb.frequencia_1tri = 'BAIXA FREQUÊNCIA'");
      where.push('(rc.baixa_frequencia_verificada IS NULL OR rc.baixa_frequencia_verificada = 0)');
    }
    if (pcd) {
      where.push('COALESCE(rc.pcd_censo, eb.pcd_base) = ?');
      params.push(pcd);
    }
    if (possui_laudo) {
      where.push('rc.possui_laudo = ?');
      params.push(possui_laudo);
    }

    const limiteNum = Math.min(Number(limite) || 50, 500);
    const offset = (Math.max(Number(pagina) || 1, 1) - 1) * limiteNum;

    // Modo "apenas novos": busca direto da tabela registros
    if (apenas_novos === 'true') {
      const novosWhere = ['rc.estudante_novo = 1'];
      const novosParams = [];
      if (idEscolaNum) { novosWhere.push('rc.id_escola = ?'); novosParams.push(idEscolaNum); }
      if (busca) { novosWhere.push('rc.novo_nome_completo LIKE ?'); novosParams.push(`%${busca}%`); }
      if (turma) {
        novosWhere.push('(rc.turma_original = ? OR rc.turma_informada_censo = ?)');
        novosParams.push(turma, turma);
      }

      const [novos] = await pool.query(
        `SELECT NULL AS id_estudante, rc.id_registro, rc.id_escola,
                rc.novo_nome_completo AS nome_completo,
                rc.novo_data_nascimento AS data_nascimento,
                rc.turma_original, rc.turma_informada_censo, rc.ano_escolaridade,
                rc.situacao_censo, rc.estudante_novo, rc.confirmado_presencialmente,
                rc.caso_conferencia, rc.pcd_censo, rc.possui_laudo, rc.observacoes,
                rc.registrado_em
           FROM sipre_registros_censo rc
          WHERE ${novosWhere.join(' AND ')}
          ORDER BY rc.novo_nome_completo
          LIMIT ? OFFSET ?`,
        [...novosParams, limiteNum, offset]
      );
      const [[{ total }]] = await pool.query(
        `SELECT COUNT(*) AS total FROM sipre_registros_censo rc WHERE ${novosWhere.join(' AND ')}`,
        novosParams
      );
      return res.json({ dados: novos, total, pagina: Number(pagina), limite: limiteNum });
    }

    const sqlBase = `
      FROM sipre_estudantes_base eb
      LEFT JOIN sipre_registros_censo rc ON rc.id_estudante = eb.id_estudante
      LEFT JOIN sipre_rodada_registros ant
             ON ant.id_rodada = (
                  SELECT MAX(r.id_rodada) FROM sipre_rodadas r WHERE r.status = 'encerrada'
                )
            AND ant.id_estudante = eb.id_estudante
      WHERE ${where.join(' AND ')}
    `;

    const [rows] = await pool.query(
      `SELECT eb.id_estudante, eb.id_escola, eb.cpf, eb.nome_completo, eb.data_nascimento,
              eb.ano_escolaridade, eb.turma_original, eb.situacao_base, eb.pcd_base,
              eb.cor_raca, eb.sexo, eb.presenca_fev, eb.presenca_mar, eb.frequencia_1tri,
              eb.media_freq_calculada, eb.telefone_responsavel,
              rc.id_registro, rc.situacao_censo, rc.turma_informada_censo,
              rc.estudante_novo, rc.confirmado_presencialmente,
              rc.pcd_censo, rc.possui_laudo, rc.caso_conferencia,
              rc.tipo_deficiencia, rc.possui_pei, rc.professor_apoio, rc.sala_recursos,
              rc.pcd_adicionado_por_usuario,
              rc.qtd_faltas_periodo, rc.faltas_consecutivas, rc.motivo_falta,
              rc.baixa_frequencia_justificativa, rc.baixa_frequencia_verificada,
              rc.observacoes, rc.registrado_em,
              ant.situacao_censo AS situacao_anterior,
              ant.turma_original AS turma_anterior,
              ant.turma_informada_censo AS turma_informada_anterior,
              ant.pcd_censo AS pcd_anterior
         ${sqlBase}
         ORDER BY eb.nome_completo
         LIMIT ? OFFSET ?`,
      [...params, limiteNum, offset]
    );

    const [[{ total: totalBase }]] = await pool.query(
      `SELECT COUNT(*) AS total ${sqlBase}`,
      params
    );

    let novos = [];
    let totalNovos = 0;
    const podeIncluirNovos = situacao_censo !== 'sem_registro' &&
      req.query.apenas_baixa_freq !== 'true' && req.query.baixa_freq_pendente !== 'true';

    if (podeIncluirNovos) {
      const novosWhere = ['rc.estudante_novo = 1'];
      const novosParams = [];
      if (idEscolaNum) { novosWhere.push('rc.id_escola = ?'); novosParams.push(idEscolaNum); }
      if (turma) { novosWhere.push('(rc.turma_original = ? OR rc.turma_informada_censo = ?)'); novosParams.push(turma, turma); }
      if (ano_escolaridade) { novosWhere.push('rc.ano_escolaridade = ?'); novosParams.push(ano_escolaridade); }
      if (busca) { novosWhere.push('rc.novo_nome_completo LIKE ?'); novosParams.push(`%${busca}%`); }
      if (situacao_censo) { novosWhere.push('rc.situacao_censo = ?'); novosParams.push(situacao_censo); }
      if (apenas_conferencia === 'true') novosWhere.push('rc.caso_conferencia = 1');
      if (pcd) { novosWhere.push('rc.pcd_censo = ?'); novosParams.push(pcd); }
      if (possui_laudo) { novosWhere.push('rc.possui_laudo = ?'); novosParams.push(possui_laudo); }

      [novos] = await pool.query(
        `SELECT NULL AS id_estudante, rc.id_registro, rc.id_escola,
                rc.novo_cpf AS cpf, rc.novo_matricula AS matricula,
                rc.novo_nome_completo AS nome_completo,
                rc.novo_data_nascimento AS data_nascimento,
                rc.ano_escolaridade, rc.turma_original, rc.turma_informada_censo,
                NULL AS situacao_base, 'nao_informado' AS pcd_base,
                NULL AS cor_raca, NULL AS sexo, NULL AS presenca_fev, NULL AS presenca_mar,
                NULL AS frequencia_1tri, NULL AS media_freq_calculada, NULL AS telefone_responsavel,
                rc.situacao_censo, rc.estudante_novo, rc.confirmado_presencialmente,
                rc.pcd_censo, rc.possui_laudo, rc.caso_conferencia,
                rc.tipo_deficiencia, rc.possui_pei, rc.professor_apoio, rc.sala_recursos,
                rc.pcd_adicionado_por_usuario, rc.qtd_faltas_periodo, rc.faltas_consecutivas,
                rc.motivo_falta, rc.baixa_frequencia_justificativa,
                rc.baixa_frequencia_verificada, rc.cadastro_status,
                rc.observacoes, rc.registrado_em
           FROM sipre_registros_censo rc
          WHERE ${novosWhere.join(' AND ')}
          ORDER BY rc.novo_nome_completo LIMIT 500`,
        novosParams,
      );
      const [[countNovos]] = await pool.query(
        `SELECT COUNT(*) AS total FROM sipre_registros_censo rc WHERE ${novosWhere.join(' AND ')}`,
        novosParams,
      );
      totalNovos = countNovos.total;
    }

    const dados = [...rows, ...novos].sort((a, b) =>
      String(a.nome_completo || '').localeCompare(String(b.nome_completo || ''), 'pt-BR')
    );
    res.json({ dados, total: totalBase + totalNovos, pagina: Number(pagina), limite: limiteNum });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT eb.*, rc.id_registro, rc.situacao_censo, rc.turma_informada_censo,
              rc.estudante_novo, rc.confirmado_presencialmente,
              rc.pcd_censo, rc.possui_laudo, rc.caso_conferencia,
              rc.tipo_deficiencia, rc.possui_pei, rc.professor_apoio,
              rc.sala_recursos, rc.condicao_investigacao,
              rc.observacao_educacao_especial, rc.frequenta_aee,
              rc.possui_profissional_apoio, rc.pcd_adicionado_por_usuario,
              rc.qtd_faltas_periodo, rc.faltas_consecutivas,
              rc.observacoes, rc.registrado_em, rc.atualizado_em,
              ant.situacao_censo AS situacao_anterior,
              ant.turma_original AS turma_anterior,
              ant.turma_informada_censo AS turma_informada_anterior,
              ant.pcd_censo AS pcd_anterior
         FROM sipre_estudantes_base eb
         LEFT JOIN sipre_registros_censo rc ON rc.id_estudante = eb.id_estudante
         LEFT JOIN sipre_rodada_registros ant
                ON ant.id_rodada = (
                     SELECT MAX(r.id_rodada) FROM sipre_rodadas r WHERE r.status = 'encerrada'
                   )
               AND ant.id_estudante = eb.id_estudante
        WHERE eb.id_estudante = ? AND eb.ativo_base = 1`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Estudante não encontrado' });

    if (req.user.perfil !== 'admin') {
      const [acl] = await pool.query(
        `SELECT 1 FROM sipre_usuario_escola WHERE id_usuario = ? AND id_escola = ?`,
        [req.user.id, rows[0].id_escola]
      );
      if (!acl.length) return res.status(403).json({ error: 'Acesso negado' });
    }

    // recursos vinculados (se houver registro)
    let recursos = [];
    let tipos_deficiencia = [];
    if (rows[0].id_registro) {
      const [rrows] = await pool.query(
        `SELECT r.id_recurso, r.nome_recurso
           FROM sipre_estudante_recurso er
           JOIN sipre_recursos_avaliacao r ON r.id_recurso = er.id_recurso
          WHERE er.id_registro = ?`,
        [rows[0].id_registro]
      );
      recursos = rrows;
      const [drows] = await pool.query(
        `SELECT id_tipo FROM sipre_registro_deficiencia WHERE id_registro = ? ORDER BY id_tipo`,
        [rows[0].id_registro]
      );
      tipos_deficiencia = drows.map((item) => item.id_tipo);
    }

    res.json({ ...rows[0], recursos, tipos_deficiencia });
  } catch (err) {
    next(err);
  }
});

// ---------- PUT /api/estudantes/:id — editar dados pessoais ----------
// Permite ajustar dados que vieram da planilha (CPF, cor/raça, sexo,
// data de nascimento, responsável). Útil quando a base oficial tinha erros.
router.put('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      cpf: z.string().optional().nullable(),
      nome_completo: z.string().min(2).optional(),
      data_nascimento: z.string().optional().nullable(), // YYYY-MM-DD
      nome_responsavel: z.string().optional().nullable(),
      telefone_responsavel: z.string().optional().nullable(),
      cor_raca: z.string().optional().nullable(),
      sexo: z.string().optional().nullable(),
    });
    const dados = schema.parse(req.body);

    // Verifica acesso
    const [estRows] = await pool.query(
      `SELECT id_escola FROM sipre_estudantes_base WHERE id_estudante = ? AND ativo_base=1`, [id]
    );
    if (!estRows.length) return res.status(404).json({ error: 'Estudante não encontrado' });

    if (req.user.perfil !== 'admin') {
      const [acl] = await pool.query(
        `SELECT 1 FROM sipre_usuario_escola WHERE id_usuario = ? AND id_escola = ?`,
        [req.user.id, estRows[0].id_escola]
      );
      if (!acl.length) return res.status(403).json({ error: 'Acesso negado' });
    }

    // Valor anterior pra log
    const [antesRows] = await pool.query(
      `SELECT * FROM sipre_estudantes_base WHERE id_estudante = ?`, [id]
    );

    // Monta UPDATE dinâmico só com campos enviados
    const sets = [];
    const params = [];
    for (const k of Object.keys(dados)) {
      if (dados[k] !== undefined) {
        sets.push(`${k} = ?`);
        params.push(dados[k] === '' ? null : dados[k]);
      }
    }
    if (!sets.length) return res.status(400).json({ error: 'Nenhum campo para atualizar' });

    params.push(id);
    await pool.query(
      `UPDATE sipre_estudantes_base SET ${sets.join(', ')} WHERE id_estudante = ?`, params
    );

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_estudantes_base',
      id_registro_afetado: id,
      acao: 'edicao',
      valor_anterior: antesRows[0],
      valor_novo: dados,
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
