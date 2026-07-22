// scripts/seed_equipe_acompanhamento.js
//
// Cria 15 usuários da equipe de acompanhamento (perfil: acompanhamento).
// Senha inicial = matrícula. Login = email.
// Vincula cada usuário às escolas (sipre_usuario_escola).
//
// Idempotente: pode rodar várias vezes sem duplicar nada.
//   - Usuário já existe (por email) → mantém o cadastro, pula
//   - Vínculo escola-usuário já existe → INSERT IGNORE
//
// Como rodar na VPS:
//   cd /var/www/sipre/api
//   node scripts/seed_equipe_acompanhamento.js
//
// Pra RESETAR senhas dos 15 (sobrescrever pra matrícula de novo):
//   node scripts/seed_equipe_acompanhamento.js --reset-senhas

import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';

const RESETAR_SENHAS = process.argv.includes('--reset-senhas');

// ===== Dados embutidos =====
// Cada pessoa: nome, email, matrícula (senha inicial), escolas que atende
const EQUIPE = [
  {
    nome: 'Adriana Gama',
    email: 'adrianagama@educacao.niteroi.rj.gov.br',
    matricula: '112366326',
    escolas: [
      'EM ERNANI MOREIRA FRANCO',
      'EM JACINTA MEDELA',
      'EM NORONHA SANTOS',
      'UMEI JULIETA BOTELHO',
      'UMEI MARLY SARNEY',
      'UMEI PROFESSOR EDISON RODRIGUES BARRETO',
      'UMEI PROFESSORA REGINA LEITE GARCIA',
    ],
  },
  {
    nome: 'Alessandra Mattos',
    email: 'alessandramattos@educacao.niteroi.rj.gov.br',
    matricula: '112336105',
    escolas: [
      'UMEI PROFESSORA MARILZA DA CONCEICAO ROCHA MEDINA',
      'EM EULALIA DA SILVEIRA BRAGANCA',
      'EM MARALEGRE',
      'EM PROFESSOR DARIO DE SOUZA CASTELLO',
      'NAEI ANGELA FERNANDES',
      'UMEI DOUTOR PAULO CESAR DE ALMEIDA PIMENTEL',
    ],
  },
  {
    nome: 'Aline Sampaio',
    email: 'alineagostinho@educacao.niteroi.rj.gov.br',
    matricula: '112378804',
    escolas: [
      'EM FRANCISCO PORTUGAL NEVES',
      'EM JOSE DE ANCHIETA',
      'EM PROFESSOR MARCOS WALDEMAR DE FREITAS REIS',
      'UMEI LIZETE FERNANDES MACIEL',
      'UMEI VICE PREFEITO LUIZ EDUARDO TRAVASSOS DO CARMO',
    ],
  },
  {
    nome: 'Amalia Ferreira',
    email: 'amaliaferreira@educacao.niteroi.rj.gov.br',
    matricula: '112378487',
    escolas: [
      'EM GOVERNADOR ROBERTO SILVEIRA',
      'EM JOAO BRAZIL',
      'EM TIRADENTES',
      'UMEI PROFESSOR IRIO MOLINARI',
      'UMEI ROSALINA DE ARAUJO COSTA',
    ],
  },
  {
    nome: 'Amanda Pinto',
    email: 'amandapinto@educacao.niteroi.rj.gov.br',
    matricula: '112344307', // matrícula que aparece na maioria das linhas
    escolas: [
      'EM ADELINO MAGALHAES',
      'EM MESTRA FININHA',
      'EM PROFESSOR ANDRE TROUCHE',
      'EM PROFESSORA MARIA FELISBERTA BAPTISTA DA TRINDADE',
      'UMEI DARCY RIBEIRO',
    ],
  },
  {
    nome: 'Deyse Mendes',
    email: 'deysemendes@educacao.niteroi.rj.gov.br',
    matricula: '112378383',
    escolas: [
      'EM HELONEIDA STUDART',
      'EM LEVI CARNEIRO',
      'NAEI SEBASTIAO LUIZ TATAGIBA',
      'UMEI GABRIELA MISTRAL',
      'UMEI PROFESSORA LISAURA MACHADO RUAS',
      'UMEI PROFESSORA MARIA JOSE MANSUR BARBOSA',
      'UMEI ROSALDA DE ARAUJO PAIM',
    ],
  },
  {
    nome: 'Eric Bruno da Silva',
    email: 'ericsilva@educacao.niteroi.rj.gov.br',
    matricula: '112378804',
    escolas: [
      'EM ANTINEIA SILVEIRA MIRANDA',
      'EM DOUTOR ANTONIO COUTINHO DE AZEVEDO',
      'EM RACHIDE DA GLORIA SALIM SAKER',
      'UMEI HERMOGENES REIS',
      'UMEI RENATA GONCALVES MAGALDI',
      'UMEI ZILDA ARNS NEUMANN',
      'UMEI ALBERTO DE OLIVEIRA',
    ],
  },
  {
    nome: 'Juliana Ignacio',
    email: 'julianaignacio@educacao.niteroi.rj.gov.br',
    matricula: '112379777',
    escolas: [
      'EM DEMENCIANO ANTONIO DE MOURA',
      'EM DJALMA COUTINHO DE OLIVEIRA',
      'EM DOM JOSE PEREIRA ALVES',
      'EM PAULO FREIRE',
      'EM VILA COSTA MONTEIRO',
      'NAEI VILA IPIRANGA',
      'UMEI PROFESSORA MARGARETH FLORES',
    ],
  },
  {
    nome: 'Karla Manhaes',
    email: 'karlasandre@educacao.niteroi.rj.gov.br',
    matricula: '112378518',
    escolas: [
      'EM MAESTRO HEITOR VILLA LOBOS',
      'EM ANISIO TEIXEIRA',
      'EM DOUTOR ALBERTO FRANCISCO TORRES',
      'EM NOSSA SENHORA DA PENHA',
      'EM SANTOS DUMONT',
      'UMEI ANTONIO VIEIRA DA ROCHA',
      'UMEI MARIA VITORIA AYRES NEVES',
      'UMEI NEUSA BRIZOLA',
    ],
  },
  {
    nome: 'Katia Cruz',
    email: 'katiacruz@educacao.niteroi.rj.gov.br',
    matricula: '112336311',
    escolas: [
      'EM AYRTON SENNA',
      'EM FELISBERTO DE CARVALHO',
      'EM PROFESSOR HORACIO PACHECO',
      'UMEI ALBERTO BRANDAO',
      'UMEI GOVERNADOR EDUARDO CAMPOS',
      'UMEI JORGE NASSIM VIEIRA NAJJAR',
      'UMEI LENI DOS SANTOS OLIVEIRA',
      'UMEI PROFESSOR NILO NEVES',
      'UMEI VINICIUS DE MORAES',
    ],
  },
  {
    nome: 'Lucy Maymone',
    email: 'lucymaymone@educacao.niteroi.rj.gov.br',
    matricula: '112379440',
    escolas: [
      'UMEI THEREZINHA CALIL PETRUS',
      'EM ALTIVO CESAR',
      'UMEI OLGA BENARIO PRESTES',
      'UMEI PROFESSORA AUREA TRINDADE PIMENTEL DE MENEZES',
      'UMEI PROFESSORA NINA RITA TORRES',
      'UMEI PROFESSORA ODETE ROSA DA MOTA',
      'UMEI VALE FELIZ',
    ],
  },
  {
    nome: 'Nadilene Nery',
    email: 'nadilenemelo@educacao.niteroi.rj.gov.br',
    matricula: '112370666',
    escolas: [
      'EM HELENA ANTIPOFF',
      'EM JULIA CORTINES',
      'EM PROFESSORA ELVIRA LUCIA ESTEVES DE VASCONCELOS',
      'EM PROFESSORA LUCIA MARIA DA SILVEIRA ROCHA',
    ],
  },
  {
    nome: 'Patricia Schunk',
    email: 'patriciaschunk@educacao.niteroi.rj.gov.br',
    matricula: '112366425',
    escolas: [
      'UMEI PROFESSORA HILKA DE ARAUJO PECANHA',
      'UMEI PROFESSOR IGUATEMI COQUINOT DE ALCANTARA NUNES',
      'EM HONORINA DE CARVALHO',
      'EM SITIO DO IPE',
      'EM VERA LUCIA MACHADO',
      'UMEI ALMIR GARCIA DA SILVA',
      'UMEI ELENIR RAMOS MEIRELLES',
    ],
  },
  {
    nome: 'Rachel Folly',
    email: 'rachelsantos@educacao.niteroi.rj.gov.br',
    matricula: '112350601',
    escolas: [
      'EM PADRE LEONEL FRANCA',
      'EM PROFESSOR PAULO DE ALMEIDA CAMPOS',
      'EM PROFESSORA MARIA ANGELA MOREIRA PINTO',
      'UMEI GERALDO MONTEDONIO BEZERRA DE MENEZES',
      'UMEI JORNALISTA VILMAR BERNA',
      'UMEI MARIA LUIZA DA CUNHA SAMPAIO',
      'UMEI SENADOR VASCONCELOS TORRES',
    ],
  },
  {
    nome: 'Raquel Barna',
    email: 'raquelbarna@educacao.niteroi.rj.gov.br',
    matricula: '112380598',
    escolas: [
      'UMEI JACY PACHECO',
      'EM DIOGENES RIBEIRO DE MENDONCA',
      'EM PROFESSORA BOLIVIA DE LIMA GAETHO',
      'EM PROFESSORA MARIA DE LOURDES BARBOSA SANTOS',
      'EM SEBASTIANA GONCALVES PINHO',
      'UMEI PORTUGAL PEQUENO',
      'UMEI PROFESSORA DENISE MENDES CARDIA',
    ],
  },
];

