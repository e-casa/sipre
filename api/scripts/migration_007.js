import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import 'dotenv/config';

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
    const sqlPath = path.resolve(__dirname, '../src/sql/migration_007_rodadas.sql');
    await conn.query(fs.readFileSync(sqlPath, 'utf8'));
    console.log('[migration:007] rodadas e histórico comparativo aplicados');
  } finally {
    await conn.end();
  }
}

run().catch((error) => {
  console.error('[migration:007] falhou:', error);
  process.exit(1);
});
