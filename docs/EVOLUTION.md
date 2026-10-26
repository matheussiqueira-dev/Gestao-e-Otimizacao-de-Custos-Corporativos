# Plano de Evolução — gestao-e-otimizacao-de-custos-corporativos

> Documento vivo, revisado semanalmente. Última revisão: 2026-10-23.
> Regra central: nenhuma mudança entra sem estar ligada a um objetivo desta página e sem manter ou melhorar as métricas da seção 2.

## 1. Identidade do projeto

- **Propósito:** plataforma de gestão e otimização de custos corporativos para CFOs, controllers e operações: custos por centro, projeto e categoria, desvio orçado × realizado, ranking de desperdício, anomalias por z-score, quick wins e simulação de cortes com comparação de cenários.
- **Tipo:** monorepo full-stack (API REST + web app) com camada de BI opcional.
- **Stack:** backend Python 3.12 (`python:3.12-slim`), FastAPI 0.115.6, SQLAlchemy 2.0.37, `psycopg[binary]` 3.2.3, Redis 5.2.1, `pydantic-settings` 2.8.0, pytest 8.3.4; frontend Next.js 14.2.24 (App Router), React 18.3.1, TypeScript 5.7.3, Chart.js 4.4.7 + `react-chartjs-2` 5.2.0, ESLint 8.57.1; infraestrutura PostgreSQL 16, Redis 7 e Apache Superset 3.1.1 (profile `bi`) via Docker Compose.
- **Gerenciador de pacotes:** pip com versões fixadas (`backend/requirements.txt`, `requirements-dev.txt`); npm (`frontend/package-lock.json`).
- **Deploy:** apenas local via `docker-compose.yml`; sem `vercel.json`, sem projeto de hospedagem e sem URL pública.
- **Estrutura:** `backend/app/` (`api/v1` rotas e escopos, `services` regras de domínio, `repositories` SQL agregado, `core` config/cache/segurança/middlewares, `models`, `schemas`, `db`); `backend/tests/` (testes com repositório falso); `frontend/app/` (`/`, `/dashboard`, `/simulacoes`, `/bi`), `frontend/components/`, `frontend/lib/` (cliente HTTP, tipos, cenários em `localStorage`); `db/` (`schema.sql`, `bi_views.sql`, `seeds/seed_data.sql`); `bi/superset/`; `infra/architecture.md`.
- **Comandos:** install `pip install -r backend/requirements-dev.txt` e `cd frontend && npm ci` · dev `docker compose up --build -d` ou `uvicorn app.main:app --reload --port 8000` + `npm run dev` · lint `cd frontend && npm run lint` · typecheck `cd frontend && npx tsc --noEmit` · test `cd backend && python -m pytest` · build `cd frontend && npm run build`

## 2. Estado atual (baseline)

| Verificação | Comando | Resultado | Data |
| --- | --- | --- | --- |
| Instalação | `uv venv --python 3.12` + `uv pip install -r requirements-dev.txt` / `npm ci` | PASS (Python 3.12.3) / PASS | 2026-10-23 |
| Lint | `npm run lint` (`next lint`) | PASS (0 avisos); backend sem linter configurado | 2026-10-23 |
| Typecheck | `npx tsc --noEmit` (frontend) | PASS (0 erros); não há script `typecheck`; backend sem mypy/pyright | 2026-10-23 |
| Testes | `python -m pytest -q` | 15 passando / 0 falhando (1 aviso de depreciação do `anyio`); frontend sem testes | 2026-10-23 |
| Cobertura | — | não verificado: `pytest-cov` não configurado | 2026-10-23 |
| Build | `npm run build` | PASS somente com respostas do Google Fonts simuladas (`NEXT_FONT_GOOGLE_MOCKED_RESPONSES`), porque a rede local bloqueia `fonts.googleapis.com`; 7 páginas estáticas, First Load JS 160–161 kB em `/dashboard` e `/simulacoes`. Backend: `import app.main` PASS | 2026-10-23 |
| Vulnerabilidades (audit) | `npm audit --omit=dev --json` / `pip-audit` | frontend: 1 critical (`next` 14.2.24, correção só na major 16), 3 high (`nanoid`, `postcss`, `source-map-js`); backend: `starlette` 0.41.3 com 7 avisos (correções a partir de 0.47.2), `pytest` 8.3.4 com 1 aviso (dev) | 2026-10-23 |
| CI no GitHub | — | nenhum workflow (`.github/workflows` ausente) | 2026-10-23 |

