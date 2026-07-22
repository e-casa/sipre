import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function run() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'sipre',
    password: process.env.DB_PASSWORD || 'sipre_dev',
    database: process.env.DB_NAME || 'sipre',
    multipleStatements: true,
    charset: 'utf8mb4',
  });

  try {
    const sqlPath = path.join(__dirname, '..', 'src', 'sql', 'migration_003_turmas_alertas.sql');
    console.log('[migration 003] aplicando turmas + alertas...');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    await conn.query(sql);

    // Estatísticas pra confirmar
    const [[s1]] = await conn.query('SELECT COUNT(*) AS c FROM sipre_estudantes_base WHERE media_freq_calculada IS NOT NULL');
    const [[s2]] = await conn.query('SELECT COUNT(*) AS c FROM sipre_estudantes_base WHERE media_freq_calculada < 75');
    const [[s3]] = await conn.query('SELECT COUNT(*) AS c FROM sipre_estudantes_base WHERE media_freq_calculada < 10');
    console.log(`[migration 003] OK ✅`);
    console.log(`  - ${s1.c} estudantes com média calculada`);
    console.log(`  - ${s2.c} com baixa frequência (< 75%)`);
    console.log(`  - ${s3.c} com altíssima ausência (< 10%)`);
  } finally {
    await conn.end();
  }
}

run().catch(err => {
  console.error('[migration 003] falhou:', err.message);
  process.exit(1);
});
