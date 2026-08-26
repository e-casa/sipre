# SIPRE

Sistema de Identificação da Presença Escolar da Rede Municipal de Educação de Niterói.

Este repositório foi recuperado do servidor de produção em 22 de julho de 2026. A API ativa foi preservada e o frontend foi reconstruído como um projeto Vite completo a partir dos componentes-fonte disponíveis no servidor.

## Estrutura

- `api/`: API Node.js/Express atualmente usada em produção.
- `frontend/`: frontend React/Vite reconstruído e pronto para desenvolvimento.
- `frontend/dist/`: cópia local, ignorada pelo Git, do build que estava publicado no momento da recuperação.
- `sipre/`: pacote-fonte inicial preservado como referência histórica.

Credenciais de produção, dados de estudantes, dependências, uploads e backups não fazem parte do repositório.

## Frontend local

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

O frontend abre em `http://localhost:8080`. Para validar um build sem sobrescrever a cópia da produção:

```bash
npm run typecheck
npm run build
```

O build local é gerado em `frontend/dist-local/`.

## API local

```bash
cd api
cp .env.example .env
npm ci
npm run dev
```

A API abre em `http://localhost:3001`; o endpoint `GET /health` funciona sem consultar o banco.

Para usar as demais rotas, crie um banco MySQL local e um usuário compatível com `api/.env`. Em seguida:

```bash
cd api
npm run db:init
npm run db:seed-admin
```

Em um banco SIPRE já existente, aplique a migração das melhorias prioritárias antes de iniciar a nova versão:

```bash
cd api
npm run db:migrate-prioridades
npm run db:migrate-rodadas
npm run db:migrate-bases-rodadas
```

Essas migrações adicionam o histórico de movimentações, múltiplas condições de Educação Especial, cadastros incompletos, o módulo de pendências e as rodadas históricas do censo. Faça backup do banco antes de aplicar qualquer migração fora do ambiente local.

## Rodadas presenciais

A tabela operacional representa sempre a rodada ativa. Ao iniciar uma nova rodada pela tela **Rodadas**, o SIPRE:

1. arquiva uma fotografia completa dos registros atuais;
2. encerra pendências operacionais ainda abertas;
3. reinicia marcações e fechamentos para a nova coleta;
4. herda provisoriamente a base vigente, para que a nova rodada nunca nasça vazia;
5. mantém as rodadas anteriores disponíveis para comparação.

A base definitiva de cada rodada pode ser analisada e aplicada pela tela **Importar base** em XLSX ou CSV. O arquivo é validado antes da gravação, duplicidades ficam registradas para conferência e a fotografia anterior não é apagada. O importador administrativo também pode ser executado primeiro sem `--aplicar`:

```bash
cd api
npm run db:importar-rodada -- /caminho/base.xlsx
npm run db:importar-rodada -- /caminho/base.xlsx --aplicar
```

A comparação relaciona estudantes por ID INEP, identificador interno, CPF ou nome e data de nascimento, destacando entradas, saídas e mudanças reais de turma, ano, escola e Educação Especial.

Use somente credenciais e dados de desenvolvimento no ambiente local. O banco de produção não deve ser conectado diretamente ao frontend ou à API em desenvolvimento.

## Produção

O servidor atual usa:

- Nginx servindo `/var/www/sipre/frontend/dist` em `/sipre/`.
- PM2 executando `/var/www/sipre/api/src/server.js`.
- MySQL configurado pelo arquivo `/var/www/sipre/api/.env`, que permanece somente no servidor.

A publicação deve ser feita a partir de uma versão registrada no GitHub, com backup anterior e validação de saúde após a implantação. Não envie `.env`, CSVs, bancos, uploads ou `node_modules` ao GitHub.

## Verificações conhecidas

- Build do frontend: aprovado.
- TypeScript do frontend: aprovado.
- Sintaxe JavaScript da API: aprovada.
- Endpoint local `/health`: aprovado.
- Melhorias prioritárias: frequência detalhada, Educação Especial editável, cadastro simplificado com alerta de duplicidade, movimentações, pendências, reabertura auditada e rascunhos locais.
- Dependências de produção do frontend: sem alertas no `npm audit` em 22/07/2026.
- A API ainda possui alertas de dependências que devem ser tratados separadamente e testados antes de chegar à produção.
