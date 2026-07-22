import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import pool from '../db.js';
import { autenticar, exigirPerfil } from '../middleware/auth.js';
import { logAuditoria } from '../services/audit.js';

const router = Router();

router.use(autenticar, exigirPerfil('admin'));

const criarUsuarioSchema = z.object({
  nome: z.string().min(2),
  email: z.string().email(),
  senha: z.string().min(6),
  perfil: z.enum(['admin', 'acompanhamento']),
  ativo: z.boolean().optional().default(true),
  escolas: z.array(z.number().int().positive()).optional().default([]),
});

const atualizarUsuarioSchema = z.object({
  nome: z.string().min(2).optional(),
  email: z.string().email().optional(),
  senha: z.string().min(6).optional(),
  perfil: z.enum(['admin', 'acompanhamento']).optional(),
  ativo: z.boolean().optional(),
  escolas: z.array(z.number().int().positive()).optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT u.id_usuario AS id, u.nome, u.email, u.perfil, u.ativo, u.criado_em,
              COUNT(ue.id_escola) AS total_escolas
         FROM sipre_usuarios u
         LEFT JOIN sipre_usuario_escola ue ON ue.id_usuario = u.id_usuario
        GROUP BY u.id_usuario
        ORDER BY u.nome`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT id_usuario AS id, nome, email, perfil, ativo, criado_em
         FROM sipre_usuarios WHERE id_usuario = ?`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Usuário não encontrado' });

    const [escolas] = await pool.query(
      `SELECT e.id_escola, e.nome_escola, e.codigo_escola
         FROM sipre_escolas e
         JOIN sipre_usuario_escola ue ON ue.id_escola = e.id_escola
        WHERE ue.id_usuario = ? ORDER BY e.nome_escola`,
      [req.params.id]
    );
    res.json({ ...rows[0], escolas });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const dados = criarUsuarioSchema.parse(req.body);
    const senha_hash = await bcrypt.hash(dados.senha, 10);

    await conn.beginTransaction();
    const [r] = await conn.query(
      `INSERT INTO sipre_usuarios (nome, email, senha_hash, perfil, ativo)
       VALUES (?, ?, ?, ?, ?)`,
      [dados.nome, dados.email, senha_hash, dados.perfil, dados.ativo]
    );
    const id = r.insertId;

    if (dados.escolas.length) {
      const values = dados.escolas.map(idE => [id, idE]);
      await conn.query(
        `INSERT INTO sipre_usuario_escola (id_usuario, id_escola) VALUES ?`,
        [values]
      );
    }
    await conn.commit();

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_usuarios',
      id_registro_afetado: id,
      acao: 'criacao',
      valor_novo: { nome: dados.nome, email: dados.email, perfil: dados.perfil },
    });

    res.status(201).json({ id });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

router.put('/:id', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const dados = atualizarUsuarioSchema.parse(req.body);
    const id = Number(req.params.id);

    const [antesRows] = await conn.query(
      `SELECT id_usuario, nome, email, perfil, ativo FROM sipre_usuarios WHERE id_usuario = ?`,
      [id]
    );
    if (!antesRows.length) return res.status(404).json({ error: 'Usuário não encontrado' });
    const antes = antesRows[0];

    await conn.beginTransaction();

    const sets = [];
    const params = [];
    if (dados.nome !== undefined) { sets.push('nome = ?'); params.push(dados.nome); }
    if (dados.email !== undefined) { sets.push('email = ?'); params.push(dados.email); }
    if (dados.perfil !== undefined) { sets.push('perfil = ?'); params.push(dados.perfil); }
    if (dados.ativo !== undefined) { sets.push('ativo = ?'); params.push(dados.ativo); }
    if (dados.senha !== undefined) {
      sets.push('senha_hash = ?');
      params.push(await bcrypt.hash(dados.senha, 10));
    }
    if (sets.length) {
      params.push(id);
      await conn.query(`UPDATE sipre_usuarios SET ${sets.join(', ')} WHERE id_usuario = ?`, params);
    }

    if (dados.escolas !== undefined) {
      await conn.query(`DELETE FROM sipre_usuario_escola WHERE id_usuario = ?`, [id]);
      if (dados.escolas.length) {
        const values = dados.escolas.map(idE => [id, idE]);
        await conn.query(
          `INSERT INTO sipre_usuario_escola (id_usuario, id_escola) VALUES ?`,
          [values]
        );
      }
    }
    await conn.commit();

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_usuarios',
      id_registro_afetado: id,
      acao: 'edicao',
      valor_anterior: antes,
      valor_novo: dados,
    });

    res.json({ ok: true });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (id === req.user.id) {
      return res.status(400).json({ error: 'Você não pode deletar a si mesmo' });
    }
    const [r] = await pool.query(`DELETE FROM sipre_usuarios WHERE id_usuario = ?`, [id]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Usuário não encontrado' });

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_usuarios',
      id_registro_afetado: id,
      acao: 'exclusao',
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
