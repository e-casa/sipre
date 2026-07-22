import jwt from 'jsonwebtoken';
import 'dotenv/config';
import pool from '../db.js';

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  // não derruba o boot; só avisa.
  console.warn('[auth] JWT_SECRET não definido — defina no .env');
}

export function autenticar(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Token ausente ou malformado' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload; // { id, email, perfil }
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Token inválido ou expirado' });
  }
}

export function exigirPerfil(...perfis) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Não autenticado' });
    if (!perfis.includes(req.user.perfil)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }
    next();
  };
}

/**
 * Garante que o usuário de acompanhamento só acesse escolas vinculadas.
 * Admin passa direto. Espera req.params.id_escola OU req.body.id_escola.
 */
export async function escopoEscola(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Não autenticado' });
  if (req.user.perfil === 'admin') return next();

  const idEscola =
    Number(req.params.id_escola) ||
    Number(req.body?.id_escola) ||
    Number(req.query?.id_escola);

  if (!idEscola) {
    return res.status(400).json({ error: 'id_escola obrigatório' });
  }

  try {
    const [rows] = await pool.query(
      'SELECT 1 FROM sipre_usuario_escola WHERE id_usuario = ? AND id_escola = ? LIMIT 1',
      [req.user.id, idEscola]
    );
    if (rows.length === 0) {
      return res.status(403).json({ error: 'Você não tem acesso a esta escola' });
    }
    next();
  } catch (err) {
    next(err);
  }
}
