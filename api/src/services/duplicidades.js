function apenasDigitos(value) {
  return String(value || '').replace(/\D/g, '');
}

function normalizarNome(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export async function buscarDuplicidades(conn, dados) {
  const cpf = apenasDigitos(dados.cpf);
  const nome = normalizarNome(dados.nome);
  const dataNascimento = dados.data_nascimento || null;
  const matricula = String(dados.matricula || '').trim();
  const candidatos = [];

  if (!cpf && !nome && !dataNascimento && !matricula) return candidatos;

  const condicoesBase = [];
  const paramsBase = [];
  if (cpf) {
    condicoesBase.push(`REPLACE(REPLACE(REPLACE(REPLACE(eb.cpf, '.', ''), '-', ''), '/', ''), ' ', '') = ?`);
    paramsBase.push(cpf);
  }
  if (nome) {
    condicoesBase.push('LOWER(TRIM(eb.nome_completo)) = LOWER(TRIM(?))');
    paramsBase.push(dados.nome);
  }
  if (dataNascimento) {
    condicoesBase.push('eb.data_nascimento = ?');
    paramsBase.push(dataNascimento);
  }

  if (condicoesBase.length) {
    const [rows] = await conn.query(
      `SELECT 'base' AS origem, eb.id_estudante, NULL AS id_registro,
              eb.cpf, NULL AS matricula, eb.nome_completo, eb.data_nascimento,
              eb.id_escola, eb.turma_original, e.nome_escola
         FROM sipre_estudantes_base eb
         JOIN sipre_escolas e ON e.id_escola = eb.id_escola
        WHERE eb.ativo_base=1 AND (${condicoesBase.join(' OR ')}) LIMIT 30`,
      paramsBase,
    );
    candidatos.push(...rows);
  }

  const condicoesNovos = [];
  const paramsNovos = [];
  if (cpf) {
    condicoesNovos.push(`REPLACE(REPLACE(REPLACE(REPLACE(rc.novo_cpf, '.', ''), '-', ''), '/', ''), ' ', '') = ?`);
    paramsNovos.push(cpf);
  }
  if (nome) {
    condicoesNovos.push('LOWER(TRIM(rc.novo_nome_completo)) = LOWER(TRIM(?))');
    paramsNovos.push(dados.nome);
  }
  if (dataNascimento) {
    condicoesNovos.push('rc.novo_data_nascimento = ?');
    paramsNovos.push(dataNascimento);
  }
  if (matricula) {
    condicoesNovos.push('rc.novo_matricula = ?');
    paramsNovos.push(matricula);
  }

  if (condicoesNovos.length) {
    const [rows] = await conn.query(
      `SELECT 'novo' AS origem, NULL AS id_estudante, rc.id_registro,
              rc.novo_cpf AS cpf, rc.novo_matricula AS matricula,
              rc.novo_nome_completo AS nome_completo, rc.novo_data_nascimento AS data_nascimento,
              rc.id_escola, rc.turma_original, e.nome_escola
         FROM sipre_registros_censo rc
         JOIN sipre_escolas e ON e.id_escola = rc.id_escola
        WHERE rc.estudante_novo = 1 AND (${condicoesNovos.join(' OR ')}) LIMIT 30`,
      paramsNovos,
    );
    candidatos.push(...rows);
  }

  return candidatos
    .map((item) => {
      const motivos = [];
      let score = 0;
      if (cpf && apenasDigitos(item.cpf) === cpf) { score += 100; motivos.push('CPF idêntico'); }
      if (matricula && item.matricula === matricula) { score += 90; motivos.push('Matrícula idêntica'); }
      if (nome && normalizarNome(item.nome_completo) === nome) { score += 50; motivos.push('Nome idêntico'); }
      const dataItem = item.data_nascimento ? String(item.data_nascimento).slice(0, 10) : null;
      if (dataNascimento && dataItem === dataNascimento) { score += 35; motivos.push('Data de nascimento idêntica'); }
      return {
        origem: item.origem,
        id_estudante: item.id_estudante,
        id_registro: item.id_registro,
        nome_completo: item.nome_completo,
        data_nascimento: dataItem,
        id_escola: item.id_escola,
        nome_escola: item.nome_escola,
        turma_original: item.turma_original,
        score,
        motivos,
      };
    })
    .filter((item) => item.score >= 50)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
}

export { apenasDigitos, normalizarNome };
