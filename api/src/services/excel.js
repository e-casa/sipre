import ExcelJS from 'exceljs';
import pool from '../db.js';

/**
 * Gera o Excel consolidado COMPLETO do censo SIPRE.
 * Retorna um Buffer.
 *
 * Mudanças em relação à versão anterior:
 * - Inclui data_nascimento, nome_responsavel, telefone_responsavel
 * - Inclui cor_raca, sexo
 * - Inclui presenca_fev, presenca_mar, frequencia_1tri
 * - Inclui sala_recursos (campo novo)
 * - Inclui faltas_consecutivas como Sim/Não (estava bugado)
 * - Inclui campos de fechamento da escola (diretor, CEC, etc)
 * - Inclui pcd_base e pcd_censo separadamente
 * - Datas formatadas (não como texto bruto)
 * - NULL aparece em branco
 * - Para alunos novos, usa novo_data_nascimento e novo_nome_responsavel
 */
export async function gerarExcelConsolidado({ id_escola = null } = {}) {
  // UNION: estudantes da base (com ou sem registro) + alunos novos (sem id_estudante)
  const [rows] = await pool.query(
    `
    SELECT
      e.codigo_escola,
      e.nome_escola,
      eb.id_estudante,
      eb.ano_escolaridade,
      eb.turma_original,
      rc.turma_informada_censo,
      eb.nome_completo AS nome_estudante,
      eb.cpf,
      eb.data_nascimento,
      eb.nome_responsavel,
      eb.telefone_responsavel,
      eb.cor_raca,
      eb.sexo,
      eb.situacao_base,
      eb.presenca_fev,
      eb.presenca_mar,
      eb.frequencia_1tri,
      eb.media_freq_calculada,
      rc.situacao_censo,
      eb.pcd_base,
      rc.pcd_censo,
      COALESCE(rc.pcd_censo, eb.pcd_base) AS pcd_final,
      rc.possui_laudo,
      rc.tipo_deficiencia,
      rc.possui_pei,
      rc.professor_apoio,
      rc.sala_recursos,
      rc.qtd_faltas_periodo,
      rc.faltas_consecutivas,
      rc.motivo_falta,
      rc.baixa_frequencia_justificativa,
      rc.baixa_frequencia_verificada,
      (SELECT GROUP_CONCAT(r.nome_recurso SEPARATOR '; ')
         FROM sipre_estudante_recurso er
         JOIN sipre_recursos_avaliacao r ON r.id_recurso = er.id_recurso
        WHERE er.id_registro = rc.id_registro) AS recursos,
      0 AS estudante_novo,
      COALESCE(rc.confirmado_presencialmente, 0) AS confirmado_presencialmente,
      COALESCE(rc.caso_conferencia, 0) AS caso_conferencia,
      u.nome AS responsavel_registro,
      rc.registrado_em,
      rc.observacoes,
      fe.status AS status_escola,
      fe.nome_diretor,
      fe.matricula_diretor,
      fe.nome_responsavel_sipre,
      fe.matricula_responsavel_sipre,
      fe.nome_representante_cec,
      fe.diretor_presente_censo,
      fe.finalizado_em
    FROM sipre_estudantes_base eb
    JOIN sipre_escolas e ON e.id_escola = eb.id_escola
    LEFT JOIN sipre_registros_censo rc ON rc.id_estudante = eb.id_estudante
    LEFT JOIN sipre_usuarios u ON u.id_usuario = rc.id_usuario_registro
    LEFT JOIN sipre_fechamento_escola fe ON fe.id_escola = eb.id_escola
    WHERE eb.ativo_base=1 AND ${id_escola ? 'eb.id_escola = ?' : '1=1'}

    UNION ALL

    SELECT
      e.codigo_escola,
      e.nome_escola,
      NULL AS id_estudante,
      rc.ano_escolaridade,
      rc.turma_original,
      rc.turma_informada_censo,
      rc.novo_nome_completo AS nome_estudante,
      rc.novo_cpf AS cpf,
      rc.novo_data_nascimento AS data_nascimento,
      rc.novo_nome_responsavel AS nome_responsavel,
      NULL AS telefone_responsavel,
      NULL AS cor_raca,
      NULL AS sexo,
      NULL AS situacao_base,
      NULL AS presenca_fev,
      NULL AS presenca_mar,
      NULL AS frequencia_1tri,
      NULL AS media_freq_calculada,
      rc.situacao_censo,
      NULL AS pcd_base,
      rc.pcd_censo,
      rc.pcd_censo AS pcd_final,
      rc.possui_laudo,
      rc.tipo_deficiencia,
      rc.possui_pei,
      rc.professor_apoio,
      rc.sala_recursos,
      rc.qtd_faltas_periodo,
      rc.faltas_consecutivas,
      rc.motivo_falta,
      rc.baixa_frequencia_justificativa,
      rc.baixa_frequencia_verificada,
      (SELECT GROUP_CONCAT(r.nome_recurso SEPARATOR '; ')
         FROM sipre_estudante_recurso er
         JOIN sipre_recursos_avaliacao r ON r.id_recurso = er.id_recurso
        WHERE er.id_registro = rc.id_registro) AS recursos,
      1 AS estudante_novo,
      rc.confirmado_presencialmente,
      rc.caso_conferencia,
      u.nome AS responsavel_registro,
      rc.registrado_em,
      rc.observacoes,
      fe.status AS status_escola,
      fe.nome_diretor,
      fe.matricula_diretor,
      fe.nome_responsavel_sipre,
      fe.matricula_responsavel_sipre,
      fe.nome_representante_cec,
      fe.diretor_presente_censo,
      fe.finalizado_em
    FROM sipre_registros_censo rc
    JOIN sipre_escolas e ON e.id_escola = rc.id_escola
    LEFT JOIN sipre_usuarios u ON u.id_usuario = rc.id_usuario_registro
    LEFT JOIN sipre_fechamento_escola fe ON fe.id_escola = rc.id_escola
    WHERE rc.id_estudante IS NULL ${id_escola ? 'AND rc.id_escola = ?' : ''}

    ORDER BY 2, 5, 7
    `,
    id_escola ? [id_escola, id_escola] : []
  );

  const wb = new ExcelJS.Workbook();
  wb.creator = 'SIPRE — Censo Presencial';
  wb.created = new Date();

  const ws = wb.addWorksheet('Censo SIPRE');

  // ===== COLUNAS =====
  ws.columns = [
    // 🏫 ESCOLA
    { header: 'Código da Escola', key: 'codigo_escola', width: 14 },
    { header: 'Escola', key: 'nome_escola', width: 35 },

    // 🆔 IDENTIFICAÇÃO
    { header: 'ID Estudante', key: 'id_estudante', width: 10 },
    { header: 'Nome do Estudante', key: 'nome_estudante', width: 35 },
    { header: 'CPF', key: 'cpf', width: 16 },
    { header: 'Data de Nascimento', key: 'data_nascimento', width: 14 },
    { header: 'Nome do Responsável', key: 'nome_responsavel', width: 30 },
    { header: 'Telefone do Responsável', key: 'telefone_responsavel', width: 18 },

    // 📊 DEMOGRAFIA
    { header: 'Cor / Raça', key: 'cor_raca', width: 14 },
    { header: 'Sexo', key: 'sexo', width: 12 },

    // 🏫 ESCOLA / TURMA
    { header: 'Ano de Escolaridade', key: 'ano_escolaridade', width: 14 },
    { header: 'Turma Original', key: 'turma_original', width: 14 },
    { header: 'Turma Informada no Censo', key: 'turma_informada_censo', width: 18 },

    // 📅 FREQUÊNCIA PRÉVIA (do CSV original)
    { header: 'Presença Fev', key: 'presenca_fev', width: 14 },
    { header: 'Presença Mar', key: 'presenca_mar', width: 14 },
    { header: 'Frequência 1º Tri', key: 'frequencia_1tri', width: 18 },
    { header: 'Média Freq. Calculada', key: 'media_freq_calculada', width: 16 },

    // ✅ SITUAÇÃO NO CENSO
    { header: 'Situação (Base)', key: 'situacao_base', width: 16 },
    { header: 'Situação (Censo)', key: 'situacao_censo_label', width: 18 },
    { header: 'Estudante Novo', key: 'estudante_novo_label', width: 14 },
    { header: 'Confirmado Presencialmente', key: 'confirmado_presencialmente_label', width: 22 },
    { header: 'Caso para Conferência', key: 'caso_conferencia_label', width: 20 },

    // ♿ EDUCAÇÃO ESPECIAL (PcD)
    { header: 'PcD (Base)', key: 'pcd_base', width: 12 },
    { header: 'PcD (Censo)', key: 'pcd_censo', width: 12 },
    { header: 'PcD Final', key: 'pcd_final', width: 12 },
    { header: 'Possui Laudo', key: 'possui_laudo', width: 14 },
    { header: 'Tipo de Deficiência', key: 'tipo_deficiencia_label', width: 28 },
    { header: 'Possui PEI', key: 'possui_pei', width: 12 },
    { header: 'Professor de Apoio', key: 'professor_apoio', width: 25 },
    { header: 'Sala de Recursos', key: 'sala_recursos', width: 16 },
    { header: 'Recursos Necessários', key: 'recursos', width: 30 },

    // 🚨 FALTAS
    { header: 'Qtd Faltas no Período', key: 'qtd_faltas_periodo', width: 14 },
    { header: 'Faltas Consecutivas', key: 'faltas_consec_label', width: 18 },
    { header: 'Motivo das Faltas', key: 'motivo_falta', width: 35 },

    // 📝 BAIXA FREQUÊNCIA
    { header: 'Justif. Baixa Frequência', key: 'baixa_frequencia_justificativa', width: 35 },
    { header: 'Baixa Freq. Verificada', key: 'baixa_freq_verif_label', width: 18 },

    // 💭 OBSERVAÇÕES
    { header: 'Observações', key: 'observacoes', width: 40 },

    // 📋 METADADOS DE REGISTRO
    { header: 'Responsável pelo Registro', key: 'responsavel_registro', width: 22 },
    { header: 'Data/Hora do Registro', key: 'registrado_em', width: 20 },

    // 🏁 FINALIZAÇÃO DA ESCOLA
    { header: 'Status da Escola', key: 'status_escola', width: 14 },
    { header: 'Nome do Diretor', key: 'nome_diretor', width: 25 },
    { header: 'Matrícula do Diretor', key: 'matricula_diretor', width: 16 },
    { header: 'Diretor Presente no Dia', key: 'diretor_presente_label', width: 18 },
    { header: 'Responsável SIPRE', key: 'nome_responsavel_sipre', width: 25 },
    { header: 'Matrícula Resp. SIPRE', key: 'matricula_responsavel_sipre', width: 16 },
    { header: 'Representante do CEC', key: 'nome_representante_cec', width: 25 },
    { header: 'Data/Hora de Finalização', key: 'finalizado_em', width: 20 },
  ];

  // ===== ESTILO CABEÇALHO =====
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  ws.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E40AF' },
  };
  ws.getRow(1).alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  ws.getRow(1).height = 32;

  // ===== MAPAS DE TRADUÇÃO =====
  const TIPO_DEF_LABEL = {
    0: 'Não informado',
    1: 'Baixa visão',
    2: 'Visão monocular',
    3: 'Cegueira',
    4: 'Deficiência auditiva',
    5: 'Surdez',
    6: 'Surdocegueira',
    7: 'Deficiência física',
    8: 'Deficiência intelectual',
    9: 'TEA',
    10: 'Altas habilidades',
    11: 'Não possui',
  };

  const SIT_LABEL = {
    presente: 'Presente',
    ausente: 'Ausente',
    falta_muito: 'Falta muito',
    nunca_frequentou: 'Nunca frequentou',
    desistente: 'Desistente',
    abandono: 'Abandono',
    remanejado_turma: 'Remanejado (turma)',
    transferido_escola: 'Transferido (escola)',
  };

  const SALA_REC_LABEL = {
    sim: 'Sim',
    nao: 'Não',
    nao_informado: 'Não informado',
  };

  const PCD_LABEL = {
    sim: 'Sim',
    nao: 'Não',
    nao_informado: 'Não informado',
  };

  // util: tinyint(1) -> 'Sim'/'Não'/'' (NULL = vazio)
  const boolLabel = (v) => {
    if (v === null || v === undefined) return '';
    return v ? 'Sim' : 'Não';
  };

  // util: limpa NULL pra string vazia
  const nz = (v) => (v === null || v === undefined ? '' : v);

  rows.forEach((r) => {
    ws.addRow({
      codigo_escola: nz(r.codigo_escola),
      nome_escola: nz(r.nome_escola),
      id_estudante: nz(r.id_estudante),
      nome_estudante: nz(r.nome_estudante),
      cpf: nz(r.cpf),
      data_nascimento: r.data_nascimento || '',
      nome_responsavel: nz(r.nome_responsavel),
      telefone_responsavel: nz(r.telefone_responsavel),
      cor_raca: nz(r.cor_raca),
      sexo: nz(r.sexo),
      ano_escolaridade: nz(r.ano_escolaridade),
      turma_original: nz(r.turma_original),
      turma_informada_censo: nz(r.turma_informada_censo),
      presenca_fev: nz(r.presenca_fev),
      presenca_mar: nz(r.presenca_mar),
      frequencia_1tri: nz(r.frequencia_1tri),
      media_freq_calculada: r.media_freq_calculada != null ? Number(r.media_freq_calculada) : '',
      situacao_base: nz(r.situacao_base),
      situacao_censo_label: r.situacao_censo ? (SIT_LABEL[r.situacao_censo] || r.situacao_censo) : '',
      estudante_novo_label: r.estudante_novo ? 'Sim' : 'Não',
      confirmado_presencialmente_label: boolLabel(r.confirmado_presencialmente),
      caso_conferencia_label: boolLabel(r.caso_conferencia),
      pcd_base: PCD_LABEL[r.pcd_base] || nz(r.pcd_base),
      pcd_censo: r.pcd_censo ? (PCD_LABEL[r.pcd_censo] || r.pcd_censo) : '',
      pcd_final: r.pcd_final ? (PCD_LABEL[r.pcd_final] || r.pcd_final) : '',
      possui_laudo: r.possui_laudo ? (PCD_LABEL[r.possui_laudo] || r.possui_laudo) : '',
      tipo_deficiencia_label: r.tipo_deficiencia != null ? (TIPO_DEF_LABEL[r.tipo_deficiencia] || '') : '',
      possui_pei: r.possui_pei ? (PCD_LABEL[r.possui_pei] || r.possui_pei) : '',
      professor_apoio: nz(r.professor_apoio),
      sala_recursos: r.sala_recursos ? (SALA_REC_LABEL[r.sala_recursos] || r.sala_recursos) : '',
      recursos: nz(r.recursos),
      qtd_faltas_periodo: r.qtd_faltas_periodo != null ? r.qtd_faltas_periodo : '',
      faltas_consec_label: boolLabel(r.faltas_consecutivas),
      motivo_falta: nz(r.motivo_falta),
      baixa_frequencia_justificativa: nz(r.baixa_frequencia_justificativa),
      baixa_freq_verif_label: boolLabel(r.baixa_frequencia_verificada),
      observacoes: nz(r.observacoes),
      responsavel_registro: nz(r.responsavel_registro),
      registrado_em: r.registrado_em || '',
      status_escola: nz(r.status_escola),
      nome_diretor: nz(r.nome_diretor),
      matricula_diretor: nz(r.matricula_diretor),
      diretor_presente_label: r.status_escola === 'finalizado' ? boolLabel(r.diretor_presente_censo) : '',
      nome_responsavel_sipre: nz(r.nome_responsavel_sipre),
      matricula_responsavel_sipre: nz(r.matricula_responsavel_sipre),
      nome_representante_cec: nz(r.nome_representante_cec),
      finalizado_em: r.finalizado_em || '',
    });
  });

  // ===== FORMATAÇÃO DE DATAS =====
  // Excel só formata se o valor for um Date real
  const colDataNasc = ws.getColumn('data_nascimento');
  colDataNasc.numFmt = 'dd/mm/yyyy';

  const colRegistrado = ws.getColumn('registrado_em');
  colRegistrado.numFmt = 'dd/mm/yyyy hh:mm';

  const colFinalizado = ws.getColumn('finalizado_em');
  colFinalizado.numFmt = 'dd/mm/yyyy hh:mm';

  const colMedia = ws.getColumn('media_freq_calculada');
  colMedia.numFmt = '0.00';

  // ===== FREEZE + FILTRO =====
  // Última coluna calculada dinamicamente
  const lastCol = String.fromCharCode(64 + ws.columnCount);
  ws.autoFilter = { from: 'A1', to: `${lastCol}1` };
  ws.views = [{ state: 'frozen', ySplit: 1, xSplit: 4 }]; // congela header + 4 primeiras colunas

  return wb.xlsx.writeBuffer();
}