async function run() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'sipre',
    password: process.env.DB_PASSWORD || 'sipre_dev',
    database: process.env.DB_NAME || 'sipre',
    charset: 'utf8mb4',
  });

  let usuariosCriados = 0;
  let usuariosJaExistiam = 0;
  let senhasResetadas = 0;
  let escolasVinculadas = 0;
  let vinculosJaExistiam = 0;
  const escolasNaoEncontradas = new Set();

  try {
    console.log(`\n[seed equipe] iniciando — ${EQUIPE.length} pessoas\n`);

    for (const pessoa of EQUIPE) {
      // 1. Cria ou recupera o usuário
      const senha_hash = await bcrypt.hash(pessoa.matricula, 10);

      const [existing] = await conn.query(
        `SELECT id_usuario FROM sipre_usuarios WHERE email = ? LIMIT 1`,
        [pessoa.email]
      );

      let id_usuario;
      if (existing.length) {
        id_usuario = existing[0].id_usuario;
        usuariosJaExistiam++;
        if (RESETAR_SENHAS) {
          await conn.query(
            `UPDATE sipre_usuarios SET senha_hash = ?, nome = ? WHERE id_usuario = ?`,
            [senha_hash, pessoa.nome, id_usuario]
          );
          senhasResetadas++;
        }
      } else {
        const [r] = await conn.query(
          `INSERT INTO sipre_usuarios (nome, email, senha_hash, perfil, ativo)
           VALUES (?, ?, ?, 'acompanhamento', 1)`,
          [pessoa.nome, pessoa.email, senha_hash]
        );
        id_usuario = r.insertId;
        usuariosCriados++;
      }

      // 2. Vincula às escolas
      for (const nomeEscola of pessoa.escolas) {
        const [escolaRows] = await conn.query(
          `SELECT id_escola FROM sipre_escolas WHERE nome_escola = ? LIMIT 1`,
          [nomeEscola]
        );

        if (!escolaRows.length) {
          escolasNaoEncontradas.add(nomeEscola);
          continue;
        }

        const idEscola = escolaRows[0].id_escola;

        // Verifica se já existe o vínculo
        const [vincRows] = await conn.query(
          `SELECT 1 FROM sipre_usuario_escola WHERE id_usuario = ? AND id_escola = ?`,
          [id_usuario, idEscola]
        );

        if (vincRows.length) {
          vinculosJaExistiam++;
        } else {
          await conn.query(
            `INSERT INTO sipre_usuario_escola (id_usuario, id_escola) VALUES (?, ?)`,
            [id_usuario, idEscola]
          );
          escolasVinculadas++;
        }
      }

      const status = existing.length
        ? (RESETAR_SENHAS ? '🔄 senha resetada' : '· já existe')
        : '✓ criado';
      console.log(`  ${status.padEnd(20)} ${pessoa.nome} (${pessoa.escolas.length} escolas)`);
    }

    console.log('\n────────────────────────────────────────');
    console.log(`Usuários criados:           ${usuariosCriados}`);
    console.log(`Usuários que já existiam:   ${usuariosJaExistiam}`);
    if (RESETAR_SENHAS) console.log(`Senhas resetadas:           ${senhasResetadas}`);
    console.log(`Escolas vinculadas (novas): ${escolasVinculadas}`);
    console.log(`Vínculos já existiam:       ${vinculosJaExistiam}`);

    if (escolasNaoEncontradas.size > 0) {
      console.log(`\n⚠️  ${escolasNaoEncontradas.size} ESCOLAS NÃO ENCONTRADAS no banco:`);
      [...escolasNaoEncontradas].sort().forEach(e => console.log(`    - ${e}`));
      console.log('\nVerifique se o nome bate exatamente com sipre_escolas.nome_escola.');
    } else {
      console.log('\n✅ Todas as escolas foram encontradas e vinculadas.');
    }

    console.log('\nLogin de teste:');
    console.log(`  Email:     adrianagama@educacao.niteroi.rj.gov.br`);
    console.log(`  Senha:     112366326`);
    console.log(`  URL:       http://187.77.3.27/sipre/login\n`);
  } finally {
    await conn.end();
  }
}

run().catch(err => {
  console.error('[seed equipe] FALHOU:', err.message);
  console.error(err.stack);
  process.exit(1);
});
