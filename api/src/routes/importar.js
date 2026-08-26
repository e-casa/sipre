import { Router } from 'express';
import multer from 'multer';
import pool from '../db.js';
import { autenticar, exigirPerfil } from '../middleware/auth.js';
import { logAuditoria } from '../services/audit.js';
import {
  applyRoundBasePlan,
  buildRoundBasePlan,
  parseRoundBase,
} from '../services/roundBaseImport.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB
});

router.use(autenticar, exigirPerfil('admin'));

/**
 * POST /api/importar/rodada/preview
 * Analisa XLSX/CSV da rodada ativa sem alterar o banco.
 */
router.post('/rodada/preview', upload.single('arquivo'), async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    if (!req.file) return res.status(400).json({ error: 'Arquivo "arquivo" obrigatório' });
    const records = await parseRoundBase(req.file.buffer, req.file.originalname);
    const plan = await buildRoundBasePlan(conn, records);
    res.json(plan.summary);
  } catch (error) {
    next(error);
  } finally {
    conn.release();
  }
});

/**
 * POST /api/importar/rodada/aplicar?confirmar=true&substituir=false
 * Aplica a base analisada à rodada ativa em uma transação única.
 */
router.post('/rodada/aplicar', upload.single('arquivo'), async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    if (!req.file) return res.status(400).json({ error: 'Arquivo "arquivo" obrigatório' });
    if (req.query.confirmar !== 'true') {
      return res.status(400).json({ error: 'Confirme a importação da base da rodada' });
    }
    const records = await parseRoundBase(req.file.buffer, req.file.originalname);
    const plan = await buildRoundBasePlan(conn, records);
    if (plan.summary.erros) {
      return res.status(422).json({
        error: 'A base possui linhas inválidas. Corrija antes de importar.',
        details: plan.summary,
      });
    }
    const result = await applyRoundBasePlan(conn, plan, {
      filename: req.file.originalname,
      userId: req.user.id,
      replace: req.query.substituir === 'true',
    });
    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_rodada_estudantes',
      id_registro_afetado: result.id_rodada,
      acao: 'criacao',
      valor_novo: { ...result, resumo: plan.summary },
    });
    res.json({ ok: true, ...result, resumo: plan.summary });
  } catch (error) {
    next(error);
  } finally {
    conn.release();
  }
});

// Compatibilidade explícita: impede clientes antigos de contornarem o
// versionamento e apagarem o histórico com o antigo modo "substituir".
router.post('/base', (_req, res) => {
  res.status(410).json({
    error: 'Importador antigo desativado. Use a importação vinculada à rodada ativa.',
  });
});

export default router;
