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
    const schemaPath = path.join(__dirname, '..', 'src', 'sql', 'schema.sql');
    const seedPath = path.join(__dirname, '..', 'src', 'sql', 'seed_recursos.sql');
    const sqlDir = path.join(__dirname, '..', 'src', 'sql');

    console.log('[db:init] criando tabelas...');
    const schema = fs.readFileSync(schemaPath, 'utf8');
    await conn.query(schema);

    const migrations = fs.readdirSync(sqlDir)
      .filter((name) => /^migration_\d+.*\.sql$/.test(name))
      .sort();
    for (const migration of migrations) {
      console.log(`[db:init] aplicando ${migration}...`);
      await conn.query(fs.readFileSync(path.join(sqlDir, migration), 'utf8'));
    }

    console.log('[db:init] semeando recursos...');
    const seed = fs.readFileSync(seedPath, 'utf8');
    await conn.query(seed);

    console.log('[db:init] OK ✅');
  } finally {
    await conn.end();
  }
}

run().catch(err => {
  console.error('[db:init] falhou:', err);
  process.exit(1);
});
