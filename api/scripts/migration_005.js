// scripts/migration_005.js
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function run() {
  const sql = fs.readFileSync(
    path.resolve(__dirname, '../src/sql/migration_005_desistente_abandono.sql'),
    'utf8'
  );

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
    const stmts = sql
      .split(/;\s*[\r\n]/)
      .map(s => s.trim())
      .filter(s => s && !s.startsWith('--'));

    for (const stmt of stmts) {
      const [r] = await conn.query(stmt);
      if (Array.isArray(r) && r[0] && r[0].status) {
        console.log(`  ${r[0].status}`);
      }
    }

    console.log('[migration 005] OK ✅');
  } finally {
    await conn.end();
  }
}

run().catch(err => {
  console.error('[migration 005] FALHOU:', err.message);
  process.exit(1);
});
