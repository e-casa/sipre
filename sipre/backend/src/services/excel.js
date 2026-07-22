import ExcelJS from 'exceljs';
import pool from '../db.js';

/**
 * Gera o Excel consolidado com todas as colunas do item 9.1 do doc.
 * Retorna um Buffer.
 */
export async function gerarExcelConsolidado({ id_escola = null } = {}) {
  const where = ['1=1'];
  const params = [];
  if (id_escola) {
    where.push('(eb.id_escola = ? OR rc.id_escola = ?)');
    params.push(id_escola, id_escola);
  }

  // UNION: estudantes da base (com ou sem registro) + alunos novos (registros sem id_estudante)
  const [rows] = await pool.query(
    `
    SELECT
      e.codigo_escola,
      e.nome_escola,
      eb.ano_escolaridade,
      eb.turma_original,
      rc.turma_informada_censo,
      eb.nome_completo AS nome_estudante,
      eb.cpf,
      eb.situacao_base,
      rc.situacao_censo,
      COALESCE(rc.pcd_censo, eb.pcd_base) AS pcd,
      rc.possui_laudo,
      (SELECT GROUP_CONCAT(r.nome_recurso SEPARATOR '; ')
         FROM sipre_estudante_recurso er
         JOIN sipre_recursos_avaliacao r ON r.id_recurso = er.id_recurso
        WHERE er.id_registro = rc.id_registro) AS recursos,
      0 AS estudante_novo,
      COALESCE(rc.confirmado_presencialmente, 0) AS confirmado_presencialmente,
      COALESCE(rc.caso_conferencia, 0) AS caso_conferencia,
      u.nome AS responsavel_registro,
      rc.registrado_em,
      rc.observacoes
    FROM sipre_estudantes_base eb
    JOIN sipre_escolas e ON e.id_escola = eb.id_escola
    LEFT JOIN sipre_registros_censo rc ON rc.id_estudante = eb.id_estudante
    LEFT JOIN sipre_usuarios u ON u.id_usuario = rc.id_usuario_registro
    WHERE ${id_escola ? 'eb.id_escola = ?' : '1=1'}

    UNION ALL

    SELECT
      e.codigo_escola,
      e.nome_escola,
      rc.ano_escolaridade,
      rc.turma_original,
      rc.turma_informada_censo,
      rc.novo_nome_completo AS nome_estudante,
      rc.novo_cpf AS cpf,
      NULL AS situacao_base,
      rc.situacao_censo,
      rc.pcd_censo AS pcd,
      rc.possui_laudo,
      (SELECT GROUP_CONCAT(r.nome_recurso SEPARATOR '; ')
         FROM sipre_estudante_recurso er
         JOIN sipre_recursos_avaliacao r ON r.id_recurso = er.id_recurso
        WHERE er.id_registro = rc.id_registro) AS recursos,
      1 AS estudante_novo,
      rc.confirmado_presencialmente,
      rc.caso_conferencia,
      u.nome AS responsavel_registro,
      rc.registrado_em,
      rc.observacoes
    FROM sipre_registros_censo rc
    JOIN sipre_escolas e ON e.id_escola = rc.id_escola
    LEFT JOIN sipre_usuarios u ON u.id_usuario = rc.id_usuario_registro
    WHERE rc.id_estudante IS NULL ${id_escola ? 'AND rc.id_escola = ?' : ''}

    ORDER BY 2, 4, 6
    `,
    id_escola ? [id_escola, id_escola] : []
  );

  const wb = new ExcelJS.Workbook();
  wb.creator = 'SIPRE';
  wb.created = new Date();

  const ws = wb.addWorksheet('Censo SIPRE');
  ws.columns = [
    { header: 'Código da Escola', key: 'codigo_escola', width: 14 },
    { header: 'Escola', key: 'nome_escola', width: 35 },
    { header: 'Ano', key: 'ano_escolaridade', width: 12 },
    { header: 'Turma Original', key: 'turma_original', width: 14 },
    { header: 'Turma Informada no Censo', key: 'turma_informada_censo', width: 18 },
    { header: 'Nome do Estudante', key: 'nome_estudante', width: 35 },
    { header: 'CPF', key: 'cpf', width: 16 },
    { header: 'Situação (Base)', key: 'situacao_base', width: 16 },
    { header: 'Situação (Censo)', key: 'situacao_censo', width: 18 },
    { header: 'PcD', key: 'pcd', width: 12 },
    { header: 'Possui Laudo', key: 'possui_laudo', width: 14 },
    { header: 'Recursos Necessários', key: 'recursos', width: 30 },
    { header: 'Estudante Novo', key: 'estudante_novo', width: 14 },
    { header: 'Confirmado Presencialmente', key: 'confirmado_presencialmente', width: 22 },
    { header: 'Caso para Conferência', key: 'caso_conferencia', width: 20 },
    { header: 'Responsável pelo Registro', key: 'responsavel_registro', width: 22 },
    { header: 'Data/Hora do Registro', key: 'registrado_em', width: 20 },
    { header: 'Observações', key: 'observacoes', width: 40 },
  ];

  // Estilo do cabeçalho
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E40AF' },
  };
  ws.getRow(1).alignment = { vertical: 'middle', horizontal: 'center' };

  rows.forEach(r => {
    ws.addRow({
      ...r,
      estudante_novo: r.estudante_novo ? 'Sim' : 'Não',
      confirmado_presencialmente: r.confirmado_presencialmente ? 'Sim' : 'Não',
      caso_conferencia: r.caso_conferencia ? 'Sim' : 'Não',
    });
  });

  ws.autoFilter = { from: 'A1', to: 'R1' };
  ws.views = [{ state: 'frozen', ySplit: 1 }];

  return wb.xlsx.writeBuffer();
}
