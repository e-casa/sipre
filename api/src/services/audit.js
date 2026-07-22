import pool from '../db.js';

/**
 * Registra um log de auditoria.
 * Falhas no log NÃO devem derrubar a operação principal.
 */
export async function logAuditoria({
  id_usuario = null,
  tabela_afetada,
  id_registro_afetado = null,
  acao, // criacao | edicao | exclusao | reabertura | finalizacao | login
  valor_anterior = null,
  valor_novo = null,
}) {
  try {
    await pool.query(
      `INSERT INTO sipre_logs_auditoria
        (id_usuario, tabela_afetada, id_registro_afetado, acao, valor_anterior, valor_novo)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        id_usuario,
        tabela_afetada,
        id_registro_afetado != null ? String(id_registro_afetado) : null,
        acao,
        valor_anterior ? JSON.stringify(valor_anterior) : null,
        valor_novo ? JSON.stringify(valor_novo) : null,
      ]
    );
  } catch (err) {
    console.error('[audit] falha ao gravar log:', err.message);
  }
}
