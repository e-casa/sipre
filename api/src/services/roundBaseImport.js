import ExcelJS from 'exceljs';
import { parse as parseCsv } from 'csv-parse/sync';
import { parseDataBR, parsePcd } from '../utils/parse.js';

const SCHOOL_ALIASES = new Map([
  ['em professor dario de souza castelo', 'em professor dario de souza castello'],
  ['em professora lucia maria silveira rocha', 'em professora lucia maria da silveira rocha'],
  ['umei hermgenes reis', 'umei hermogenes reis'],
  ['em djalma coutinho de azevedo', 'em djalma coutinho de oliveira'],
  ['umei rosalda paim', 'umei rosalda de araujo paim'],
]);

export function apenasDigitos(valor) {
  return String(valor || '').replace(/\D/g, '');
}

export function normalizarTexto(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizarCabecalho(valor) {
  return normalizarTexto(valor).replace(/[^a-z0-9]+/g, ' ').trim();
}

function dataIso(valor) {
  if (!valor) return null;
  if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
    return valor.toISOString().slice(0, 10);
  }
  const texto = String(valor).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) return texto;
  return parseDataBR(texto);
}

function parseSimNao(valor) {
  const normalizado = normalizarTexto(valor);
  if (['sim', 's', '1', 'true'].includes(normalizado)) return 'sim';
  if (['nao', 'n', '0', 'false'].includes(normalizado)) return 'nao';
  return 'nao_informado';
}

const COLUMN_ALIASES = {
  codigo_escola: ['codigo da escola', 'codigo escola'],
  nome_escola: ['escola', 'unidade'],
  ano_escolaridade: ['ano de escolaridade', 'ano escolaridade'],
  turma_original: ['turma'],
  id_inep: ['id inep estudante', 'id inep do estudante'],
  nome_completo: ['nome do estudante', 'nome completo', 'nome completo do estudante'],
  cpf: ['cpf do estudante', 'cpf estudante', 'cpf'],
  data_nascimento: ['data de nascimento', 'data nasc'],
  cor_raca: ['cor raca'],
  sexo: ['sexo'],
  pcd_base: ['pcd'],
  tipo_deficiencia: ['tipo de deficiencia'],
  nome_responsavel: ['nome do responsavel', 'responsavel'],
  possui_laudo: ['possui laudo ou outro doc comprobatorio declarado no censo', 'possui laudo'],
};

function columnMap(headers) {
  const index = new Map(headers.map((header, position) => [normalizarCabecalho(header), position]));
  const mapped = {};
  for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
    const alias = aliases.find((candidate) => index.has(candidate));
    if (alias) mapped[field] = index.get(alias);
  }
  const required = ['nome_escola', 'ano_escolaridade', 'turma_original', 'id_inep', 'nome_completo', 'data_nascimento'];
  const missing = required.filter((field) => mapped[field] === undefined);
  if (missing.length) {
    throw new Error(`Colunas obrigatórias ausentes: ${missing.join(', ')}`);
  }
  return mapped;
}

function projectRow(values, mapped, line) {
  const get = (field) => mapped[field] === undefined ? '' : values[mapped[field]];
  const cpfDigits = apenasDigitos(get('cpf'));
  const inepDigits = apenasDigitos(get('id_inep'));
  const codeDigits = apenasDigitos(get('codigo_escola'));
  const record = {
    linha_origem: line,
    codigo_escola: codeDigits || null,
    nome_escola: String(get('nome_escola') || '').trim(),
    ano_escolaridade: String(get('ano_escolaridade') || '').trim(),
    turma_original: String(get('turma_original') || '').trim(),
    id_inep: inepDigits || null,
    nome_completo: String(get('nome_completo') || '').trim(),
    cpf: cpfDigits.length === 11 ? cpfDigits : null,
    data_nascimento: dataIso(get('data_nascimento')),
    cor_raca: String(get('cor_raca') || '').trim() || null,
    sexo: String(get('sexo') || '').trim() || null,
    pcd_base: parsePcd(get('pcd_base')),
    tipo_deficiencia: String(get('tipo_deficiencia') || '').trim() || null,
    nome_responsavel: String(get('nome_responsavel') || '').trim() || null,
    possui_laudo: parseSimNao(get('possui_laudo')),
  };
  record.dados_json = JSON.stringify(record);
  return record;
}

