// src/services/pdf.js — Termo final estilizado com lista de críticos
import PDFDocument from 'pdfkit';
import pool from '../db.js';

const SIT_LABEL = {
  presente: 'Presente',
  ausente: 'Ausente',
  falta_muito: 'Falta muito',
  nunca_frequentou: 'Nunca freq.',
  desistente: 'Desistente',
  abandono: 'Abandono',
  remanejado_turma: 'Remanejado',
  transferido_escola: 'Transferido',
};

const TIPO_DEF_LABEL = {
  0: 'NI', 1: 'Baixa visão', 2: 'Visão monocular', 3: 'Cegueira',
  4: 'Def. auditiva', 5: 'Surdez', 6: 'Surdocegueira',
  7: 'Def. física', 8: 'Def. intelectual', 9: 'TEA',
  10: 'Altas habilidades', 11: 'Não possui',
};

const SITUACOES_CRITICAS = ['falta_muito', 'nunca_frequentou', 'desistente', 'abandono', 'transferido_escola'];

export async function gerarTermoFinalEscola({ id_escola }) {
  const [[escola]] = await pool.query(
    `SELECT * FROM sipre_escolas WHERE id_escola = ?`, [id_escola]
  );
  if (!escola) throw new Error('Escola não encontrada');

  const [[fechamento]] = await pool.query(
    `SELECT fe.*, u.nome AS nome_usuario_finalizou
       FROM sipre_fechamento_escola fe
       LEFT JOIN sipre_usuarios u ON u.id_usuario = fe.finalizado_por
      WHERE fe.id_escola = ?`,
    [id_escola]
  );
  if (!fechamento || fechamento.status !== 'finalizado') {
    throw new Error('Escola não está finalizada');
  }

  const [turmas] = await pool.query(
    `SELECT ft.*, u.nome AS nome_responsavel_acompanhamento
       FROM sipre_fechamento_turma ft
       LEFT JOIN sipre_usuarios u ON u.id_usuario = ft.finalizado_por
      WHERE ft.id_escola = ? AND ft.status = 'finalizado'
      ORDER BY ft.turma`,
    [id_escola]
  );

  const [[totais]] = await pool.query(
    `SELECT COUNT(*) AS total_base,
            SUM(CASE WHEN rc.situacao_censo = 'presente' THEN 1 ELSE 0 END) AS presentes,
            SUM(CASE WHEN rc.situacao_censo IN ('ausente','falta_muito','nunca_frequentou','desistente','abandono') THEN 1 ELSE 0 END) AS ausentes,
            SUM(CASE WHEN rc.estudante_novo = 1 THEN 1 ELSE 0 END) AS novos,
            SUM(CASE WHEN COALESCE(rc.pcd_censo, eb.pcd_base) = 'sim' THEN 1 ELSE 0 END) AS pcds,
            SUM(CASE WHEN eb.frequencia_1tri = 'BAIXA FREQUÊNCIA' THEN 1 ELSE 0 END) AS baixa_freq
       FROM sipre_estudantes_base eb
       LEFT JOIN sipre_registros_censo rc ON rc.id_estudante = eb.id_estudante
      WHERE eb.id_escola = ? AND eb.ativo_base=1`,
    [id_escola]
  );

  // Lista CRÍTICA: PcD + baixa freq + situações críticas
  const [criticos] = await pool.query(
    `SELECT eb.nome_completo, eb.turma_original, eb.frequencia_1tri,
            rc.situacao_censo, rc.pcd_censo, rc.tipo_deficiencia, rc.possui_laudo,
            eb.pcd_base, rc.motivo_falta, rc.baixa_frequencia_justificativa,
            rc.observacoes
       FROM sipre_estudantes_base eb
       LEFT JOIN sipre_registros_censo rc ON rc.id_estudante = eb.id_estudante
      WHERE eb.id_escola = ? AND eb.ativo_base=1
        AND (
          COALESCE(rc.pcd_censo, eb.pcd_base) = 'sim'
          OR eb.frequencia_1tri = 'BAIXA FREQUÊNCIA'
          OR rc.situacao_censo IN ('falta_muito','nunca_frequentou','desistente','abandono','transferido_escola')
        )
      ORDER BY eb.turma_original, eb.nome_completo`,
    [id_escola]
  );

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 50,
        info: {
          Title: `Termo Final SIPRE Censo Presencial — ${escola.nome_escola}`,
          Author: 'SIPRE',
        },
      });
      const chunks = [];
      doc.on('data', c => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // ===== Cabeçalho =====
      doc.fillColor('#1e293b').fontSize(18).font('Helvetica-Bold')
        .text('SIPRE — Termo Final do Censo Presencial', { align: 'center' });
      doc.moveDown(0.3);
      doc.fillColor('#64748b').fontSize(10).font('Helvetica')
        .text('Sistema de Identificação da Presença Escolar', { align: 'center' });
      doc.moveDown(1.5);

      // ===== Identificação =====
      doc.fillColor('#1e293b').fontSize(13).font('Helvetica-Bold')
        .text('Identificação');
      doc.moveDown(0.3);
      doc.fontSize(10).font('Helvetica');
      const dataFinal = new Date(fechamento.finalizado_em).toLocaleDateString('pt-BR');
      const horaFinal = new Date(fechamento.finalizado_em).toLocaleTimeString('pt-BR');

      const linhasIdent = [
        ['Escola', escola.nome_escola],
        ['Código', escola.codigo_escola || '—'],
        ['Data de finalização', `${dataFinal} às ${horaFinal}`],
        ['Representante do CEC', fechamento.nome_representante_cec || 'não estava'],
        ['Diretor presente no dia', fechamento.diretor_presente_censo ? 'Sim' : 'Não'],
      ];
      linhasIdent.forEach(([k, v]) => {
        doc.font('Helvetica-Bold').text(`${k}: `, { continued: true });
        doc.font('Helvetica').text(v);
      });
      doc.moveDown(1);

      // ===== Resumo =====
      doc.fillColor('#1e293b').fontSize(13).font('Helvetica-Bold')
        .text('Resumo');
      doc.moveDown(0.3);
      doc.fontSize(10).font('Helvetica');
      [
        ['Total de estudantes na base', totais.total_base],
        ['Presentes', totais.presentes || 0],
        ['Ausentes / faltosos / nunca freq.', totais.ausentes || 0],
        ['Estudantes novos cadastrados', totais.novos || 0],
        ['Estudantes PcD', totais.pcds || 0],
        ['Baixa frequência prévia (< 75%)', totais.baixa_freq || 0],
      ].forEach(([k, v]) => {
        doc.font('Helvetica-Bold').text(`${k}: `, { continued: true });
        doc.font('Helvetica').text(String(v));
      });
      doc.moveDown(1);

      // ===== Turmas finalizadas =====
      doc.fillColor('#1e293b').fontSize(13).font('Helvetica-Bold')
        .text(`Turmas finalizadas (${turmas.length})`);
      doc.moveDown(0.3);
      doc.fontSize(9).font('Helvetica');
      turmas.forEach((t) => {
        const dt = new Date(t.finalizado_em).toLocaleDateString('pt-BR');
        doc.font('Helvetica-Bold').text(`Turma ${t.turma} `, { continued: true });
        doc.font('Helvetica').text(`— finalizada em ${dt}`);
        doc.fontSize(8).fillColor('#64748b');
        doc.text(`  Responsável: ${t.nome_responsavel_acompanhamento || '—'}`);
        doc.fontSize(9).fillColor('#1e293b');
        doc.moveDown(0.2);
      });
      doc.moveDown(1);

      // ===== Lista de críticos =====
      doc.addPage();
      doc.fillColor('#1e293b').fontSize(14).font('Helvetica-Bold')
        .text(`Casos para Acompanhamento (${criticos.length})`, { align: 'center' });
      doc.moveDown(0.3);
      doc.fontSize(9).font('Helvetica').fillColor('#64748b').text(
        'Inclui: estudantes PcD, baixa frequência prévia (<75%) e situações críticas (falta muito, nunca frequentou, transferido).',
        { align: 'center' }
      );
      doc.moveDown(1);

      if (criticos.length === 0) {
        doc.fillColor('#1e293b').fontSize(10)
          .text('Nenhum caso crítico identificado.', { align: 'center' });
      } else {
        let turmaAtual = '';
        criticos.forEach((c) => {
          if (c.turma_original !== turmaAtual) {
            turmaAtual = c.turma_original;
            doc.moveDown(0.4);
            doc.fillColor('#0f172a').fontSize(11).font('Helvetica-Bold')
              .text(`Turma ${turmaAtual}`);
            doc.moveDown(0.2);
          }

          // Tags
          const tags = [];
          const ehPcd = c.pcd_censo === 'sim' || (c.pcd_base === 'sim' && c.pcd_censo !== 'nao');
          if (ehPcd) {
            const tipo = c.tipo_deficiencia != null ? ` (${TIPO_DEF_LABEL[c.tipo_deficiencia]})` : '';
            const laudo = c.possui_laudo === 'sim' ? ' c/ laudo' : c.possui_laudo === 'nao' ? ' sem laudo' : '';
            tags.push(`PcD${tipo}${laudo}`);
          }
          if (c.frequencia_1tri === 'BAIXA FREQUÊNCIA') {
            tags.push('Baixa freq.');
          }
          if (SITUACOES_CRITICAS.includes(c.situacao_censo)) {
            tags.push(SIT_LABEL[c.situacao_censo]);
          }

          doc.fillColor('#1e293b').fontSize(9).font('Helvetica-Bold')
            .text(`• ${c.nome_completo}`, { continued: false });
          doc.fontSize(8).fillColor('#64748b').font('Helvetica');
          if (tags.length) doc.text(`  [${tags.join(' · ')}]`);
          if (c.motivo_falta) doc.text(`  Motivo: ${c.motivo_falta}`);
          if (c.baixa_frequencia_justificativa) doc.text(`  Justif. baixa freq: ${c.baixa_frequencia_justificativa}`);
          doc.moveDown(0.15);
        });
      }

      // ===== Página de assinaturas =====
      doc.addPage();
      doc.fillColor('#1e293b').fontSize(14).font('Helvetica-Bold')
        .text('Termo de Encerramento', { align: 'center' });
      doc.moveDown(1);
      doc.fontSize(10).font('Helvetica').fillColor('#1e293b').text(
        `Pelo presente termo, declaramos que o levantamento do Censo Presencial do SIPRE foi realizado ` +
        `na escola ${escola.nome_escola} e finalizado em ${dataFinal}. ` +
        `As informações constantes neste documento refletem a situação verificada presencialmente ` +
        `pelos profissionais responsáveis em conjunto com a direção escolar.`,
        { align: 'justify' }
      );
      doc.moveDown(0.8);

      // Frase sobre Educação Especial — antes das assinaturas
      doc.fontSize(9).font('Helvetica-Oblique').fillColor('#475569').text(
        `Os dados da Educação Especial serão validados pela Diretoria de Educação Especial, ` +
        `assim como os laudos, o Plano de Ensino Individualizado (PEI) e o Plano de Atendimento ` +
        `Educacional Especializado (PAEE).`,
        { align: 'justify' }
      );
      doc.moveDown(2);

      const yAssin = doc.y;
      const w = doc.page.width - 100;
      const colW = w / 2 - 10;

      // Diretor (se estava no dia)
      doc.fontSize(10);
      if (fechamento.diretor_presente_censo) {
        doc.text('_'.repeat(40), 50, yAssin + 60, { width: colW, align: 'center' });
        doc.font('Helvetica-Bold').text('Diretor(a) da escola', 50, yAssin + 78, { width: colW, align: 'center' });
        doc.font('Helvetica').fontSize(9).fillColor('#64748b')
          .text(fechamento.nome_diretor || '_______________________', 50, yAssin + 92, { width: colW, align: 'center' });
        doc.text(`Matrícula: ${fechamento.matricula_diretor || '________'}`, 50, yAssin + 105, { width: colW, align: 'center' });
      } else {
        doc.font('Helvetica-Oblique').fillColor('#94a3b8')
          .text('Diretor(a) não esteve presente no dia do censo.',
                50, yAssin + 75, { width: colW, align: 'center' });
        doc.fontSize(9)
          .text(`(Cadastro: ${fechamento.nome_diretor || '—'} · ${fechamento.matricula_diretor || '—'})`,
                50, yAssin + 100, { width: colW, align: 'center' });
      }

      // Responsável SIPRE
      doc.fillColor('#1e293b').fontSize(10);
      doc.text('_'.repeat(40), 50 + colW + 20, yAssin + 60, { width: colW, align: 'center' });
      doc.font('Helvetica-Bold').text('Responsável SIPRE', 50 + colW + 20, yAssin + 78, { width: colW, align: 'center' });
      doc.font('Helvetica').fontSize(9).fillColor('#64748b')
        .text(fechamento.nome_responsavel_sipre || '_______________________', 50 + colW + 20, yAssin + 92, { width: colW, align: 'center' });
      doc.text(`Matrícula: ${fechamento.matricula_responsavel_sipre || '________'}`, 50 + colW + 20, yAssin + 105, { width: colW, align: 'center' });

      // Rodapé
      doc.fontSize(7).fillColor('#94a3b8')
        .text(
          `Documento gerado eletronicamente pelo SIPRE em ${new Date().toLocaleString('pt-BR')}.`,
          50, doc.page.height - 60, { align: 'center', width: doc.page.width - 100 }
        );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
