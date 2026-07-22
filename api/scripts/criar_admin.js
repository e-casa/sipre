import bcrypt from 'bcryptjs';
import 'dotenv/config';
import mysql from 'mysql2/promise';

async function run() {
  const nome = process.env.ADMIN_NOME || 'Administrador';
  const email = process.env.ADMIN_EMAIL || '[email protected]';
  const senha = process.env.ADMIN_SENHA || 'mude_em_producao';

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'sipre',
    password: process.env.DB_PASSWORD || 'sipre_dev',
    database: process.env.DB_NAME || 'sipre',
    charset: 'utf8mb4',
  });

  try {
    const senha_hash = await bcrypt.hash(senha, 10);
    await conn.query(
      `INSERT INTO sipre_usuarios (nome, email, senha_hash, perfil)
       VALUES (?, ?, ?, 'admin')
       ON DUPLICATE KEY UPDATE
         nome = VALUES(nome),
         senha_hash = VALUES(senha_hash),
         perfil = 'admin',
         ativo = TRUE`,
      [nome, email, senha_hash]
    );
    console.log(`[admin] usuário garantido: ${email}`);
    console.log(`[admin] senha: ${senha}`);
  } finally {
    await conn.end();
  }
}

run().catch(err => {
  console.error('[admin] falhou:', err);
  process.exit(1);
});
