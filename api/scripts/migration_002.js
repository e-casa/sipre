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
    const sqlPath = path.join(__dirname, '..', 'src', 'sql', 'migration_002_pcd.sql');
    console.log('[migration 002] aplicando...');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    const [results] = await conn.query(sql);
    console.log('[migration 002] OK ✅');
  } finally {
    await conn.end();
  }
}

run().catch(err => {
  console.error('[migration 002] falhou:', err.message);
  process.exit(1);
});
