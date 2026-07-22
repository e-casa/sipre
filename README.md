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
```

Essa migração adiciona o histórico de movimentações, múltiplas condições de Educação Especial, cadastros incompletos e o módulo de pendências. Faça backup do banco antes de aplicar qualquer migração fora do ambiente local.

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