async function parseXlsx(buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error('Planilha sem abas');
  const headers = sheet.getRow(1).values.slice(1).map((value) => String(value || '').trim());
  const mapped = columnMap(headers);
  const records = [];
  for (let line = 2; line <= sheet.rowCount; line += 1) {
    const row = sheet.getRow(line);
    const values = headers.map((_, index) => row.getCell(index + 1).text.trim());
    if (!values.some(Boolean)) continue;
    records.push(projectRow(values, mapped, line));
  }
  return records;
}

function parseCsvBuffer(buffer) {
  let text = buffer.toString('utf8');
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const delimiter = text.split(/\r?\n/, 1)[0].includes(';') ? ';' : ',';
  const raw = parseCsv(text, { delimiter, columns: false, skip_empty_lines: true, trim: true, relax_quotes: true });
  if (!raw.length) throw new Error('Arquivo CSV vazio');
  const headers = raw[0].map((value) => String(value || '').trim());
  const mapped = columnMap(headers);
  return raw.slice(1).map((values, index) => projectRow(values, mapped, index + 2));
}

export async function parseRoundBase(buffer, filename = '') {
  if (/\.csv$/i.test(filename)) return parseCsvBuffer(buffer);
  return parseXlsx(buffer);
}

function uniqueIndex(rows, keyFn) {
  const grouped = new Map();
  rows.forEach((row) => {
    const key = keyFn(row);
    if (!key) return;
    const list = grouped.get(key) || [];
    list.push(row);
    grouped.set(key, list);
  });
  const result = new Map();
  grouped.forEach((items, key) => { if (items.length === 1) result.set(key, items[0]); });
  return result;
}

function recordKeyNameBirth(row) {
  const name = normalizarTexto(row.nome_completo);
  const birth = row.data_nascimento ? String(row.data_nascimento).slice(0, 10) : '';
  return name && birth ? `${name}|${birth}` : '';
}

