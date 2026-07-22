# SIPRE — Sistema de Identificação da Presença Escolar

Sistema de censo presencial da Rede Municipal de Educação de Niterói.

## O que tem nesse zip

```
sipre/
├── backend/                          ← API Node.js + Express
│   ├── src/
│   ├── scripts/                      (db:init, db:seed-admin, db:import)
│   ├── package.json
│   └── .env.example
├── frontend-snippets/                ← arquivos pra colar no SEU projeto Vite
│   ├── src/
│   │   ├── lib/api.ts                ← cliente HTTP
│   │   ├── hooks/useAuth.tsx         ← provider de auth
│   │   ├── components/
│   │   │   ├── Layout.tsx            ← menu lateral
│   │   │   ├── ProtegidoRoute.tsx    ← guarda de rotas
│   │   │   └── modais/
│   │   │       ├── ModalAlunoNovo.tsx
│   │   │       ├── ModalFaltaMuito.tsx
│   │   │       ├── ModalRemanejamento.tsx
│   │   │       └── ModalFinalizarEscola.tsx
│   │   └── pages/
│   │       ├── Login.tsx
│   │       ├── PainelAdmin.tsx       (admin)
│   │       ├── Escolas.tsx           (lista)
│   │       ├── RegistroCenso.tsx     (chamada nominal)
│   │       ├── Conferencia.tsx       (admin)
│   │       ├── GestaoUsuarios.tsx    (admin)
│   │       ├── Logs.tsx              (admin)
│   │       └── Importar.tsx          (admin)
│   └── configs/                      ← arquivos de configuração
│       ├── vite.config.ts            (substitua o seu)
│       ├── App.tsx                   (substitua o seu)
│       ├── .env.local                (cole na raiz)
│       ├── .env.production           (cole na raiz)
│       └── nginx-sipre.conf          (cole no nginx da VPS)
├── docker-compose.yml                ← MySQL local (não usado em produção)
└── README.md                         (você está aqui)
```

## Pré-requisitos do frontend (no SEU projeto Vite)

Os componentes do frontend usam shadcn/ui. Você já tem a maioria, mas precisa garantir que estes
existam em `src/components/ui/` (gere com `npx shadcn-ui@latest add ...`):

```
button, input, label, card, badge, progress, dialog, select,
checkbox, textarea
```

Pacote extra que pode faltar:

```bash
npm install sonner
```

---

## Cenário 1 — Rodar tudo local pra desenvolver

### Backend

```bash
cd sipre/backend
cp .env.example .env
# (default já funciona pra testar local com docker-compose)

# (opcional) sobe MySQL via docker-compose se não tem MySQL nativo
cd .. && docker compose up -d && cd backend

npm install
npm run db:init           # cria as tabelas sipre_*
npm run db:seed-admin     # cria [email protected] / mude_em_producao
npm run db:import -- /caminho/dados_estudantes.csv
npm run dev               # API em http://localhost:3001
```

### Frontend

No seu projeto Vite existente:

1. Copie os arquivos:
   ```bash
   cp -r frontend-snippets/src/* SEU_PROJETO/src/
   ```
2. Substitua `vite.config.ts` e `App.tsx` pelos de `frontend-snippets/configs/`
3. Crie `.env.local` na raiz do projeto Vite com:
   ```
   VITE_API_URL=http://localhost:3001
   ```
4. `npm run dev`

---

## Cenário 2 — Deploy na VPS (subpath `/sipre/`)

A app vai abrir em `http://SEU_IP/sipre/` e a API em `http://SEU_IP/sipre/api/...`,
ambas via nginx, mesmo IP, sem CORS, sem porta exposta.

### 1) Banco MySQL

Já feito (você criou o banco `sipre` e o usuário `sipre`@`127.0.0.1` antes).

### 2) Backend na VPS

Coloque o backend em `/var/www/sipre/api`:

```bash
mkdir -p /var/www/sipre/api
cd /var/www/sipre/api
# (suba os arquivos de backend/ para cá via scp/git/etc)

cp .env.example .env
nano .env    # ajuste DB_USER, DB_PASSWORD, DB_NAME, JWT_SECRET, CORS_ORIGIN

npm ci --omit=dev
npm run db:init
npm run db:seed-admin
npm run db:import -- /caminho/dados_estudantes.csv

# Rodar permanentemente com PM2
pm2 start src/server.js --name sipre-api
pm2 save
pm2 startup    # gera o comando pra rodar no boot, copie e execute
```

