import { Router } from 'express';
import multer from 'multer';
import { parse } from 'csv-parse/sync';
import pool from '../db.js';
import { autenticar, exigirPerfil } from '../middleware/auth.js';
import { logAuditoria } from '../services/audit.js';
import { extrairAnoEscolaridade, parseDataBR, parsePcd } from '../utils/parse.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB
});

router.use(autenticar, exigirPerfil('admin'));

/**
 * POST /api/importar/base
 * Body: multipart/form-data com campo "arquivo" (CSV ; UTF-8 com ou sem BOM)
 * Query: ?modo=acumular|substituir (default: acumular)
 *
 * Espera colunas:
 * UNIDADE; TURMA; NOME COMPLETO; DATA DE NASC; COR/RAÇA; SEXO; PCD?;
 * Situação 1º TRI; %PRESENÇA_FEV; %PRESENÇA_MAR; FREQUÊNCIA 1º TRI
 */
router.post('/base', upload.single('arquivo'), async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    if (!req.file) return res.status(400).json({ error: 'Arquivo "arquivo" obrigatório' });

    const modo = req.query.modo === 'substituir' ? 'substituir' : 'acumular';
    const origem = req.body.origem || `Importação ${new Date().toISOString().slice(0, 10)}`;

    // Remove BOM se presente
    let texto = req.file.buffer.toString('utf8');
    if (texto.charCodeAt(0) === 0xFEFF) texto = texto.slice(1);

    const registros = parse(texto, {
      delimiter: ';',
      columns: true,
      skip_empty_lines: true,
      trim: true,
      relax_quotes: true,
    });

    if (!registros.length) {
      return res.status(400).json({ error: 'CSV vazio ou sem cabeçalho válido' });
    }

    await conn.beginTransaction();

    if (modo === 'substituir') {
      // Cuidado: apaga registros do censo também por FK CASCADE
      await conn.query(`DELETE FROM sipre_estudantes_base`);
      // Mantém escolas (não apaga) — só sumiu o vínculo de alunos
    }

    // Cache de escolas: nome -> id
    const escolasMap = new Map();
    const [escExist] = await conn.query(`SELECT id_escola, nome_escola FROM sipre_escolas`);
    escExist.forEach(e => escolasMap.set(e.nome_escola.toUpperCase(), e.id_escola));

    let inseridos = 0;
    let escolas_novas = 0;
    let erros = [];

    for (let i = 0; i < registros.length; i++) {
      const r = registros[i];
      const unidade = (r['UNIDADE'] || '').trim();
      const turma = (r['TURMA'] || '').trim();
      const nome = (r['NOME COMPLETO'] || r['NOME_COMPLETO'] || '').trim();

      if (!unidade || !turma || !nome) {
        erros.push({ linha: i + 2, motivo: 'Campos obrigatórios vazios' });
        continue;
      }

      // Resolve/ cria escola
      let idEscola = escolasMap.get(unidade.toUpperCase());
      if (!idEscola) {
        const [r2] = await conn.query(
          `INSERT INTO sipre_escolas (nome_escola) VALUES (?)`, [unidade]
        );
        idEscola = r2.insertId;
        escolasMap.set(unidade.toUpperCase(), idEscola);
        escolas_novas++;
      }

      const ano = extrairAnoEscolaridade(turma);
      const dataNasc = parseDataBR(r['DATA DE NASC'] || r['DATA NASC']);
      const pcd = parsePcd(r['PCD?'] || r['PCD']);

      await conn.query(
        `INSERT INTO sipre_estudantes_base
          (nome_completo, data_nascimento, id_escola, ano_escolaridade,
           turma_original, situacao_base, pcd_base,
           cor_raca, sexo, presenca_fev, presenca_mar, frequencia_1tri,
           origem_base)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          nome,
          dataNasc,
          idEscola,
          ano,
          turma,
          r['Situação 1º TRI'] || r['SITUACAO 1 TRI'] || null,
          pcd,
          r['COR/RAÇA'] || r['COR_RACA'] || null,
          r['SEXO'] || null,
          r['%PRESENÇA_FEV'] || r['PRESENCA_FEV'] || null,
          r['%PRESENÇA_MAR'] || r['PRESENCA_MAR'] || null,
          r['FREQUÊNCIA 1º TRI'] || r['FREQUENCIA 1 TRI'] || null,
          origem,
        ]
      );
      inseridos++;
    }

    await conn.commit();

    await logAuditoria({
      id_usuario: req.user.id,
      tabela_afetada: 'sipre_estudantes_base',
      acao: 'criacao',
      valor_novo: { inseridos, escolas_novas, modo, origem },
    });

    res.json({ ok: true, inseridos, escolas_novas, erros: erros.slice(0, 20), total_erros: erros.length });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

export default router;