export async function buildRoundBasePlan(conn, records) {
  const [rounds] = await conn.query(`SELECT * FROM sipre_rodadas WHERE status='ativa' ORDER BY id_rodada DESC LIMIT 1`);
  if (!rounds.length) throw new Error('Nenhuma rodada ativa encontrada');
  const round = rounds[0];
  const [schools] = await conn.query(`SELECT id_escola, codigo_escola, nome_escola FROM sipre_escolas`);
  const [students] = await conn.query(
    `SELECT id_estudante, id_inep, cpf, nome_completo, data_nascimento FROM sipre_estudantes_base`,
  );
  const [activeCensus] = await conn.query(`SELECT id_estudante FROM sipre_registros_censo WHERE id_estudante IS NOT NULL`);
  const [[existingRoundBase]] = await conn.query(
    `SELECT COUNT(*) total FROM sipre_rodada_estudantes WHERE id_rodada=?`,
    [round.id_rodada],
  );

  const schoolByCode = new Map(schools.map((school) => [apenasDigitos(school.codigo_escola), school]).filter(([key]) => key));
  const schoolByName = new Map(schools.map((school) => [normalizarTexto(school.nome_escola), school]));
  const inepIndex = uniqueIndex(students, (student) => apenasDigitos(student.id_inep));
  const cpfIndex = uniqueIndex(students, (student) => apenasDigitos(student.cpf).length === 11 ? apenasDigitos(student.cpf) : '');
  const nameBirthIndex = uniqueIndex(students, recordKeyNameBirth);

  const seenInep = new Set();
  const seenCpf = new Set();
  const usedStudents = new Set();
  const planned = [];
  const matchMethods = { inep: 0, cpf: 0, nome_data: 0, novo: 0 };
  const schoolMatches = { codigo: 0, nome: 0, alias: 0 };

  for (const source of records) {
    const item = { ...source, id_estudante: null, id_escola: null, status_importacao: 'importado', motivo_status: null };
    const requiredMissing = [];
    if (!item.nome_escola) requiredMissing.push('escola');
    if (!item.nome_completo) requiredMissing.push('nome');
    if (!item.data_nascimento) requiredMissing.push('data de nascimento');
    if (!item.id_inep) requiredMissing.push('ID INEP');
    if (!item.turma_original) requiredMissing.push('turma');
    if (requiredMissing.length) {
      item.status_importacao = 'erro';
      item.motivo_status = `Campos ausentes: ${requiredMissing.join(', ')}`;
      planned.push(item);
      continue;
    }

    const duplicateInep = seenInep.has(item.id_inep);
    const duplicateCpf = item.cpf && seenCpf.has(item.cpf);
    if (duplicateInep || duplicateCpf) {
      item.status_importacao = 'duplicidade';
      item.motivo_status = duplicateInep ? 'ID INEP repetido no arquivo' : 'CPF repetido no arquivo';
      planned.push(item);
      continue;
    }
    seenInep.add(item.id_inep);
    if (item.cpf) seenCpf.add(item.cpf);

    let school = item.codigo_escola ? schoolByCode.get(item.codigo_escola) : null;
    if (school) schoolMatches.codigo += 1;
    if (!school) {
      const normalizedName = normalizarTexto(item.nome_escola);
      school = schoolByName.get(normalizedName);
      if (school) schoolMatches.nome += 1;
      if (!school && SCHOOL_ALIASES.has(normalizedName)) {
        school = schoolByName.get(SCHOOL_ALIASES.get(normalizedName));
        if (school) schoolMatches.alias += 1;
      }
    }
    if (!school) {
      item.status_importacao = 'erro';
      item.motivo_status = 'Escola não encontrada no SIPRE';
      planned.push(item);
      continue;
    }
    item.id_escola = school.id_escola;

    let student = inepIndex.get(item.id_inep);
    let matchMethod = 'inep';
    if (!student && item.cpf) {
      student = cpfIndex.get(item.cpf);
      matchMethod = 'cpf';
    }
    if (!student) {
      student = nameBirthIndex.get(recordKeyNameBirth(item));
      matchMethod = 'nome_data';
    }
    if (student && usedStudents.has(student.id_estudante)) student = null;
    if (student) {
      item.id_estudante = student.id_estudante;
      usedStudents.add(student.id_estudante);
      matchMethods[matchMethod] += 1;
    } else {
      matchMethods.novo += 1;
    }
    planned.push(item);
  }

  const importedStudentIds = new Set(planned.filter((item) => item.status_importacao === 'importado' && item.id_estudante).map((item) => item.id_estudante));
  const censusOutside = activeCensus.filter((row) => !importedStudentIds.has(row.id_estudante)).length;
  const summary = {
    rodada: round,
    total_linhas: records.length,
    importados: planned.filter((item) => item.status_importacao === 'importado').length,
    duplicidades: planned.filter((item) => item.status_importacao === 'duplicidade').length,
    erros: planned.filter((item) => item.status_importacao === 'erro').length,
    correspondencias: matchMethods,
    escolas: schoolMatches,
    registros_atuais_fora_do_arquivo: censusOutside,
    base_ja_importada: Number(existingRoundBase.total),
    ocorrencias: planned
      .filter((item) => item.status_importacao !== 'importado')
      .slice(0, 30)
      .map((item) => ({ linha: item.linha_origem, status: item.status_importacao, motivo: item.motivo_status })),
  };
  return { round, planned, summary };
}

async function bulkInsertStage(conn, items) {
  for (let start = 0; start < items.length; start += 500) {
    const values = items.slice(start, start + 500).map((item) => [
      item.linha_origem, item.id_estudante, item.id_escola, item.codigo_escola,
      item.nome_escola, item.id_inep, item.cpf, item.nome_completo,
      item.data_nascimento, item.ano_escolaridade, item.turma_original,
      item.cor_raca, item.sexo, item.pcd_base, item.tipo_deficiencia,
      item.nome_responsavel, item.possui_laudo, item.status_importacao,
      item.motivo_status, item.dados_json,
    ]);
    await conn.query(
      `INSERT INTO tmp_sipre_round_import
        (linha_origem, id_estudante, id_escola, codigo_escola, nome_escola,
         id_inep, cpf, nome_completo, data_nascimento, ano_escolaridade,
         turma_original, cor_raca, sexo, pcd_base, tipo_deficiencia,
         nome_responsavel, possui_laudo, status_importacao, motivo_status, dados_json)
       VALUES ?`,
      [values],
    );
  }
}

