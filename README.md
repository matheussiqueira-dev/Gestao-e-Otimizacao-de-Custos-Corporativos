# Cost Intelligence Platform

Ferramenta para CFO e controladoria responder a três perguntas: onde o custo do ano vai fechar, por que desviou do orçado e o que cortar para voltar.

**[Abrir a demonstração](https://cost-intelligence-platform-demo.vercel.app)**: sem login, com dados sintéticos.

![Painel de custos com a projeção de fechamento do ano](docs/images/painel.png)

**Documentação:** [visão geral](PROJECT_OVERVIEW.md) · [fases, ferramentas e próximos passos](ROADMAP_AND_SKILLS.md) · [plano mestre de evolução](MASTER_EVOLUTION_PLAN.md) · [design](DESIGN.md)

## O que dá para fazer

| Tela | Uso |
|---|---|
| Painel (`/dashboard`) | Projeção de fechamento, causas do desvio, matriz de centro por mês, oportunidades de corte e exportação em CSV |
| Simulações (`/simulacoes`) | Plano a partir de uma meta de economia, cortes manuais e comparação de cenários |
| Relatório (`/relatorio`) | Resumo executivo em A4, para imprimir ou salvar em PDF |
| Explorar (`/bi`) | Custo cruzado por duas dimensões, com CSV, e painel do Superset quando configurado |

| Simulação a partir de uma meta | Relatório executivo |
|---|---|
| ![Plano de cortes para uma meta de economia](docs/images/simulacoes.png) | ![Relatório executivo pronto para impressão](docs/images/relatorio.png) |

## Arquitetura e decisões técnicas

A solução adota monorepo com monólito modular em camadas no backend e frontend desacoplado por contrato HTTP.

### Backend (FastAPI)

Arquitetura em camadas:

- `API`: roteamento, contratos e autorização por escopo.
- `Services`: regras de negócio por domínio (`cost`, `simulation`, `analytics`, `budget`).
- `Repository`: consultas SQL agregadas via SQLAlchemy.
- `Core`: configuração, cache, segurança, observabilidade e middlewares.

Principais decisões:

- Separação de serviços por responsabilidade (SOLID/DRY).
- API key com escopos (`costs:read`, `analytics:read`, `budgets:read`, `simulations:write`).
- Limite de requisições por visitante, com teto para o gateway, e limites de período, lista e corpo.
- Cache em Valkey (protocolo Redis) com chaves estáveis hashadas (SHA-256).
- Inicialização lazy da engine SQL para reduzir acoplamento de import e facilitar testes.

### Frontend (Next.js)

Arquitetura baseada em App Router:

- Backend-for-frontend (Route Handlers em `app/api/v1`): o navegador só chama a própria origem.
- Duas fontes de dados atrás do BFF: a API FastAPI (`api`) ou um motor em memória (`demo`).

Principais decisões:

- Interface ordenada pela decisão, com as regras em [DESIGN.md](DESIGN.md).
- Gráfico de linha próprio, em SVG, e barras ordenadas; todo gráfico tem os valores em tabela.
- Cabeçalhos de segurança e CSP com nonce em todas as páginas.
- Filtros aplicáveis e compartilháveis por URL.
- Simulações com biblioteca de cenários no `localStorage`.
- Código organizado por feature (`features/dashboard`, `features/simulations`, `features/report`, `features/explore`) com lógica pura testável.

### Modo demonstração sem infraestrutura

O mesmo frontend roda como demonstração pública, sem Postgres, cache ou API: com `COSTINTEL_DATA_SOURCE=demo` (padrão quando `COSTINTEL_API_URL` não está
definido), o BFF responde a partir de `frontend/lib/server/demo`, um port em TypeScript
dos serviços Python sobre o dataset sintético exportado do banco.

- A demo continua dinâmica: qualquer filtro, janela ou corte é calculado no servidor.
- A paridade é verificada por testes: 475 respostas reais da API (`tests/golden`) são
  reproduzidas exatamente, e as primitivas numéricas do Python (`sum`, `math.fsum`,
  `statistics.fmean/pstdev`, `round`) foram portadas bit a bit e testadas contra o CPython.
- A interface exibe um aviso de "dados sintéticos" nesse modo.

Para regenerar dataset e golden files após mudar regras ou seed (banco migrado e populado):

```bash
cd backend
python -m scripts.demo_snapshot
python -m scripts.pymath_golden
```

## Stack e tecnologias

### Frontend

- Next.js 16 (Turbopack)
- React 19
- TypeScript
- IBM Plex Sans, servida localmente

### Backend

- FastAPI
- SQLAlchemy 2
- Pydantic v2
- PostgreSQL
- Valkey 9
- Pytest

### Infra

- Docker Compose
- Superset 6.1 (opcional, via profile `bi`)

## Estrutura do projeto

```text
.
├── backend
│   ├── app
│   │   ├── api
│   │   ├── core
│   │   ├── db
│   │   ├── models
│   │   ├── repositories
│   │   ├── schemas
│   │   └── services
│   ├── tests
│   └── requirements*.txt
├── frontend
│   ├── app
│   ├── components
│   ├── lib
│   └── package*.json
├── backend/migrations   # Alembic: schema + views de BI
├── db
│   └── seeds/seed_data.sql
├── bi/superset
├── infra
└── docker-compose.yml
```

## APIs principais

Base: `http://localhost:8000/api/v1`

### Custos

- `GET /costs/aggregate`
- `GET /costs/overview`
- `GET /costs/date-range`: menor e maior data de referência dos custos (usada para ancorar o filtro padrão do dashboard e das simulações)
- `GET /dimensions/cost-centers`
- `GET /dimensions/projects`
- `GET /dimensions/categories`

### Analytics

- `GET /waste/ranking`
- `GET /anomalies/detect`
- `GET /opportunities/quick-wins`

Os três aceitam os filtros `cost_center_ids`, `project_ids` e `category_ids`.

### Projeção

- `GET /forecast/closing`: fechamento projetado do ano (realizado até `as_of` + Holt com
  tendência amortecida por centro, somado bottom-up), faixa de 80% e comparação com o
  orçamento anual. `as_of` anterior aos dados mais recentes faz backtest. Com filtro de
  projeto/categoria, `budget_comparable=false` (o orçamento é por centro).

### Simulações

- `POST /simulations/run`
- `POST /simulations/compare`
- `POST /simulations/goal-seek`: plano de cortes para uma meta de economia. Corta primeiro
  o crescimento acima do período anterior e distribui o restante como percentual uniforme
  (water-filling), com teto por centro × categoria e categorias protegidas; informa o
  máximo atingível e o que falta quando a meta é inviável.

### Orçamento

- `GET /budgets/variance`
- `GET /budgets/matrix`: orçado, realizado e desvio por centro e mês, em até 36 meses. A soma das
  células é igual ao total de `/budgets/variance` no mesmo período.
- `GET /budgets/variance/drivers`: explica o desvio por categoria (orçamento do centro
  rateado pelo mix do período anterior; as categorias somam exatamente o desvio total) e
  mês a mês. A interface gera uma narrativa determinística (regras fixas, rastreáveis aos
  números, sem custo de IA) com principais contribuidores e mudanças de patamar.

## Features implementadas (impacto funcional)

0. Inteligência de decisão (Fase 3):
- Projeção de fechamento com backtest, explicação de desvios com narrativa e goal seek
  ("quanto cortar e onde para caber no orçamento"), todos também no modo demo com
  paridade bit a bit verificada por golden files.

1. Comparação de cenários de simulação:
- Seleção de múltiplos cenários e ranking automático do melhor plano.
- Reduz tempo de decisão entre alternativas de redução.

2. Governança orçamentária no dashboard:
- Tabela por centro e matriz de centro por mês, com o maior estouro já explicado na abertura.

3. Segurança e confiabilidade backend:
- Escopo por endpoint, erro padronizado com `request_id`, limites de entrada e cabeçalhos de proteção.

4. Performance e escalabilidade:
- Cache padronizado com `get_or_set`, pool de conexão configurável e gzip.

## Setup e execução

### Pré-requisitos

- Docker e Docker Compose
- Node.js 22.12+ (Vitest 5 exige 22.12 ou 24+)
- Python 3.12+
- PostgreSQL e Valkey ou Redis (para execução manual)

### Opção A: Docker Compose (recomendado)

```bash
cp .env.example .env   # ajuste credenciais e portas
docker compose up --build -d
```

Postgres, Valkey, API e frontend publicam portas apenas em `127.0.0.1`, com healthchecks
encadeados. A API exige API key (`AUTH_ENABLED=true`) e, com `ENVIRONMENT=production`,
recusa iniciar sem autenticação ou com a chave de desenvolvimento. O Superset só sobe
com `SUPERSET_SECRET_KEY` e `SUPERSET_ADMIN_PASSWORD` definidos no `.env`.

Com BI/Superset:

```bash
docker compose --profile bi up --build -d
```

Serviços:

- Frontend: `http://localhost:3000`
- Backend: `http://localhost:8000`
- Superset: `http://localhost:8088` (profile `bi`)

### Opção B: só o frontend, em modo demo

```bash
cd frontend
npm install
npm run dev   # sem COSTINTEL_API_URL, os dados vêm do motor de demonstração
```

### Opção C: execução manual completa

### Banco e dados

O schema (tabelas, índices e views de BI) é versionado com Alembic em
`backend/migrations`. Com o `DATABASE_URL` apontando para o Postgres:

```bash
cd backend
python -m app.db.migrate   # alembic upgrade head + seed sintético se o banco estiver vazio
```

Para uma nova migração: `alembic revision --autogenerate -m "descricao"`. O teste
`tests/test_migrations.py` (ativado com `TEST_DATABASE_URL`) falha se modelos e
migrações divergirem. Bancos criados pelo antigo `db/schema.sql` são adotados
automaticamente (stamp na revisão `0001`, que reproduz aquele schema).

### Backend

```bash
cd backend
pip install -r requirements-dev.txt -c requirements.lock
uvicorn app.main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

## Variáveis de ambiente

### Backend (`backend/.env`)

```env
APP_NAME=Cost Intelligence Platform
API_V1_PREFIX=/api/v1
DEBUG=true
ENVIRONMENT=development
DATABASE_URL=postgresql+psycopg://cost_user:cost_pass@localhost:5432/costintel
DB_POOL_SIZE=10
DB_MAX_OVERFLOW=20
DB_POOL_RECYCLE_SECONDS=1800
REDIS_URL=redis://localhost:6379/0
CACHE_ENABLED=true
CACHE_TTL_SECONDS=300
CACHE_SOCKET_TIMEOUT_SECONDS=0.5
ALLOWED_ORIGINS=http://localhost:3000
ALLOWED_HOSTS=*
AUTH_ENABLED=false
API_KEY_HEADER_NAME=X-API-Key
API_KEY_VALUE=costintel-dev-key
# Cada chave precisa de ao menos um escopo; "*" libera tudo
API_KEYS_JSON={"costintel-dev-key":["*"]}
RATE_LIMIT_ENABLED=true
RATE_LIMIT_REQUESTS=120
# Teto somado de um gateway autenticado que identifica os próprios clientes
RATE_LIMIT_GATEWAY_REQUESTS=1200
RATE_LIMIT_WINDOW_SECONDS=60
# true apenas atrás de um proxy reverso que sobrescreve X-Forwarded-For
RATE_LIMIT_TRUST_FORWARDED_FOR=false
LOG_LEVEL=INFO
```

### Frontend (`frontend/.env.local`)

```env
# Somente servidor: usados pelo BFF (app/api/v1); nunca chegam ao navegador
COSTINTEL_DATA_SOURCE=api            # api | demo (padrão: api se COSTINTEL_API_URL existir)
COSTINTEL_API_URL=http://localhost:8000
COSTINTEL_API_KEY=costintel-dev-key
# Atrás de proxy próprio: cabeçalho com o IP do visitante que o proxy sempre sobrescreve
COSTINTEL_CLIENT_IP_HEADER=
# Públicos (inlined no build)
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_SUPERSET_EMBED_URL=http://localhost:8088/superset/dashboard/1/?standalone=1
```

`COSTINTEL_DATA_SOURCE` também é lido no build para renderizar o aviso de demo nas
páginas estáticas; ao trocar a fonte de dados, gere um novo build.

O navegador chama apenas `/api/v1/*` na mesma origem. O Route Handler do Next.js
repassa para a API FastAPI as rotas de uma allowlist, com timeout e limite de corpo,
anexando a API key no servidor.

## Testes e qualidade

### Backend

```bash
cd backend
python -m pytest --cov=app
# testes de migração contra um Postgres descartável:
TEST_DATABASE_URL=postgresql+psycopg://user:pass@localhost:5432/costintel_test python -m pytest tests/test_migrations.py
```

### Frontend

```bash
cd frontend
npm run lint
npm run typecheck
npm test              # Vitest: paridade do motor demo, primitivas numéricas e lógica pura
npm run build
npx playwright install chromium   # uma vez
npm run e2e           # Playwright no build de produção em modo demo: fluxos, mobile e axe (WCAG 2.1 AA)
# mesma suíte contra a stack do Docker (com RATE_LIMIT_ENABLED=false na API) ou um endereço publicado:
E2E_DATA_SOURCE=api E2E_PORT=3000 npm run e2e
E2E_BASE_URL=https://cost-intelligence-platform-demo.vercel.app npm run e2e
```

### CI (GitHub Actions)

`.github/workflows/ci.yml` roda sob demanda (*Actions → CI → Run workflow*):

- **Backend**: pytest com cobertura (incluindo drift entre modelos e migrações num Postgres
  real), migração + seed, regeneração do snapshot da demo e dos golden files (falha se o
  comportamento da API mudou sem atualizar a demo) e `pip-audit`.
- **Frontend**: lint, typecheck, Vitest com cobertura, `npm audit` de produção, build e
  Playwright (desktop + mobile + acessibilidade).
- **Docker**: validação do compose, build das imagens e Trivy (falha em HIGH/CRITICAL corrigíveis).
- **Ruff** (lint e formatação, regras de segurança) no backend; **CodeQL** (Python e
  TypeScript) em `.github/workflows/codeql.yml` (sob demanda; publica alertas em
  *Security → Code scanning* quando a variável `CODE_SCANNING_ENABLED` é `true`);
  **Dependabot** mensal (npm, pip, Docker e Actions) em `.github/dependabot.yml`.

## Boas práticas adotadas

- Clean architecture por camadas no backend.
- SOLID e DRY com separação clara de responsabilidades.
- Contratos de API tipados e validação de domínio.
- Direção visual em [DESIGN.md](DESIGN.md) e decisões de uso em [`frontend/UX_UI_DECISIONS.md`](frontend/UX_UI_DECISIONS.md).
- Observabilidade com request id e logging contextual.
- Segurança incremental para cenários reais de produção.

## Melhorias futuras

- RBAC completo com identidade de usuário (JWT/OAuth2).
- Métricas Prometheus + dashboard de SLI/SLO.
- Processamento assíncrono para analytics pesados.

## Licença

Distribuído sob a [licença MIT](LICENSE).

Autoria: Matheus Siqueira  
Website: https://www.matheussiqueira.dev/