Observações: `frontend/lib/api.ts` envia `NEXT_PUBLIC_API_KEY` como `X-API-Key`; o header aparece nos chunks de `/dashboard` e `/simulacoes`, e qualquer chave definida no build vai para o navegador. Credenciais padrão em uso: Postgres `cost_user`/`cost_pass`, `API_KEY_VALUE=costintel-dev-key`, `AUTH_ENABLED=false`, `allowed_hosts="*"`, Superset `admin`/`admin` e `SUPERSET_SECRET_KEY` fixo no compose. `frontend/Dockerfile` executa `npm run dev` e `npm install` (não usa o lockfile). `cost_repository.py` converte `Numeric(14,2)` em `float`. `metadataBase` é `https://cost-intelligence.local`. Sem `LICENSE`. O dashboard usa gráfico de rosca e não rotula os dados do seed como sintéticos. Banco, Redis e Superset não foram iniciados (sem banco real nesta baseline).

## 3. Histórico e trajetória

Dez commits, todos de Matheus Siqueira, em dois ciclos:

- **2026-02-07 — construção.** Plataforma inicial (56 arquivos, +2.952), ajuste de cache, revisão de analytics e UX (31 arquivos, +7.027), refatoração do frontend (13 arquivos), refatoração do backend com escopos por API key (29 arquivos) e navegação por seções (8 arquivos). Autor com e-mail `matheussiqueirahub@gmail.com`.
- **2026-10-11 — correções via PR (#1 a #4).** Filtro padrão ancorado no período mais recente com dados (novo endpoint `GET /costs/date-range`), headers CORS nas respostas 429, documentação do endpoint e remoção do atributo `version` do compose. Autor com e-mail `hellomatheusdev@gmail.com`.

Áreas de maior churn: `README.md` (6 commits), `frontend/lib/api.ts`, `frontend/app/dashboard/page.tsx` e `frontend/app/simulacoes/page.tsx` (5 cada), `backend/app/main.py` e `core/cache.py` (4). Commits do segundo ciclo seguem Conventional Commits com PR; o primeiro ciclo concentrou reescritas grandes no mesmo dia. Débitos: nenhum CI, nenhum teste de frontend, versões divergentes (frontend 1.0.0, API 1.2.0) e credenciais de desenvolvimento como padrão.

## 4. Objetivos definidos (critério de parada)

Cada objetivo tem métrica, baseline e meta. Atingida a meta, o objetivo sai do ciclo ativo e passa a ser apenas monitorado (sem novas mudanças por ele).

| # | Eixo | Objetivo | Métrica | Baseline | Meta | Prioridade | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | Funcionamento | Checks executados no CI e build sem dependência de rede de fontes | jobs verdes; build sem acesso ao Google Fonts | sem CI; build depende de `fonts.googleapis.com` | jobs `api` e `web` verdes; fontes locais (`next/font/local`) | P0 | ativo |
| O2 | Cobertura de testes | Medir e ampliar cobertura | cobertura de linhas do backend; nº de testes do frontend | não medida; 0 | ≥ 80% em `services/`; ≥ 10 testes de frontend (formatação, cliente HTTP, cenários) | P1 | ativo |
| O3 | Segurança | Fechar vulnerabilidades e remover chave do navegador | critical+high (prod); ocorrências de `X-API-Key` em `.next/static` | frontend 4, `starlette` 7 avisos; 2 chunks | 0 critical/high no backend; frontend sem critical; 0 ocorrências | P0 | ativo |
| O4 | Performance | Manter o peso das páginas analíticas | First Load JS de `/dashboard` | 160 kB | ≤ 160 kB após as mudanças | P2 | monitorado |
| O5 | Qualidade/Manutenibilidade | Exatidão monetária e lint/tipos no backend | conversões `float` em `cost_repository.py`; erros de `ruff`/`mypy` | 5 conversões; sem linter | 0 conversões (`Decimal` até o JSON); `ruff check` e `mypy app` com 0 erros | P1 | ativo |
| O6 | Dados e UX | Dados honestos e leitura de desvio | rótulo "Dados sintéticos"; violações axe serious/critical | ausente; axe não executado | rótulo e explicação das 2 anomalias plantadas em `/dashboard` e `/simulacoes`; 0 violações | P1 | ativo |

## 5. Guardrails

- Mudança só com objetivo associado (O#) ou item de backlog (B#); refatoração sem ganho mensurável é proibida.
- Nenhuma métrica da seção 2 pode piorar; se piorar, a mudança é revertida.
- Upgrade de versão major, mudança de arquitetura, remoção de funcionalidade e alteração de deploy exigem aprovação do dono (entram em "Decisões pendentes").
- No máximo uma feature nova por semana, de risco baixo, atrás de testes.
- Testes do backend continuam sem banco nem Redis reais (repositórios falsos ou SQLite em memória).
- O seed `db/seeds/seed_data.sql` permanece determinístico; mudar as anomalias plantadas exige atualizar a metodologia exibida.
- Regras de simulação (`SimulationService`) não mudam sem teste de referência com valores esperados em centavos.

## 6. Backlog priorizado

- P0 = quebra funcionamento/segurança · P1 = risco alto · P2 = qualidade · P3 = melhoria

- [ ] **B1 (P0, O3)** Remover `NEXT_PUBLIC_API_KEY` do frontend: chamadas passam por Route Handler do Next que injeta a chave no servidor — `grep -r "X-API-Key\|costintel" .next/static` vazio após o build.
- [ ] **B2 (P0, O3)** Atualizar `fastapi` para versão que traga `starlette` ≥ 0.49.1 e `next` para 14.2.35 (último patch da linha 14) — `pip-audit` sem avisos em runtime; `npm audit --omit=dev` registra apenas o que exige major, documentado em Decisões pendentes.
- [ ] **B3 (P0, O3)** Exigir credenciais fortes fora de `ENVIRONMENT=development` em `backend/app/core/config.py` (`api_key_value`, `allowed_hosts="*"`, `AUTH_ENABLED=false`) e mover segredos do Superset para variáveis — testes pytest falham ao iniciar com valores padrão em produção.
- [ ] **B4 (P0, O1)** Criar workflow de CI com jobs `api` (pytest, `pip-audit`) e `web` (`npm ci`, lint, `tsc --noEmit`, build) — dois jobs verdes no PR.
- [ ] **B5 (P1, O1)** Trocar `next/font/google` por fontes locais (ou fonte do padrão do portfólio) — `npm run build` passa sem acesso a `fonts.googleapis.com`.
- [ ] **B6 (P1, O5)** Manter `Decimal` do banco ao JSON em `backend/app/repositories/cost_repository.py` — teste com soma de valores fracionários sem erro de centavo; 0 chamadas `float(` no arquivo.
- [ ] **B7 (P1, O6)** Rotular "Dados sintéticos" e explicar as anomalias plantadas (CC-OPS +18% desde set/2025; CC-MKT/Viagens +75% em nov/2025) — texto visível nas duas telas; teste de renderização.
- [ ] **B8 (P1, O1)** Corrigir `frontend/Dockerfile` para `npm ci`, `next build` e `next start` (multi-stage) — `docker build` gera imagem que serve o build de produção.
- [ ] **B9 (P1, O6)** Exibir erro humano com "Tentar novamente" em vez de `API error ({status}): {corpo}` (`frontend/lib/api.ts`, `dashboard/page.tsx`) — teste do cliente cobre 4xx/5xx sem expor o corpo.
- [ ] **B10 (P2, O2)** Configurar `pytest-cov` com limite mínimo e testes de rota via `TestClient` para escopos (`costs:read`, `simulations:write`) — cobertura publicada no CI; casos negativos de escopo passando.
- [ ] **B11 (P2, O2)** Adicionar Vitest e Testing Library no frontend para `lib/api.ts`, `lib/scenario-storage.ts` e formatadores — ≥ 10 testes verdes no CI.
- [ ] **B12 (P2, O5)** Adotar `ruff` e `mypy` no backend e script `typecheck` no frontend — 0 erros nos três.
- [ ] **B13 (P2, O6)** Substituir o gráfico de rosca por barras ordenadas e trocar `metadataBase` placeholder pela URL real — nenhum `Doughnut` importado; metadata com domínio válido.
- [ ] **B14 (P3, O5)** Adicionar `LICENSE` e unificar versão do produto (frontend 1.0.0 × API 1.2.0) — arquivo presente; mesma versão em `package.json` e `config.py`.

## 7. Radar técnico

Itens a pesquisar e reavaliar toda semana (novas versões, bibliotecas, práticas). Cada entrada traz fonte e veredito.

| Data | Item | Fonte | Veredito (adotar / avaliar / descartar) | Motivo |
| --- | --- | --- | --- | --- |
| 2026-10-23 | Next.js 14.2.35 (lock em 14.2.24) e linha 16.4 | https://nextjs.org/blog | adotar (14.2.35) / avaliar (16) | patch sem quebra agora; o critical restante só fecha na major 16, com aprovação |
| 2026-10-23 | Starlette ≥ 0.49.1 via FastAPI atual (lock em 0.115.6/0.41.3) | https://fastapi.tiangolo.com/release-notes/ | adotar | fecha 7 avisos do `pip-audit` |
| 2026-10-23 | `next/font/local` | https://nextjs.org/docs/app/api-reference/components/font | adotar | build reprodutível sem rede externa (B5) |
| 2026-10-23 | Ruff (lint e format para Python) | https://docs.astral.sh/ruff/ | adotar | linter único e rápido para o backend (B12) |
| 2026-10-23 | ESLint 9 flat config (repo em 8.57.1, `next lint` descontinuado nas versões novas do Next) | https://eslint.org/docs/latest/use/configure/migration-guide | avaliar | necessário junto do upgrade de major do Next |

## 8. Ideias de features

| # | Feature | Valor para o usuário/portfólio | Risco | Status (proposta / aprovada / implementada / descartada) |
| --- | --- | --- | --- | --- |
| F1 | Matriz centro de custo × mês com desvio contra orçamento e tabela alternativa | mostra de relance onde o orçamento estourou | baixo | proposta |
| F2 | Modo demonstração com snapshot estático da API (sem Postgres/Redis/Superset) | permite publicar a demo sem infraestrutura paga | médio (paridade com a API) | proposta |
| F3 | Exportação CSV de cenários e da variação orçamentária | leva a decisão para planilha e reunião | baixo | proposta |
| F4 | Persistência de cenários no servidor (`POST /simulations`) com escopo `simulations:write` | biblioteca de cenários compartilhada entre usuários | médio | proposta |
| F5 | Explicação de anomalia (valor esperado, z-score, contribuição por categoria) | torna a detecção auditável | baixo | proposta |

## 9. Decisões pendentes do dono

- Nome exibido único: "Cost Intelligence Platform", "Cost Command Center" ou "Gestão e Otimização de Custos Corporativos"?
- Adicionar `LICENSE` MIT (titular Matheus Siqueira, 2026)?
- Publicar como modo demonstração (frontend com snapshot) ou hospedar a API com dados sintéticos?
- Upgrade de Next 14 para 16 e React 18 para 19, necessário para fechar o critical do `next`?
- Aplicar o padrão visual do portfólio em lugar do tema claro com Space Grotesk e Source Serif 4?
- Unificar a versão do produto entre frontend e API?

## 10. Registro semanal

| Data | Auditoria | Mudanças (commits) | Métricas | Próximo foco |
| --- | --- | --- | --- | --- |
| 2026-10-23 | Documento inicial e baseline | — | ver seção 2 | O3/B1, B2, B3 |