export async function applyRoundBasePlan(conn, plan, { filename, userId, replace = false }) {
  await conn.beginTransaction();
  try {
    const [lockedRounds] = await conn.query(
      `SELECT * FROM sipre_rodadas WHERE id_rodada=? AND status='ativa' FOR UPDATE`,
      [plan.round.id_rodada],
    );
    if (!lockedRounds.length) throw new Error('A rodada ativa mudou; analise o arquivo novamente');
    const [[existing]] = await conn.query(
      `SELECT COUNT(*) total FROM sipre_rodada_estudantes WHERE id_rodada=?`,
      [plan.round.id_rodada],
    );
    if (Number(existing.total) && !replace) {
      throw new Error('Esta rodada já possui uma base importada. Confirme a substituição para continuar.');
    }

    await conn.query(`DROP TEMPORARY TABLE IF EXISTS tmp_sipre_round_import`);
    await conn.query(
      `CREATE TEMPORARY TABLE tmp_sipre_round_import (
        linha_origem INT NOT NULL PRIMARY KEY,
        id_estudante INT NULL,
        id_escola INT NULL,
        codigo_escola VARCHAR(30) NULL,
        nome_escola VARCHAR(255) NOT NULL,
        id_inep VARCHAR(20) COLLATE utf8mb4_0900_ai_ci NULL,
        cpf VARCHAR(20) NULL,
        nome_completo VARCHAR(255) NOT NULL,
        data_nascimento DATE NULL,
        ano_escolaridade VARCHAR(50) NULL,
        turma_original VARCHAR(80) NULL,
        cor_raca VARCHAR(50) NULL,
        sexo VARCHAR(20) NULL,
        pcd_base VARCHAR(20) NULL,
        tipo_deficiencia VARCHAR(255) NULL,
        nome_responsavel VARCHAR(255) NULL,
        possui_laudo VARCHAR(20) NULL,
        status_importacao VARCHAR(20) NOT NULL,
        motivo_status VARCHAR(500) NULL,
        dados_json JSON NOT NULL,
        INDEX idx_tmp_student (id_estudante),
        INDEX idx_tmp_inep (id_inep)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );
    await bulkInsertStage(conn, plan.planned);

    await conn.query(`UPDATE sipre_estudantes_base SET ativo_base=0`);
    await conn.query(
      `UPDATE sipre_estudantes_base eb
       JOIN tmp_sipre_round_import t ON t.id_estudante=eb.id_estudante
          SET eb.id_inep=t.id_inep, eb.cpf=t.cpf, eb.nome_completo=t.nome_completo,
              eb.data_nascimento=t.data_nascimento, eb.nome_responsavel=t.nome_responsavel,
              eb.id_escola=t.id_escola, eb.ano_escolaridade=t.ano_escolaridade,
              eb.turma_original=t.turma_original, eb.pcd_base=t.pcd_base,
              eb.tipo_deficiencia_base=t.tipo_deficiencia,
              eb.possui_laudo_base=t.possui_laudo, eb.cor_raca=t.cor_raca,
              eb.sexo=t.sexo, eb.origem_base=?, eb.ativo_base=1,
              eb.id_rodada_base=?
        WHERE t.status_importacao='importado'`,
      [`Base ${filename}`, plan.round.id_rodada],
    );
    await conn.query(
      `INSERT INTO sipre_estudantes_base
        (id_inep, cpf, nome_completo, data_nascimento, nome_responsavel,
         id_escola, ano_escolaridade, turma_original, pcd_base,
         tipo_deficiencia_base, possui_laudo_base, origem_base, ativo_base,
         id_rodada_base, cor_raca, sexo)
       SELECT t.id_inep, t.cpf, t.nome_completo, t.data_nascimento,
              t.nome_responsavel, t.id_escola, t.ano_escolaridade,
              t.turma_original, t.pcd_base, t.tipo_deficiencia,
              t.possui_laudo, ?, 1, ?, t.cor_raca, t.sexo
         FROM tmp_sipre_round_import t
        WHERE t.status_importacao='importado' AND t.id_estudante IS NULL`,
      [`Base ${filename}`, plan.round.id_rodada],
    );
    await conn.query(
      `UPDATE tmp_sipre_round_import t
       JOIN sipre_estudantes_base eb ON eb.id_inep=t.id_inep
          SET t.id_estudante=eb.id_estudante
        WHERE t.status_importacao='importado' AND t.id_estudante IS NULL`,
    );

    // Qualquer registro já lançado manualmente na rodada nunca é ocultado pela
    // troca da base; ele permanece ativo e entra na fotografia como ocorrência manual.
    await conn.query(
      `UPDATE sipre_estudantes_base eb
       JOIN sipre_registros_censo rc ON rc.id_estudante=eb.id_estudante
          SET eb.ativo_base=1, eb.id_rodada_base=?`,
      [plan.round.id_rodada],
    );

    await conn.query(`DELETE FROM sipre_rodada_estudantes WHERE id_rodada=?`, [plan.round.id_rodada]);
    await conn.query(
      `INSERT INTO sipre_rodada_estudantes
        (id_rodada, linha_origem, id_estudante, id_escola, codigo_escola,
         nome_escola, id_inep, cpf, nome_completo, data_nascimento,
         ano_escolaridade, turma_original, cor_raca, sexo, pcd_base,
         tipo_deficiencia, nome_responsavel, possui_laudo,
         status_importacao, motivo_status, dados_json)
       SELECT ?, linha_origem, id_estudante, id_escola, codigo_escola,
              nome_escola, id_inep, cpf, nome_completo, data_nascimento,
              ano_escolaridade, turma_original, cor_raca, sexo, pcd_base,
              tipo_deficiencia, nome_responsavel, possui_laudo,
              status_importacao, motivo_status, dados_json
         FROM tmp_sipre_round_import`,
      [plan.round.id_rodada],
    );
    await conn.query(
      `INSERT IGNORE INTO sipre_rodada_estudantes
        (id_rodada, linha_origem, id_estudante, id_escola, nome_escola,
         id_inep, cpf, nome_completo, data_nascimento, ano_escolaridade,
         turma_original, cor_raca, sexo, pcd_base, tipo_deficiencia,
         nome_responsavel, possui_laudo, status_importacao, motivo_status, dados_json)
       SELECT ?, -eb.id_estudante, eb.id_estudante, eb.id_escola, e.nome_escola,
              eb.id_inep, eb.cpf, eb.nome_completo, eb.data_nascimento,
              eb.ano_escolaridade, eb.turma_original, eb.cor_raca, eb.sexo,
              eb.pcd_base, eb.tipo_deficiencia_base, eb.nome_responsavel,
              eb.possui_laudo_base, 'importado',
              'Preservado porque já possuía registro manual na rodada',
              JSON_OBJECT('origem', 'registro_manual')
         FROM sipre_estudantes_base eb
         JOIN sipre_escolas e ON e.id_escola=eb.id_escola
         JOIN sipre_registros_censo rc ON rc.id_estudante=eb.id_estudante
        WHERE NOT EXISTS (
          SELECT 1 FROM tmp_sipre_round_import t WHERE t.id_estudante=eb.id_estudante
        )`,
      [plan.round.id_rodada],
    );

    await conn.query(
      `UPDATE sipre_escolas e
       JOIN (
         SELECT id_escola, MAX(codigo_escola) codigo_escola
           FROM tmp_sipre_round_import
          WHERE status_importacao='importado' AND codigo_escola IS NOT NULL
          GROUP BY id_escola
       ) t ON t.id_escola=e.id_escola
          SET e.codigo_escola=COALESCE(NULLIF(e.codigo_escola, ''), t.codigo_escola)`,
    );

    const [[counts]] = await conn.query(
      `SELECT
         SUM(status_importacao='importado') total_base,
         SUM(status_importacao='duplicidade') duplicidades,
         SUM(status_importacao='erro') erros
       FROM sipre_rodada_estudantes WHERE id_rodada=?`,
      [plan.round.id_rodada],
    );
    await conn.query(
      `UPDATE sipre_rodadas
          SET total_base=?, arquivo_base=?, base_importada_em=NOW()
        WHERE id_rodada=?`,
      [Number(counts.total_base || 0), filename, plan.round.id_rodada],
    );
    await conn.commit();
    return {
      id_rodada: plan.round.id_rodada,
      total_base: Number(counts.total_base || 0),
      duplicidades: Number(counts.duplicidades || 0),
      erros: Number(counts.erros || 0),
      arquivo: filename,
      usuario: userId,
    };
  } catch (error) {
    await conn.rollback();
    throw error;
  }
}
