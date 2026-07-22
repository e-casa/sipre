import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'csv-parse/sync';
import 'dotenv/config';
import mysql from 'mysql2/promise';

import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// helpers (duplicados do utils/parse.js para o script ser standalone)
function extrairAno(turma) {
  if (!turma) return null;
  const t = String(turma).trim();
  return t.replace(/\s*[A-ZÇ]\s*$/i, '').trim() || t;
}
function parseDataBR(s) {
  if (!s) return null;
  const m = String(s).trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}
function parsePcd(s) {
  if (!s) return 'nao_informado';
  const v = String(s).trim().toLowerCase();
  if (!v) return 'nao_informado';
  if (['sim', 's', '1', 'true'].includes(v)) return 'sim';
  if (['não', 'nao', 'n', '0', 'false'].includes(v)) return 'nao';
  return 'nao_informado';
}

async function run() {
  const arquivoArg = process.argv[2];
  if (!arquivoArg) {
    console.error('Uso: npm run db:import -- caminho/para/dados_estudantes.csv [--substituir]');
    process.exit(1);
  }
  const substituir = process.argv.includes('--substituir');

  const filePath = path.resolve(arquivoArg);
  if (!fs.existsSync(filePath)) {
    console.error(`Arquivo não encontrado: ${filePath}`);
    process.exit(1);
  }

  let texto = fs.readFileSync(filePath, 'utf8');
  if (texto.charCodeAt(0) === 0xFEFF) texto = texto.slice(1);

  const registros = parse(texto, {
    delimiter: ';',
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_quotes: true,
  });

  console.log(`[import] ${registros.length} linhas a processar`);

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'sipre',
    password: process.env.DB_PASSWORD || 'sipre_dev',
    database: process.env.DB_NAME || 'sipre',
    charset: 'utf8mb4',
  });

  try {
    await conn.beginTransaction();

    if (substituir) {
      console.log('[import] modo substituir → limpando estudantes_base...');
      await conn.query(`DELETE FROM sipre_estudantes_base`);
    }

    const escolasMap = new Map();
    const [escExist] = await conn.query(`SELECT id_escola, nome_escola FROM sipre_escolas`);
    escExist.forEach(e => escolasMap.set(e.nome_escola.toUpperCase(), e.id_escola));

    let inseridos = 0;
    let escolas_novas = 0;
    let erros = 0;
    const origem = `Importação CLI ${new Date().toISOString().slice(0, 10)}`;

    for (let i = 0; i < registros.length; i++) {
      const r = registros[i];
      const unidade = (r['UNIDADE'] || '').trim();
      const turma = (r['TURMA'] || '').trim();
      const nome = (r['NOME COMPLETO'] || '').trim();
      if (!unidade || !turma || !nome) { erros++; continue; }

      let idEscola = escolasMap.get(unidade.toUpperCase());
      if (!idEscola) {
        const [r2] = await conn.query(
          `INSERT INTO sipre_escolas (nome_escola) VALUES (?)`, [unidade]
        );
        idEscola = r2.insertId;
        escolasMap.set(unidade.toUpperCase(), idEscola);
        escolas_novas++;
      }

      await conn.query(
        `INSERT INTO sipre_estudantes_base
          (nome_completo, data_nascimento, id_escola, ano_escolaridade,
           turma_original, situacao_base, pcd_base,
           cor_raca, sexo, presenca_fev, presenca_mar, frequencia_1tri,
           origem_base)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          nome,
          parseDataBR(r['DATA DE NASC']),
          idEscola,
          extrairAno(turma),
          turma,
          r['Situação 1º TRI'] || null,
          parsePcd(r['PCD?']),
          r['COR/RAÇA'] || null,
          r['SEXO'] || null,
          r['%PRESENÇA_FEV'] || null,
          r['%PRESENÇA_MAR'] || null,
          r['FREQUÊNCIA 1º TRI'] || null,
          origem,
        ]
      );
      inseridos++;
      if (inseridos % 1000 === 0) console.log(`  ... ${inseridos}`);
    }

    await conn.commit();
    console.log(`[import] ✅ ${inseridos} inseridos, ${escolas_novas} escolas novas, ${erros} erros`);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    await conn.end();
  }
}

run().catch(err => {
  console.error('[import] falhou:', err);
  process.exit(1);
});
