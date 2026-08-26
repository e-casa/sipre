import { Router } from 'express';
import { z } from 'zod';
import pool from '../db.js';
import { autenticar, exigirPerfil } from '../middleware/auth.js';
import { logAuditoria } from '../services/audit.js';

const router = Router();
router.use(autenticar, exigirPerfil('admin'));

function apenasDigitos(valor) {
  return String(valor || '').replace(/\D/g, '');
}

function normalizarTexto(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function dataCurta(valor) {
  return valor ? String(valor).slice(0, 10) : '';
}

function chavesComparacao(item) {
  const chaves = [];
  if (item.id_estudante) chaves.push(`id:${item.id_estudante}`);
  const inep = apenasDigitos(item.id_inep);
  if (inep) chaves.push(`inep:${inep}`);
  const cpf = apenasDigitos(item.cpf);
  if (cpf.length === 11) chaves.push(`cpf:${cpf}`);
  const nome = normalizarTexto(item.nome_completo);
  const nascimento = dataCurta(item.data_nascimento);
  if (nome && nascimento) chaves.push(`nome-data:${nome}|${nascimento}`);
  return chaves;
}

function normalizarAno(valor) {
  const texto = normalizarTexto(valor);
  if (!texto || texto === '#n/a') return 'nao_informado';
  const grei = texto.match(/^grei\s*(\d+)/);
  if (grei) return `grei:${grei[1]}`;
  const aceleracao = texto.match(/^(?:gra|aceleracao)\s*(\d+)/);
  if (aceleracao) return `aceleracao:${aceleracao[1]}`;
  const regular = texto.match(/^(?:gr\s*)?(\d+)\s*(?:°|o)?\s*(?:ano)?/);
  if (regular) return `regular:${regular[1]}`;
  return texto;
}

function normalizarPcd(valor) {
  return normalizarTexto(valor) === 'sim' ? 'sim' : 'nao';
}

function projetarRegistro(row) {
  return {
    id_registro: row.id_registro ?? row.id_registro_origem,
    id_estudante: row.id_estudante,
    id_escola: row.id_escola,
    nome_escola: row.nome_escola,
    cpf: row.cpf,
    nome_completo: row.nome_completo,
    data_nascimento: dataCurta(row.data_nascimento) || null,
    ano_escolaridade: row.ano_escolaridade,
    turma_original: row.turma_original,
    turma_informada_censo: row.turma_informada_censo,
    situacao_censo: row.situacao_censo,
    estudante_novo: Boolean(row.estudante_novo),
    pcd_censo: row.pcd_censo,
    possui_laudo: row.possui_laudo,
    caso_conferencia: Boolean(row.caso_conferencia),
    id_inep: row.id_inep || null,
    cor_raca: row.cor_raca || null,
    sexo: row.sexo || null,
    tipo_deficiencia: row.tipo_deficiencia || null,
    status_importacao: row.status_importacao || null,
  };
}

async function registrosDaRodada(conn, rodada) {
  const [baseRows] = await conn.query(
    `SELECT re.id_item AS id_registro, re.id_estudante, re.id_escola,
            re.nome_escola, re.id_inep, re.cpf, re.nome_completo,
            re.data_nascimento, re.ano_escolaridade, re.turma_original,
            NULL AS turma_informada_censo, NULL AS situacao_censo,
            0 AS estudante_novo, re.pcd_base AS pcd_censo,
            re.possui_laudo, 0 AS caso_conferencia, re.cor_raca, re.sexo,
            re.tipo_deficiencia, re.status_importacao
       FROM sipre_rodada_estudantes re
      WHERE re.id_rodada=?
        AND re.status_importacao IN ('historico','importado')
      ORDER BY re.nome_completo`,
    [rodada.id_rodada],
  );
  if (baseRows.length) return baseRows.map(projetarRegistro);

  if (rodada.status === 'ativa') {
    const [rows] = await conn.query(
      `SELECT rc.id_registro, rc.id_estudante, rc.id_escola, e.nome_escola,
              COALESCE(eb.cpf, rc.novo_cpf) AS cpf,
              COALESCE(eb.nome_completo, rc.novo_nome_completo) AS nome_completo,
              COALESCE(eb.data_nascimento, rc.novo_data_nascimento) AS data_nascimento,
              rc.ano_escolaridade, rc.turma_original, rc.turma_informada_censo,
              rc.situacao_censo, rc.estudante_novo, rc.pcd_censo,
              rc.possui_laudo, rc.caso_conferencia
         FROM sipre_registros_censo rc
         JOIN sipre_escolas e ON e.id_escola = rc.id_escola
         LEFT JOIN sipre_estudantes_base eb ON eb.id_estudante = rc.id_estudante
        ORDER BY COALESCE(eb.nome_completo, rc.novo_nome_completo)`,
    );
    return rows.map(projetarRegistro);
  }

  const [rows] = await conn.query(
    `SELECT * FROM sipre_rodada_registros
      WHERE id_rodada = ? ORDER BY nome_completo`,
    [rodada.id_rodada],
  );
  return rows.map(projetarRegistro);
}

router.get('/', async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT r.*,
              CASE WHEN r.status = 'ativa'
                   THEN (SELECT COUNT(*) FROM sipre_registros_censo)
                   ELSE r.total_registros
              END AS total,
              (SELECT COUNT(*) FROM sipre_rodada_estudantes re
                WHERE re.id_rodada=r.id_rodada
                  AND re.status_importacao='duplicidade') AS total_duplicidades,
              (SELECT COUNT(*) FROM sipre_rodada_estudantes re
                WHERE re.id_rodada=r.id_rodada
                  AND re.status_importacao='erro') AS total_erros_base
         FROM sipre_rodadas r
        ORDER BY r.data_referencia DESC, r.id_rodada DESC`,
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

const novaRodadaSchema = z.object({
  nome: z.string().min(3).max(150),
  data_referencia: z.string().min(10),
  observacoes: z.string().optional().nullable(),
  confirmar_encerramento: z.literal(true),
});

router.post('/', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const dados = novaRodadaSchema.parse(req.body);
    await conn.beginTransaction();

    const [ativas] = await conn.query(
      `SELECT * FROM sipre_rodadas WHERE status = 'ativa' ORDER BY id_rodada DESC LIMIT 1 FOR UPDATE`,
    );
    if (!ativas.length) {
      throw new Error('Nenhuma rodada ativa encontrada');
    }
    const atual = ativas[0];

    const [registros] = await conn.query(
      `SELECT rc.*, e.nome_escola,
              COALESCE(eb.cpf, rc.novo_cpf) AS cpf_comparacao,
              COALESCE(eb.nome_completo, rc.novo_nome_completo) AS nome_comparacao,
              COALESCE(eb.data_nascimento, rc.novo_data_nascimento) AS nascimento_comparacao,
              eb.nome_responsavel AS base_nome_responsavel,
              eb.situacao_base, eb.pcd_base, eb.origem_base,
              eb.cor_raca, eb.sexo, eb.presenca_fev, eb.presenca_mar,
              eb.frequencia_1tri, eb.media_freq_calculada,
              eb.telefone_responsavel
         FROM sipre_registros_censo rc
         JOIN sipre_escolas e ON e.id_escola = rc.id_escola
         LEFT JOIN sipre_estudantes_base eb ON eb.id_estudante = rc.id_estudante
        ORDER BY rc.id_registro`,
    );

    if (registros.length) {
      const valores = registros.map((row) => [
        atual.id_rodada,
        row.id_registro,
        row.id_estudante,
        row.id_escola,
        row.nome_escola,
        row.cpf_comparacao || null,
        row.nome_comparacao,
        row.nascimento_comparacao || null,
        row.ano_escolaridade,
        row.turma_original,
        row.turma_informada_censo,
        row.situacao_censo,
        Boolean(row.estudante_novo),
        row.pcd_censo,
        row.possui_laudo,
        Boolean(row.caso_conferencia),
        JSON.stringify(row),
      ]);
      for (let inicio = 0; inicio < valores.length; inicio += 500) {
        await conn.query(
          `INSERT INTO sipre_rodada_registros
            (id_rodada, id_registro_origem, id_estudante, id_escola, nome_escola,
             cpf, nome_completo, data_nascimento, ano_escolaridade, turma_original,
             turma_informada_censo, situacao_censo, estudante_novo, pcd_censo,
             possui_laudo, caso_conferencia, dados_json)
           VALUES ?`,
          [valores.slice(inicio, inicio + 500)],
        );
      }
    }

    await conn.query(
      `UPDATE sipre_rodadas
          SET status = 'encerrada', encerrado_por = ?, encerrado_em = NOW(),
              total_registros = ?
        WHERE id_rodada = ?`,
      [req.user.id, registros.length, atual.id_rodada],
    );

    await conn.query(
      `UPDATE sipre_pendencias
          SET status = 'cancelada',
              resolucao = COALESCE(resolucao, 'Encerrada automaticamente com a rodada anterior'),
              resolvido_em = COALESCE(resolvido_em, NOW())
        WHERE status IN ('aberta', 'em_analise', 'devolvida_escola')`,
    );
    await conn.query(`DELETE FROM sipre_fechamento_turma`);
    await conn.query(`DELETE FROM sipre_fechamento_escola`);
    await conn.query(`DELETE FROM sipre_registros_censo`);

    const [resultado] = await conn.query(
      `INSERT INTO sipre_rodadas
        (nome, data_referencia, status, observacoes, criado_por)
       VALUES (?, ?, 'ativa', ?, ?)`,
      [dados.nome, dados.data_referencia, dados.observacoes || null, req.user.id],
    );

    // A próxima rodada nasce com uma cópia provisória da base vigente. Assim a
    // equipe continua enxergando os estudantes e o histórico enquanto aguarda
    // o novo arquivo. A importação da rodada substitui esta fotografia.
    await conn.query(
      `INSERT INTO sipre_rodada_estudantes
        (id_rodada, linha_origem, id_estudante, id_escola, codigo_escola,
         nome_escola, id_inep, cpf, nome_completo, data_nascimento,
         ano_escolaridade, turma_original, cor_raca, sexo, pcd_base,
         tipo_deficiencia, nome_responsavel, possui_laudo,
         status_importacao, motivo_status, dados_json)
       SELECT ?, -eb.id_estudante, eb.id_estudante, eb.id_escola,
              e.codigo_escola, e.nome_escola, eb.id_inep, eb.cpf,
              eb.nome_completo, eb.data_nascimento, eb.ano_escolaridade,
              eb.turma_original, eb.cor_raca, eb.sexo, eb.pcd_base,
              eb.tipo_deficiencia_base, eb.nome_responsavel,
              eb.possui_laudo_base, 'importado',
              'Base provisória herdada da rodada anterior',
              JSON_OBJECT('origem', 'base_provisoria')
         FROM sipre_estudantes_base eb
         JOIN sipre_escolas e ON e.id_escola=eb.id_escola
        WHERE eb.ativo_base=1`,
      [resultado.insertId],
    );
    const [[{ total_base }]] = await conn.query(
      `SELECT COUNT(*) total_base FROM sipre_rodada_estudantes WHERE id_rodada=? AND status_importacao='importado'`,
      [resultado.insertId],
    );
    await conn.query(
      `UPDATE sipre_rodadas
          SET total_base=?, arquivo_base='Base provisória herdada da rodada anterior',
              base_importada_em=NOW()
        WHERE id_rodada=?`,
      [total_base, resultado.insertId],
    );
    await conn.query(
      `UPDATE sipre_estudantes_base SET id_rodada_base=? WHERE ativo_base=1`,
      [resultado.insertId],
    );
    await conn.commit();

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_rodadas',
      id_registro_afetado: resultado.insertId,
      acao: 'criacao',
      valor_anterior: { id_rodada: atual.id_rodada, nome: atual.nome, total: registros.length },
      valor_novo: dados,
    });

    res.status(201).json({
      id_rodada: resultado.insertId,
      rodada_anterior: atual.id_rodada,
      registros_arquivados: registros.length,
    });
  } catch (error) {
    await conn.rollback();
    next(error);
  } finally {
    conn.release();
  }
});

router.get('/comparar', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const schema = z.object({
      anterior: z.coerce.number().int().positive(),
      atual: z.coerce.number().int().positive(),
      tipo: z.enum(['todos', 'alterados', 'novos', 'nao_localizados', 'sem_alteracao']).optional().default('alterados'),
      busca: z.string().optional().default(''),
      limite: z.coerce.number().int().min(1).max(1000).optional().default(500),
    }).refine((d) => d.anterior !== d.atual, { message: 'Selecione duas rodadas diferentes' });
    const filtros = schema.parse(req.query);

    const [rodadas] = await conn.query(
      `SELECT * FROM sipre_rodadas WHERE id_rodada IN (?, ?)`,
      [filtros.anterior, filtros.atual],
    );
    const anterior = rodadas.find((r) => r.id_rodada === filtros.anterior);
    const atual = rodadas.find((r) => r.id_rodada === filtros.atual);
    if (!anterior || !atual) return res.status(404).json({ error: 'Rodada não encontrada' });

    const [itensAnteriores, itensAtuais] = await Promise.all([
      registrosDaRodada(conn, anterior),
      registrosDaRodada(conn, atual),
    ]);

    const indiceAtual = new Map();
    itensAtuais.forEach((item, indice) => {
      chavesComparacao(item).forEach((chave) => {
        if (!indiceAtual.has(chave)) indiceAtual.set(chave, []);
        indiceAtual.get(chave).push(indice);
      });
    });

    const usados = new Set();
    const comparados = [];
    for (const itemAnterior of itensAnteriores) {
      let indiceEncontrado = -1;
      for (const chave of chavesComparacao(itemAnterior)) {
        const candidatos = indiceAtual.get(chave) || [];
        const livre = candidatos.find((indice) => !usados.has(indice));
        if (livre !== undefined) {
          indiceEncontrado = livre;
          break;
        }
      }

      if (indiceEncontrado < 0) {
        comparados.push({ tipo: 'nao_localizados', alteracoes: ['Não aparece na rodada atual'], anterior: itemAnterior, atual: null });
        continue;
      }

      usados.add(indiceEncontrado);
      const itemAtual = itensAtuais[indiceEncontrado];
      const alteracoes = [];
      if (itemAnterior.situacao_censo && itemAtual.situacao_censo && itemAnterior.situacao_censo !== itemAtual.situacao_censo) alteracoes.push('Situação');
      const turmaAnterior = itemAnterior.turma_informada_censo || itemAnterior.turma_original;
      const turmaAtual = itemAtual.turma_informada_censo || itemAtual.turma_original;
      if (normalizarTexto(turmaAnterior) !== normalizarTexto(turmaAtual)) alteracoes.push('Turma');
      if (normalizarAno(itemAnterior.ano_escolaridade) !== normalizarAno(itemAtual.ano_escolaridade)) alteracoes.push('Ano');
      if (itemAnterior.id_escola !== itemAtual.id_escola) alteracoes.push('Escola');
      if (normalizarPcd(itemAnterior.pcd_censo) !== normalizarPcd(itemAtual.pcd_censo)) alteracoes.push('Educação Especial');
      comparados.push({
        tipo: alteracoes.length ? 'alterados' : 'sem_alteracao',
        alteracoes,
        anterior: itemAnterior,
        atual: itemAtual,
      });
    }

    itensAtuais.forEach((item, indice) => {
      if (!usados.has(indice)) {
        comparados.push({ tipo: 'novos', alteracoes: ['Novo na rodada atual'], anterior: null, atual: item });
      }
    });

    const resumo = {
      total_anterior: itensAnteriores.length,
      total_atual: itensAtuais.length,
      alterados: comparados.filter((item) => item.tipo === 'alterados').length,
      novos: comparados.filter((item) => item.tipo === 'novos').length,
      nao_localizados: comparados.filter((item) => item.tipo === 'nao_localizados').length,
      sem_alteracao: comparados.filter((item) => item.tipo === 'sem_alteracao').length,
      mudaram_escola: comparados.filter((item) => item.alteracoes.includes('Escola')).length,
      mudaram_turma: comparados.filter((item) => item.alteracoes.includes('Turma')).length,
      mudaram_ano: comparados.filter((item) => item.alteracoes.includes('Ano')).length,
      mudaram_pcd: comparados.filter((item) => item.alteracoes.includes('Educação Especial')).length,
    };

    const [qualidadeRows] = await conn.query(
      `SELECT id_rodada, status_importacao, COUNT(*) total
         FROM sipre_rodada_estudantes
        WHERE id_rodada IN (?, ?)
        GROUP BY id_rodada, status_importacao`,
      [anterior.id_rodada, atual.id_rodada],
    );
    const qualidade = Object.fromEntries([anterior, atual].map((rodada) => [
      rodada.id_rodada,
      Object.fromEntries(qualidadeRows
        .filter((row) => row.id_rodada === rodada.id_rodada)
        .map((row) => [row.status_importacao, row.total])),
    ]));

    const escolasMap = new Map();
    const escolaEntry = (id, nome, preferirNome = false) => {
      const key = id ? `id:${id}` : `nome:${nome || 'Sem escola'}`;
      if (!escolasMap.has(key)) escolasMap.set(key, { id_escola: id || null, nome_escola: nome || 'Sem escola', total_anterior: 0, total_atual: 0, novos: 0, nao_localizados: 0 });
      const escola = escolasMap.get(key);
      if (preferirNome && nome) escola.nome_escola = nome;
      return escola;
    };
    comparados.forEach((item) => {
      if (item.anterior) escolaEntry(item.anterior.id_escola, item.anterior.nome_escola).total_anterior += 1;
      if (item.atual) escolaEntry(item.atual.id_escola, item.atual.nome_escola, true).total_atual += 1;
      if (item.tipo === 'novos' && item.atual) escolaEntry(item.atual.id_escola, item.atual.nome_escola, true).novos += 1;
      if (item.tipo === 'nao_localizados' && item.anterior) escolaEntry(item.anterior.id_escola, item.anterior.nome_escola).nao_localizados += 1;
    });
    const por_escola = [...escolasMap.values()]
      .map((escola) => ({ ...escola, saldo: escola.total_atual - escola.total_anterior }))
      .sort((a, b) => a.nome_escola.localeCompare(b.nome_escola, 'pt-BR'));

    const termo = normalizarTexto(filtros.busca);
    const itens = comparados
      .filter((item) => filtros.tipo === 'todos' || item.tipo === filtros.tipo)
      .filter((item) => {
        if (!termo) return true;
        return normalizarTexto(item.atual?.nome_completo || item.anterior?.nome_completo).includes(termo);
      })
      .slice(0, filtros.limite);

    res.json({ anterior, atual, resumo, qualidade, por_escola, itens, fonte: 'base_rodada' });
  } catch (error) {
    next(error);
  } finally {
    conn.release();
  }
});

export default router;
