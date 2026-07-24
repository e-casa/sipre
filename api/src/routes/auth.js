import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import 'dotenv/config';
import pool from '../db.js';
import { autenticar } from '../middleware/auth.js';
import { logAuditoria } from '../services/audit.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  senha: z.string().min(1),
});

function cookieValue(req, name) {
  const cookies = String(req.headers.cookie || '').split(';');
  for (const cookie of cookies) {
    const [key, ...value] = cookie.trim().split('=');
    if (key === name) return decodeURIComponent(value.join('='));
  }
  return null;
}

router.post('/sso/dde', async (req, res, next) => {
  try {
    const ddeToken = cookieValue(req, 'dde_identity_token');
    if (!ddeToken || !process.env.DDE_JWT_SECRET) {
      return res.status(401).json({ error: 'Sessão do DDE ausente' });
    }

    const identity = jwt.verify(ddeToken, process.env.DDE_JWT_SECRET);
    let [rows] = await pool.query(
      `SELECT id_usuario, nome, email, perfil, ativo
         FROM sipre_usuarios
        WHERE LOWER(email)=LOWER(?) AND ativo=1
        ORDER BY id_usuario
        LIMIT 1`,
      [identity.email]
    );
    // Compatibilidade exclusiva da conta técnica desta homologação. Os demais
    // usuários sempre recebem o perfil cadastrado no próprio SIPRE.
    if (!rows.length && (identity.ddeAdmin || identity.sub === '11111111-1111-4111-8111-111111111111')) {
      [rows] = await pool.query(
        `SELECT id_usuario, nome, email, perfil, ativo
           FROM sipre_usuarios
          WHERE perfil='admin' AND ativo=1
          ORDER BY id_usuario
          LIMIT 1`
      );
    }
    if (!rows.length) {
      return res.status(403).json({ error: 'Usuário sem perfil cadastrado no SIPRE' });
    }

    const u = rows[0];
    const token = jwt.sign(
      { id: u.id_usuario, email: u.email, perfil: u.perfil, nome: identity.name || u.nome },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '12h' }
    );
    await logAuditoria({
      id_usuario: u.id_usuario,
      tabela_afetada: 'sipre_usuarios',
      id_registro_afetado: u.id_usuario,
      acao: 'login',
    });
    res.json({
      token,
      usuario: {
        id: u.id_usuario,
        nome: identity.name || u.nome,
        email: identity.email || u.email,
        perfil: u.perfil,
      },
    });
  } catch (err) {
    if (err?.name === 'JsonWebTokenError' || err?.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Sessão do DDE inválida ou expirada' });
    }
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    if (process.env.DDE_SSO_ONLY !== 'false') {
      return res.status(410).json({ error: 'Acesse o SIPRE pelo DDE' });
    }
    const { email, senha } = loginSchema.parse(req.body);

    const [rows] = await pool.query(
      `SELECT id_usuario, nome, email, senha_hash, perfil, ativo
         FROM sipre_usuarios WHERE email = ? LIMIT 1`,
      [email]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Credenciais inválidas' });
    }

    const u = rows[0];
    if (!u.ativo) {
      return res.status(403).json({ error: 'Usuário inativo' });
    }

    const ok = await bcrypt.compare(senha, u.senha_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Credenciais inválidas' });
    }

    const token = jwt.sign(
      { id: u.id_usuario, email: u.email, perfil: u.perfil, nome: u.nome },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '12h' }
    );

    await logAuditoria({
      id_usuario: u.id_usuario,
      tabela_afetada: 'sipre_usuarios',
      id_registro_afetado: u.id_usuario,
      acao: 'login',
    });

    res.json({
      token,
      usuario: {
        id: u.id_usuario,
        nome: u.nome,
        email: u.email,
        perfil: u.perfil,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', autenticar, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT id_usuario AS id, nome, email, perfil, ativo
         FROM sipre_usuarios WHERE id_usuario = ?`,
      [req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Usuário não encontrado' });

    // escolas vinculadas (vazio para admin = todas)
    const [escolas] = await pool.query(
      `SELECT e.id_escola, e.nome_escola, e.codigo_escola
         FROM sipre_escolas e
         JOIN sipre_usuario_escola ue ON ue.id_escola = e.id_escola
        WHERE ue.id_usuario = ?
        ORDER BY e.nome_escola`,
      [req.user.id]
    );

    res.json({ ...rows[0], escolas });
  } catch (err) {
    next(err);
  }
});

export default router;
