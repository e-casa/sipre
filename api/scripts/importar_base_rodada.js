import fs from 'node:fs';
import path from 'node:path';
import pool from '../src/db.js';
import {
  applyRoundBasePlan,
  buildRoundBasePlan,
  parseRoundBase,
} from '../src/services/roundBaseImport.js';
import { logAuditoria } from '../src/services/audit.js';

const args = process.argv.slice(2);
const filePath = args.find((arg) => !arg.startsWith('--'));
const apply = args.includes('--aplicar');
const replace = args.includes('--substituir');

if (!filePath) {
  console.error('Uso: node scripts/importar_base_rodada.js arquivo.xlsx [--aplicar] [--substituir]');
  process.exit(1);
}

const conn = await pool.getConnection();
try {
  const buffer = fs.readFileSync(path.resolve(filePath));
  const records = await parseRoundBase(buffer, path.basename(filePath));
  const plan = await buildRoundBasePlan(conn, records);
  console.log(JSON.stringify(plan.summary, null, 2));
  if (!apply) {
    console.log('[importar:rodada] análise concluída; nenhum dado foi alterado');
    process.exitCode = plan.summary.erros ? 2 : 0;
  } else {
    if (plan.summary.erros) throw new Error('Importação bloqueada porque há linhas inválidas');
    const [[admin]] = await conn.query(
      `SELECT id_usuario FROM sipre_usuarios WHERE perfil='admin' AND ativo=1 ORDER BY id_usuario LIMIT 1`,
    );
    if (!admin) throw new Error('Nenhum administrador ativo encontrado para auditoria');
    const result = await applyRoundBasePlan(conn, plan, {
      filename: path.basename(filePath),
      userId: admin.id_usuario,
      replace,
    });
    await logAuditoria({
      id_usuario: admin.id_usuario,
      tabela_afetada: 'sipre_rodada_estudantes',
      id_registro_afetado: result.id_rodada,
      acao: 'criacao',
      valor_novo: { ...result, origem: 'script administrativo' },
    });
    console.log(JSON.stringify({ aplicado: true, ...result }, null, 2));
  }
} finally {
  conn.release();
  await pool.end();
}

