import PDFDocument from 'pdfkit';
import pool from '../db.js';

const SITUACAO_LABEL = {
  presente: 'Presente',
  ausente: 'Ausente',
  falta_muito: 'Falta muito',
  nunca_frequentou: 'Nunca frequentou',
  remanejado_turma: 'Remanejado de turma',
  transferido_escola: 'Transferido de escola',
};

/**
 * Gera um PDF de relatório por escola.
 * filtro: { tipo: 'todos' | 'presentes' | 'ausentes' | 'novos' | 'conferencia' }
 * Retorna um stream/buffer.
 */
export async function gerarPdfEscola({ id_escola, tipo = 'todos' }) {
  const [[escola]] = await pool.query(
    `SELECT * FROM sipre_escolas WHERE id_escola = ?`, [id_escola]
  );
  if (!escola) throw new Error('Escola não encontrada');

  // Monta filtro de situação
  let filtroSit = '';
  let params = [id_escola, id_escola];
  if (tipo === 'presentes') filtroSit = `AND rc.situacao_censo = 'presente'`;
  else if (tipo === 'ausentes') filtroSit = `AND rc.situacao_censo IN ('ausente','falta_muito','nunca_frequentou')`;
  else if (tipo === 'novos') filtroSit = `AND rc.estudante_novo = 1`;
  else if (tipo === 'conferencia') filtroSit = `AND rc.caso_conferencia = 1`;

  const [rows] = await pool.query(
    `
    SELECT
      COALESCE(eb.nome_completo, rc.novo_nome_completo) AS nome,
      COALESCE(eb.turma_original, rc.turma_original) AS turma,
      rc.turma_informada_censo,
      rc.situacao_censo,
      rc.estudante_novo,
      rc.confirmado_presencialmente,
      rc.caso_conferencia,
      rc.observacoes
    FROM sipre_registros_censo rc
    LEFT JOIN sipre_estudantes_base eb ON eb.id_estudante = rc.id_estudante
    WHERE rc.id_escola = ? ${filtroSit}

    UNION ALL

    -- Estudantes da base sem registro (apenas para tipo='todos' ou 'pendencias')
    SELECT
      eb.nome_completo,
      eb.turma_original AS turma,
      NULL AS turma_informada_censo,
      NULL AS situacao_censo,
      0 AS estudante_novo,
      0 AS confirmado_presencialmente,
      0 AS caso_conferencia,
      NULL AS observacoes
    FROM sipre_estudantes_base eb
    LEFT JOIN sipre_registros_censo rc ON rc.id_estudante = eb.id_estudante
    WHERE eb.id_escola = ? AND rc.id_registro IS NULL
      AND ${tipo === 'todos' || tipo === 'pendencias' ? '1=1' : '1=0'}

    ORDER BY 2, 1
    `,
    params
  );

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Cabeçalho
    doc.fontSize(16).font('Helvetica-Bold').text('SIPRE — Relatório do Censo', { align: 'center' });
    doc.moveDown(0.3);
    doc.fontSize(11).font('Helvetica').text(`Escola: ${escola.nome_escola}`, { align: 'center' });
    if (escola.codigo_escola) {
      doc.text(`Código: ${escola.codigo_escola}`, { align: 'center' });
    }
    const tipoLabel = {
      todos: 'Lista completa',
      presentes: 'Estudantes presentes',
      ausentes: 'Estudantes ausentes/com faltas',
      novos: 'Estudantes novos',
      conferencia: 'Casos para conferência',
      pendencias: 'Pendências',
    }[tipo] || 'Geral';
    doc.fontSize(10).fillColor('#555').text(`Filtro: ${tipoLabel}`, { align: 'center' });
    doc.fillColor('#000');
    doc.moveDown(0.3);
    doc.fontSize(9).text(`Gerado em ${new Date().toLocaleString('pt-BR')}`, { align: 'center' });
    doc.moveDown(1);

    // Tabela
    const colTurma = 60;
    const colNome = 240;
    const colSit = 110;
    const colObs = 110;

    function header() {
      const y = doc.y;
      doc.fontSize(9).font('Helvetica-Bold');
      doc.text('Turma', 40, y, { width: colTurma });
      doc.text('Nome', 40 + colTurma, y, { width: colNome });
      doc.text('Situação', 40 + colTurma + colNome, y, { width: colSit });
      doc.text('Obs.', 40 + colTurma + colNome + colSit, y, { width: colObs });
      doc.moveDown(0.3);
      doc.moveTo(40, doc.y).lineTo(555, doc.y).strokeColor('#999').stroke().strokeColor('#000');
      doc.moveDown(0.2);
      doc.font('Helvetica');
    }

    header();

    let turmaAtual = '';
    rows.forEach(r => {
      if (doc.y > 770) {
        doc.addPage();
        header();
      }
      const y = doc.y;
      doc.fontSize(8.5);
      doc.text(r.turma || '-', 40, y, { width: colTurma });
      const nomeStr = (r.estudante_novo ? '+ ' : '') + (r.nome || '');
      doc.text(nomeStr, 40 + colTurma, y, { width: colNome });
      const sitStr = r.situacao_censo
        ? SITUACAO_LABEL[r.situacao_censo] + (r.caso_conferencia ? ' ⚠' : '')
        : '— sem registro';
      doc.text(sitStr, 40 + colTurma + colNome, y, { width: colSit });
      doc.text(r.observacoes || '', 40 + colTurma + colNome + colSit, y, { width: colObs });
      doc.moveDown(0.4);
    });

    // Resumo
    doc.moveDown(1);
    doc.fontSize(9).fillColor('#555').text(`Total de linhas: ${rows.length}`, { align: 'right' });

    doc.end();
  });
}