`.env` recomendado em produção:
```env
PORT=3001
NODE_ENV=production
CORS_ORIGIN=http://SEU_IP
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=sipre
DB_PASSWORD=A_SENHA_QUE_VOCE_CRIOU
DB_NAME=sipre
JWT_SECRET=GERE_COM_openssl_rand_-hex_64
[email protected]
ADMIN_SENHA=COLOQUE_UMA_SENHA_FORTE
```

### 3) Frontend na VPS

No SEU computador, builde o frontend:

```bash
cd SEU_PROJETO   # com os snippets já copiados e .env.production criado
npm run build
```

Isso gera `dist/`. Suba para a VPS em `/var/www/sipre/frontend/dist`:

```bash
# do seu computador
scp -r dist root@SEU_IP:/var/www/sipre/frontend/
```

### 4) nginx

Edite `/etc/nginx/sites-available/default` (ou seu arquivo de site) e cole
o conteúdo de `frontend-snippets/configs/nginx-sipre.conf` **dentro do bloco `server { ... }`**.

```bash
nginx -t              # valida sintaxe
systemctl reload nginx
```

Testar:
- `http://SEU_IP/sipre/health` → deve responder JSON `{"ok":true,...}`
- `http://SEU_IP/sipre/` → tela de login do SIPRE

---

## API — endpoints

| Método | Rota                                  | Quem        |
|--------|---------------------------------------|-------------|
| POST   | `/api/auth/login`                     | público     |
| GET    | `/api/auth/me`                        | autenticado |
| GET/POST/PUT/DELETE | `/api/usuarios`           | admin       |
| GET    | `/api/escolas`                        | autenticado |
| GET    | `/api/escolas/:id/turmas`             | autenticado |
| GET    | `/api/estudantes` (filtros)           | autenticado |
| POST   | `/api/censo`                          | autenticado |
| POST   | `/api/censo/novo`                     | autenticado |
| DELETE | `/api/censo/:id_registro`             | autenticado |
| GET    | `/api/censo/recursos`                 | autenticado |
| GET    | `/api/fechamento/:id_escola`          | autenticado |
| POST   | `/api/fechamento/:id/finalizar`       | autenticado |
| POST   | `/api/fechamento/:id/reabrir`         | admin       |
| GET    | `/api/painel/geral`                   | admin       |
| GET    | `/api/painel/por-escola`              | admin       |
| GET    | `/api/relatorios/excel?id_escola=`    | autenticado |
| GET    | `/api/relatorios/pdf/:id?tipo=`       | autenticado |
| GET    | `/api/logs`                           | admin       |
| POST   | `/api/importar/base` (multipart)      | admin       |

## Regras críticas implementadas

- ✅ Separação `situacao_base` (CSV) × `situacao_censo` (presencial) — base nunca sobrescrita
- ✅ Cada estudante tem 1 registro principal no censo (UNIQUE em `id_estudante`)
- ✅ `falta_muito` e `nunca_frequentou` → caso para conferência automático
- ✅ `remanejado_turma` exige nova turma (validação Zod)
- ✅ Aluno novo não confirmado presencialmente → conferência (mas não bloqueia finalização)
- ✅ Escola só finaliza com 0 pendências e confirmação do diretor (nome + matrícula)
- ✅ Reabertura só por admin com justificativa ≥ 10 caracteres
- ✅ Toda alteração registrada em `sipre_logs_auditoria` com valor anterior/novo (JSON)
- ✅ Acompanhamento só vê escolas vinculadas

## Troubleshooting

- **CORS** em dev: o backend já lê `CORS_ORIGIN` do `.env`. Em dev local, deixe `http://localhost:8080`. Em produção, como tudo passa pelo nginx, CORS não acontece.
- **Acentos errados** na importação: o script remove BOM e força utf8mb4. Se o CSV vier em latin1: `iconv -f latin1 -t utf-8 entrada.csv > saida.csv`.
- **`502 Bad Gateway`** no nginx: o backend não está rodando. `pm2 status` para ver.
- **`Access denied`** ao MySQL: confira `DB_USER` e `DB_PASSWORD` no `.env`. O usuário foi criado com `'sipre'@'127.0.0.1'`, então `DB_HOST` precisa ser `127.0.0.1` (não `localhost`).
