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

router.post('/login', async (req, res, next) => {
  try {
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
