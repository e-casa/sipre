import mysql from 'mysql2/promise';
import 'dotenv/config';

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'sipre',
  password: process.env.DB_PASSWORD || 'sipre_dev',
  database: process.env.DB_NAME || 'sipre',
  waitForConnections: true,
  connectionLimit: 15,
  queueLimit: 0,
  charset: 'utf8mb4',
  dateStrings: true,
});

export default pool;
