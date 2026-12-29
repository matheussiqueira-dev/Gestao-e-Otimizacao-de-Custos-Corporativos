# Plano de Evolução — gestao-e-otimizacao-de-custos-corporativos

> Documento vivo, revisado semanalmente. Última revisão: 2026-12-29.
> Regra central: nenhuma mudança entra sem estar ligada a um objetivo desta página e sem manter ou melhorar as métricas da seção 2.

## 1. Identidade do projeto

- **Propósito:** plataforma de gestão e otimização de custos corporativos para CFOs, controllers e operações: custos por centro, projeto e categoria, desvio orçado × realizado, ranking de desperdício, anomalias por z-score, quick wins e simulação de cortes com comparação de cenários.
- **Tipo:** monorepo full-stack (API REST + web app) com camada de BI opcional.
- **Stack:** backend Python 3.12 (`python:3.12-slim`), FastAPI 0.168.4, SQLAlchemy 2.1, psycopg 3, cliente `redis` 8.2.1, Alembic, Ruff, mypy 2.4.1 (plugin do Pydantic), pytest com `pytest-cov`; frontend Next.js 16.5.3 (App Router, Turbopack), React 19.3.1, TypeScript 5.9.3, ESLint, Vitest 5.1.2, Playwright 1.66.1; infraestrutura PostgreSQL 16, Valkey 9.1 e Apache Superset 6.1.0 (profile `bi`) via Docker Compose.
- **Gerenciador de pacotes:** pip com versões fixadas (`backend/requirements.txt`, `requirements-dev.txt`, `requirements.lock`); npm (`frontend/package-lock.json`).
- **Deploy:** Docker Compose local; o frontend também roda sozinho em modo demonstração (`COSTINTEL_DATA_SOURCE=demo`), publicado em https://cost-intelligence-platform-demo.vercel.app (Vercel Hobby, a partir de `main`).
- **Estrutura:** `backend/app/` (`api/v1` rotas e escopos, `services` regras de domínio, `repositories` SQL agregado, `core` config/cache/segurança/middlewares, `models`, `schemas`, `db`); `backend/tests/` (testes com repositório falso); `frontend/app/` (`/`, `/dashboard`, `/simulacoes`, `/relatorio`, `/bi`), `frontend/components/`, `frontend/lib/` (cliente HTTP, tipos, cenários em `localStorage`); `db/` (`schema.sql`, `bi_views.sql`, `seeds/seed_data.sql`); `bi/superset/`; `infra/architecture.md`.
- **Comandos:** install `pip install -r backend/requirements-dev.txt -c backend/requirements.lock` e `cd frontend && npm ci` · dev `docker compose up --build -d` ou `uvicorn app.main:app --reload --port 8000` + `npm run dev` · lint `ruff check . && ruff format --check .` e typecheck `mypy` (backend) e `npm run lint` (frontend) · typecheck `npm run typecheck` · test `python -m pytest --cov=app` e `npm run test:coverage` · e2e `npm run e2e` · build `npm run build`

## 2. Estado atual (baseline)

**Em 2026-12-27 (`c39d053`):** backend com 124 testes e 85% de cobertura; frontend com 575 testes e 84% de linhas; e2e 59 de 59 no build local e na demo publicada, e 56 de 56 na stack do Docker antes dos 3 últimos testes; paridade em 475 casos; CI e CodeQL aprovados. A tabela abaixo é o registro de 2026-12-29.

| Verificação | Comando | Resultado | Data |
| --- | --- | --- | --- |
| Instalação | `uv venv --python 3.12` + `uv pip install -r requirements-dev.txt -c requirements.lock` / `npm ci` | PASS (Python 3.12.3) / PASS | 2026-12-29 |
| Lint | `ruff check .`, `ruff format --check .` / `npm run lint` | PASS (62 arquivos formatados) / PASS (0 avisos) | 2026-12-29 |
| Typecheck | `npm run typecheck` / `mypy` (backend) | PASS (0 erros) / PASS (0 erros em 43 arquivos) | 2026-12-29 |
| Testes | `python -m pytest --cov=app` / `npm run test:coverage` / `playwright test` | 122 passando, 2 pulados (exigem `TEST_DATABASE_URL`, rodam no CI) / 575 passando / e2e com o Chrome do sistema (config temporária, removida após a execução): 59 de 59 | 2026-12-29 |
| Cobertura | idem | backend 85,10% (mínimo de 80%); frontend 84,66% de linhas (1.275/1.506, `lcov.info`) | 2026-12-29 |
| Build | `npm run build` | PASS sem acesso ao Google Fonts e sem mock (fontes locais) | 2026-12-29 |
| Vulnerabilidades (audit) | `npm audit` / `pip-audit -r requirements.txt` | frontend 0 com e sem dev; backend 0 | 2026-12-29 |
| CI no GitHub | API do GitHub (`CI`, `CodeQL`) | workflows só por `workflow_dispatch` (decisão do dono); em `d3ee20e` os 5 checks estão `success` (frontend, backend, imagens Docker e as duas análises do CodeQL); nenhum PR aberto | 2026-12-29 |

Observações: os 4 casos e2e que falham localmente são do projeto `mobile` com o Chrome do sistema: um único `404` no console em cada página; o navegador local pede `/favicon.ico`, e o projeto não tem ícone (B15). Desktop passa por completo. No CI, com o Chromium do Playwright, os 27 casos passaram em `33cf992`. Os 4 casos `mobile` voltaram a falhar só por esse motivo em 2026-11-17 e em 2026-11-24. O plano ficou desatualizado por 11 dias: `4eaef32` e `eb63817` (2026-10-26) fecharam a maior parte do backlog fora deste ciclo; os itens abaixo foram reconciliados com o código em 2026-11-03. `cost_repository.py` ainda converte `Numeric(14,2)` em `float` (10 chamadas). `metadataBase` agora vem de `NEXT_PUBLIC_SITE_URL`. Sem `LICENSE`. Banco, Redis e Superset não foram iniciados nesta auditoria; o caminho `api`, as migrações e as imagens Docker dependem do CI. Em 2026-12-15 a suíte completa repetiu os números de 2026-12-08, inclusive o e2e (23 de 27, mesmas 4 falhas de favicon no projeto `mobile` com o Chrome do sistema). A release de segurança do Next.js prevista para 2026-12-15 (linha 16.5.x) ainda não estava publicada no npm no momento da auditoria (`latest` = 16.5.1, de 2026-12-07); `next` segue em 16.4.6.

## 3. Histórico e trajetória

Dez commits, todos de Matheus Siqueira, em dois ciclos:

- **2026-02-07 — construção.** Plataforma inicial (56 arquivos, +2.952), ajuste de cache, revisão de analytics e UX (31 arquivos, +7.027), refatoração do frontend (13 arquivos), refatoração do backend com escopos por API key (29 arquivos) e navegação por seções (8 arquivos). Autor com e-mail `matheussiqueirahub@gmail.com`.
- **2026-10-11 — correções via PR (#1 a #4).** Filtro padrão ancorado no período mais recente com dados (novo endpoint `GET /costs/date-range`), headers CORS nas respostas 429, documentação do endpoint e remoção do atributo `version` do compose. Autor com e-mail `hellomatheusdev@gmail.com`.

Áreas de maior churn: `README.md` (6 commits), `frontend/lib/api.ts`, `frontend/app/dashboard/page.tsx` e `frontend/app/simulacoes/page.tsx` (5 cada), `backend/app/main.py` e `core/cache.py` (4). Commits do segundo ciclo seguem Conventional Commits com PR; o primeiro ciclo concentrou reescritas grandes no mesmo dia. Débitos: versões divergentes entre frontend e API e `float` em valores monetários.
- **2026-10-26 — modernização.** BFF no Next.js, Alembic, Next 16, FastAPI atual, modo demonstração, testes unitários e e2e, CI com Ruff, Trivy e CodeQL, projeção de fechamento, explicação de desvios e goal seek (`4eaef32`, `eb63817`), seguidos de atualizações do Dependabot.

## 4. Objetivos definidos (critério de parada)

Cada objetivo tem métrica, baseline e meta. Atingida a meta, o objetivo sai do ciclo ativo e passa a ser apenas monitorado (sem novas mudanças por ele).

| # | Eixo | Objetivo | Métrica | Baseline | Meta | Prioridade | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | Funcionamento | Checks executados no CI e build sem dependência de rede de fontes | jobs verdes; build sem acesso ao Google Fonts | sem CI; build depende de `fonts.googleapis.com` | jobs `api` e `web` verdes; fontes locais (`next/font/local`) | P0 | monitorado (meta atingida em 2026-11-03, `82b543f`; CI `success` em `33cf992`) |
| O2 | Cobertura de testes | Medir e ampliar cobertura | cobertura de linhas do backend; nº de testes do frontend | não medida; 0 | ≥ 80% em `services/`; ≥ 10 testes de frontend (formatação, cliente HTTP, cenários) | P1 | monitorado (meta atingida: 95% em `services/`, 471 testes) |
| O3 | Segurança | Fechar vulnerabilidades e remover chave do navegador | critical+high (prod); ocorrências de `X-API-Key` em `.next/static` | frontend 4, `starlette` 7 avisos; 2 chunks | 0 critical/high no backend; frontend sem critical; 0 ocorrências | P0 | monitorado (meta atingida em `4eaef32`: 0 high/critical, 0 ocorrências) |
| O4 | Performance | Manter o peso das páginas analíticas | First Load JS de `/dashboard` | 160 kB | ≤ 160 kB após as mudanças | P2 | monitorado |
| O5 | Qualidade/Manutenibilidade | Exatidão monetária e lint/tipos no backend | conversões `float` em `cost_repository.py`; erros de `ruff`/`mypy` | 5 conversões; sem linter | 0 conversões (`Decimal` até o JSON); `ruff check` e `mypy app` com 0 erros | P1 | monitorado (Ruff e mypy em 0; meta de conversões revista em 2026-12-27: testes de centavos provam que o `float` arredondado não altera os totais, ver B6) |
| O6 | Dados e UX | Dados honestos e leitura de desvio | rótulo "Dados sintéticos"; violações axe serious/critical | ausente; axe não executado | rótulo e explicação das 2 anomalias plantadas em `/dashboard` e `/simulacoes`; 0 violações | P1 | monitorado (meta atingida em 2026-11-03, `bd6c3c2`; axe no e2e desktop PASS) |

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

- [x] **B1 (P0, O3)** (2026-10-26, `4eaef32`; BFF, 0 ocorrências em `.next/static`) Remover `NEXT_PUBLIC_API_KEY` do frontend: chamadas passam por Route Handler do Next que injeta a chave no servidor — `grep -r "X-API-Key\|costintel" .next/static` vazio após o build.
- [x] **B2 (P0, O3)** (2026-10-26, `4eaef32`; Next 16 e FastAPI atual, aprovados pelo dono) Atualizar `fastapi` para versão que traga `starlette` ≥ 0.49.1 e `next` para 14.2.35 (último patch da linha 14) — `pip-audit` sem avisos em runtime; `npm audit --omit=dev` registra apenas o que exige major, documentado em Decisões pendentes.
- [x] **B3 (P0, O3)** (2026-10-26, `4eaef32`; recusa iniciar em produção com valores padrão) Exigir credenciais fortes fora de `ENVIRONMENT=development` em `backend/app/core/config.py` (`api_key_value`, `allowed_hosts="*"`, `AUTH_ENABLED=false`) e mover segredos do Superset para variáveis — testes pytest falham ao iniciar com valores padrão em produção.
- [x] **B4 (P0, O1)** (2026-10-26, `4eaef32`; jobs backend, frontend e docker) Criar workflow de CI com jobs `api` (pytest, `pip-audit`) e `web` (`npm ci`, lint, `tsc --noEmit`, build) — dois jobs verdes no PR.
- [x] **B5 (P1, O1)** (2026-11-03, `82b543f`; `@fontsource-variable`, OFL-1.1, com as mesmas famílias) Trocar `next/font/google` por fontes locais (ou fonte do padrão do portfólio) — `npm run build` passa sem acesso a `fonts.googleapis.com`.
- [x] **B6 (P1, O5)** (encerrado em 2026-12-27 sem trocar o tipo: `test_money_precision.py` compara com `Decimal` e não acha diferença de centavo; histórico: adiado em 2026-11-03 porque atravessa 7 serviços, schemas e o snapshot de paridade da demo; ver seção 9) Manter `Decimal` do banco ao JSON em `backend/app/repositories/cost_repository.py` — teste com soma de valores fracionários sem erro de centavo; 0 chamadas `float(` no arquivo.
- [x] **B7 (P1, O6)** (2026-11-03, `bd6c3c2`; `DemoBanner` no layout, presente nas duas telas) Rotular "Dados sintéticos" e explicar as anomalias plantadas (CC-OPS +18% desde set/2025; CC-MKT/Viagens +75% em nov/2025) — texto visível nas duas telas; teste de renderização.
- [x] **B8 (P1, O1)** (2026-10-26, `4eaef32`; multi-stage standalone) Corrigir `frontend/Dockerfile` para `npm ci`, `next build` e `next start` (multi-stage) — `docker build` gera imagem que serve o build de produção.
- [x] **B9 (P1, O6)** (2026-10-26, `4eaef32`; mensagens legíveis e "Tentar novamente") Exibir erro humano com "Tentar novamente" em vez de `API error ({status}): {corpo}` (`frontend/lib/api.ts`, `dashboard/page.tsx`) — teste do cliente cobre 4xx/5xx sem expor o corpo.
- [x] **B10 (P2, O2)** (2026-11-03, `9e7b4db`; `pytest-cov` e rotas em `4eaef32`, mínimo de 80% adicionado agora) Configurar `pytest-cov` com limite mínimo e testes de rota via `TestClient` para escopos (`costs:read`, `simulations:write`) — cobertura publicada no CI; casos negativos de escopo passando.
- [x] **B11 (P2, O2)** (2026-10-26, `4eaef32`; Vitest, sem Testing Library; 471 testes) Adicionar Vitest e Testing Library no frontend para `lib/api.ts`, `lib/scenario-storage.ts` e formatadores — ≥ 10 testes verdes no CI.
- [x] **B12 (P2, O5)** (2026-11-10, `9047381`; mypy com plugin do Pydantic e passo no CI; 33 → 0 erros sem `type: ignore`; Ruff e `typecheck` do frontend desde `4eaef32`) Adotar `ruff` e `mypy` no backend e script `typecheck` no frontend — 0 erros nos três.
- [x] **B13 (P2, O6)** (2026-12-27, PR 51) Substituir o gráfico de rosca por barras ordenadas e definir a URL real — nenhum `Doughnut` importado; metadata com domínio válido.
- [x] **B15 (P2, O6)** (2026-12-27, PR 51) Adicionar ícone do site (`app/icon.svg`) — `/favicon.ico` deixa de responder 404; e2e `mobile` com o Chrome do sistema sem erro de console.
- [x] **B16 (P0, O3)** (2026-12-15, `dabe38a`; achado deste ciclo; só lockfile, sem major) Atualizar o Vite transitivo do Vitest (8.3.5 → 8.4.3) para fora da faixa do GHSA-p4f5-76q4-ffq7 (critical; servidor de desenvolvimento exposto na rede) — lint, typecheck, 474 testes, build e `npm audit` sem piora.
- [x] **B17 (P0, O3)** (2026-12-22, `13ff9b7`; achado deste ciclo; minor na mesma major) Atualizar `next` e `eslint-config-next` 16.4.6 → 16.5.3 pela release de segurança de 2026-12-15 (5 high, entre eles DoS por `HEAD` em Route Handler com streaming; a linha 16.4 não recebeu patch) e `semver` para 6.3.2/7.8.6 — lint, typecheck, 474 testes, build e e2e sem piora; `npm audit` com dev 10 → 2 moderate.
- [x] **B14 (P3, O5)** (2026-12-27: `LICENSE` MIT e versão única 3.0.0, conferida por teste) Adicionar `LICENSE` e unificar versão do produto (frontend 1.0.0 × API 1.2.0) — arquivo presente; mesma versão em `package.json` e `config.py`.

## 7. Radar técnico

Itens a pesquisar e reavaliar toda semana (novas versões, bibliotecas, práticas). Cada entrada traz fonte e veredito.

| Data | Item | Fonte | Veredito (adotar / avaliar / descartar) | Motivo |
| --- | --- | --- | --- | --- |
| 2026-12-29 | FastAPI 0.170.1 (lock em 0.168.4), Starlette 1.11.2 e SQLAlchemy 2.1.10 no lock | https://fastapi.tiangolo.com/release-notes/ | avaliar | minor sem aviso no `pip-audit`; aplicar junto da próxima rodada de dependências |
| 2026-12-29 | Next.js 16.5.3, React 19.3.1, Vitest 5.1.2, ESLint 10.17.0 e Playwright 1.66.1 (todos = `latest` e = lock); TypeScript 7.1.2 (lock em 5.9.3) | https://www.npmjs.com/package/next | monitorar | sem release de segurança do Next.js após 2026-12-15; TypeScript 7 é major (seção 9) |
| 2026-12-08 | Next.js: release de segurança agendada para 2026-12-15 (8 high, 1 medium, 1 low), publicada só na linha 16.5.x; `latest` já é 16.5.1 | https://nextjs.org/blog/upcoming-nextjs-security-release-december-2026 | adotar quando publicada | O3; `next` 16.4.6 deve ficar sem patch; subir para 16.5.x (minor) no ciclo de 2026-12-15 ou depois, com build, Vitest e e2e |
| 2026-12-08 | FastAPI 0.165.2, Starlette 1.10.0, SQLAlchemy 2.1.10 (locks em 0.162.0, 1.8.0, 2.1.6); ESLint 10.16.0; `minimatch` 11.0.11 | https://fastapi.tiangolo.com/release-notes/ | avaliar | `pip-audit` e `npm audit --omit=dev` limpos; minors aguardam os PRs #33, #36 e #37 com CI disparado pelo dono |
| 2026-12-01 | GHSA-ghv9-86vm-4v8m (`cross-spawn` < 7.1.0, critical, só em dev via ESLint) | https://www.npmjs.com/package/cross-spawn | adotado | `cross-spawn` 7.1.2 no lock (`0e984f7`), sem mudar `package.json`; 8.0.0 é major e não foi considerado |
| 2026-12-01 | Next.js 16.4.6 segue `latest`; FastAPI 0.165.0, Starlette 1.10.0, SQLAlchemy 2.1.9 (locks em 0.162.0, 1.8.0, 2.1.6) | https://nextjs.org/blog/november-2026-security-release | monitorar / avaliar | `pip-audit` e `npm audit --omit=dev` limpos; minors chegam pelos PRs do Dependabot (#36, #37) |
| 2026-12-01 | ESLint 10.16.0, Vitest 5.1.2, Playwright 1.65.1; TypeScript 7.0.2 | https://eslint.org/blog/ | avaliar | ESLint 10.16.0 fecha os 9 moderate de `minimatch` (PR #33 do Dependabot); TypeScript 7 é major (decisão do dono) |
| 2026-11-24 | Next.js 16.4.6 segue `latest` (sem release de segurança após 2026-11-09) | https://www.npmjs.com/package/next | monitorar | lock já em 16.4.6 |
| 2026-11-24 | FastAPI 0.165.0 (requirements em 0.162.0) | https://fastapi.tiangolo.com/release-notes/ | avaliar | minors sem aviso no `pip-audit`; aceitar via Dependabot com CI disparado pelo dono |
| 2026-11-24 | Playwright 1.65.1, Vitest 5.1.1, ESLint 10.15.0 (locks em 1.64.1, 5.0.5, 10.13.0) | https://playwright.dev/docs/release-notes | avaliar | minors; o Dependabot já abriu PRs de `vitest` e `eslint` em 2026-11-17; os moderados de `minimatch` em dev persistem |
| 2026-11-17 | Next.js 16.4.5/16.4.6: release de segurança de 2026-11-03 (GHSA-mfr8-8qww-v76h e outros 6 avisos) | https://nextjs.org/blog/november-2026-security-release | adotado | O3; o projeto não usa `use cache`/`unstable_cache`, mas o `npm audit --omit=dev` acusava `next` 16.4.3; patch na mesma minor (`05f6087`) |
| 2026-11-17 | FastAPI 0.163.1 e Starlette 1.10.0 (lock em 0.162.0 e 1.8.0) | https://fastapi.tiangolo.com/release-notes/ | avaliar | minor sem aviso no `pip-audit`; aceitar via Dependabot com CI disparado pelo dono |
| 2026-11-17 | ESLint 10.15.0 (exige `minimatch` ^11.0.5) | https://eslint.org/blog/ | avaliar | resolveria parte de GHSA-g3hv-75wg-m249 só em dev; `eslint-config-next` ainda traz `minimatch` 3.x por plugins |
| 2026-11-03 | Next.js 16.4.4 (lock em 16.4.3, que já cobre os avisos de 2026-10-14) | https://www.npmjs.com/package/next | avaliar | patch; aceitar via Dependabot |
| 2026-11-03 | `@fontsource-variable` (OFL-1.1) com `next/font/local` | https://fontsource.org/docs/getting-started/variable | adotado | build reprodutível sem rede externa (B5) |
| 2026-11-03 | GHSA-g3hv-75wg-m249 (`minimatch`) via ESLint 10 | https://github.com/advisories/GHSA-g3hv-75wg-m249 | avaliar | só em desenvolvimento; aguardar nova versão do ESLint |
| 2026-11-10 | mypy 2.4.1 com `pydantic.mypy` e `types-python-dateutil` | https://mypy.readthedocs.io/en/stable/ | adotado | fecha B12; funções genéricas PEP 695 sobre `Select[*tuple[Any, ...]]` resolvem a tipagem variádica do SQLAlchemy 2.1 |
| 2026-11-10 | Next.js 16.4.6 (lock em 16.4.3) e Playwright 1.65.0 (lock em 1.64.1) | https://www.npmjs.com/package/next | avaliar | patch e minor sem aviso no `npm audit --omit=dev`; aceitar via Dependabot |
| 2026-11-10 | FastAPI 0.162.2 (requirements em 0.162.0) | https://fastapi.tiangolo.com/release-notes/ | avaliar | patch; `pip-audit` limpo nas versões atuais |
| 2026-10-23 | Next.js 14.2.35 e linha 16.4 | https://nextjs.org/blog | superado | aplicado na major 16 em `4eaef32` |
| 2026-10-23 | Starlette ≥ 0.49.1 via FastAPI atual | https://fastapi.tiangolo.com/release-notes/ | adotado | aplicado em `4eaef32`; `pip-audit` limpo |
| 2026-10-23 | `next/font/local` | https://nextjs.org/docs/app/api-reference/components/font | adotado | aplicado em B5 |
| 2026-10-23 | Ruff (lint e format para Python) | https://docs.astral.sh/ruff/ | adotado | no CI desde `4eaef32` |
| 2026-10-23 | ESLint flat config | https://eslint.org/docs/latest/use/configure/migration-guide | adotado | ESLint 10 desde `4eaef32` |
| 2026-12-22 | Next.js 16.5.2/16.5.3: release de segurança de 2026-12-15 publicada (GHSA-4f2j-f7g9-g3gf, GHSA-88fg-wmqf-r2vf e outros; corrigida em 16.5.2 e 15.5.31) | https://nextjs.org/blog/december-2026-security-release | adotado | aplicado em B17 (`13ff9b7`), 16.5.3 = `latest` |
| 2026-12-22 | GHSA-rfgr-cjwv-66j6 (`semver` ReDoS; moderate) | https://github.com/advisories/GHSA-rfgr-cjwv-66j6 | adotado | patch sem major via `npm audit fix` (B17); backend Python não afetado |
| 2026-12-15 | Release de segurança do Next.js de 2026-12-15 (8 high, 1 medium, 1 low; correção só na linha 16.5.x) | https://nextjs.org/blog/upcoming-nextjs-security-release-december-2026 | adotar | ainda não publicada no npm durante este ciclo (`latest` 16.5.1); aplicar a primeira 16.5.x corrigida no próximo ciclo (minor, mesma major), conforme a decisão pendente da seção 9 |
| 2026-12-15 | GHSA-p4f5-76q4-ffq7 / CVE-2026-140097 (Vite: servidor de desenvolvimento exposto com `--host`; critical; corrigido em 8.3.7) | https://braindetox.kr/en/posts/vite_dev_server_rce_cve_2026_140097.html | adotado | Vite 8.3.5 transitivo do Vitest; o `npm audit` não refletia o aviso; aplicado em B16 (`dabe38a`) |
| 2026-12-15 | ESLint 10.17.0 e `typescript-eslint` 8.76.0 (lock em 10.13.0 e 8.71.2), que puxam `minimatch` ^11 | https://www.npmjs.com/package/eslint | avaliar | fecham os 9 moderate de dev (GHSA-g3hv-75wg-m249); equivalem ao PR #33 do Dependabot, que aguarda o dono |

## 8. Ideias de features

| # | Feature | Valor para o usuário/portfólio | Risco | Status (proposta / aprovada / implementada / descartada) |
| --- | --- | --- | --- | --- |
| F1 | Matriz centro de custo × mês com desvio contra orçamento e tabela alternativa | mostra de relance onde o orçamento estourou | baixo | implementada (2026-12-27: endpoint no PR 50, tela no PR 51) |
| F2 | Modo demonstração com snapshot estático da API (sem Postgres/Redis/Superset) | permite publicar a demo sem infraestrutura paga | médio (paridade com a API) | implementada (`4eaef32`) |
| F3 | Exportação CSV de cenários e da variação orçamentária | leva a decisão para planilha e reunião | baixo | implementada (2026-11-03, `f54b47c`; 1 teste) |
| F4 | Persistência de cenários no servidor (`POST /simulations`) com escopo `simulations:write` | biblioteca de cenários compartilhada entre usuários | médio | proposta |
| F5 | Explicação de anomalia (valor esperado, z-score, contribuição por categoria) | torna a detecção auditável | baixo | implementada em parte (2026-11-17, `cab1b5c`: colunas Esperado e Excesso e legenda do método na tabela; contribuição por categoria exige mudança no backend e no snapshot da demo) |
| F6 | Exportação CSV das anomalias (valor, esperado, excesso, desvio padrão e z-score), com neutralização de fórmulas | leva a auditoria da detecção para planilha; complementa F3 e F5 | baixo (só frontend, sem mudança de API) | implementada (2026-12-08, `61b5b35`; 2 testes) |
| F7 | Importação de CSV e Excel de lançamentos de custo, com validação e relatório de rejeições | permite testar a plataforma com dados próprios sem tocar no banco | médio (contrato de entrada, limites de tamanho e neutralização de fórmulas) | proposta (próximo foco indicado pelo dono em 2026-12-27) |

## 9. Decisões

Tomadas em 2026-12-27:

| Tema | Decisão | Motivo |
| --- | --- | --- |
| Nome | Cost Intelligence Platform em toda a interface | Já era o nome do repositório e da API |
| Publicação | Frontend em modo demonstração, na Vercel | Sem custo, banco ou chave para proteger |
| B6 (`Decimal`) | Encerrar com testes de centavos | A troca atingiria todos os serviços sem mudar um total |
| Cache | Valkey 9.1 no lugar do Redis 7 | Licença BSD e mesmo protocolo |
| Superset | Atualizar para a 6.1 e manter opcional | A 3.1.1 não tinha mais suporte; a tela Explorar não depende dele |
| Versão | 3.0.0 no frontend e na API | Uma fonte por pacote, com teste de igualdade |
| Visual | Direção própria, em `DESIGN.md` | Ferramenta financeira densa, sem fundos e cartões decorativos |
| Limite por visitante | Identificador derivado do IP, só de cabeçalho confiável | Antes, todos dividiam a mesma cota |
| CI | Continua com disparo manual | Pedido do dono |

Pendentes do dono:

- Versões majors ainda não adotadas (Python 3.15, Node 25, TypeScript 7): cada uma pede validação própria. Não há PR do Dependabot aberto em 2026-12-27.
- F5: incluir a contribuição por categoria nas anomalias? Muda o contrato da API e as respostas gravadas.

## 10. Registro semanal

| Data | Auditoria | Mudanças (commits) | Métricas | Próximo foco |
| --- | --- | --- | --- | --- |
| 2026-10-23 | Documento inicial e baseline | — | ver seção 2 | O3/B1, B2, B3 |
| 2026-11-03 | Suíte completa em backend e frontend, e2e parcial; plano reconciliado com `4eaef32` e `eb63817` | `82b543f` fontes locais; `bd6c3c2` anomalias no aviso da demo; `9e7b4db` piso de cobertura; `f54b47c` CSV de variação | testes 15 → 39 backend e 471 frontend; cobertura backend 83,16%; prod sem vulnerabilidades; build sem rede de fontes | B15, B12 (mypy), B6 aguarda o dono |
| 2026-11-10 | Ruff, mypy, pytest com cobertura, `pip-audit`, lint, typecheck, Vitest com cobertura, build e audit; e2e não verificado; CI só sob demanda (não disparado); nenhuma feature (só B12 no objetivo ativo O5; demais itens aguardam o dono) | `9047381` mypy no backend e no CI | mypy 33 → 0 erros; cobertura backend 83,16% → 83,21%; dev audit 15 → 10 moderate (sem mudança de dependência do frontend) | B6 aguarda o dono; B15 depende da decisão sobre O6 |
| 2026-11-17 | Ruff, mypy, pytest com cobertura, `pip-audit`, lint, typecheck, Vitest com cobertura, build, audit e e2e com o Chrome do sistema; CI só sob demanda (não disparado); backlog sem item elegível (B6 e B14 aguardam o dono; B13 e B15 em objetivo monitorado) | `05f6087` `next` 16.4.6 (GHSA-mfr8-8qww-v76h); `cab1b5c` F5 parcial: valor esperado e excesso nas anomalias | testes frontend 471 → 472; cobertura frontend 76,38% → 76,42%; prod audit 1 → 0 moderate; dev audit 10 → 9 moderate | B6 e B14 aguardam o dono; F5 completa depende de decisão |
| 2026-11-24 | Ruff, mypy, pytest com cobertura, `pip-audit`, lint, typecheck, Vitest com cobertura, build, audit e e2e com o Chrome do sistema; CI só sob demanda (não disparado); backlog sem item elegível (B6/B14 aguardam o dono; B13/B15 em objetivo monitorado); nenhuma feature (F1 e o restante de F5 exigem endpoint novo e mudança no snapshot da demo, risco médio) | — | sem mudança: backend 39 testes, 83,21%; frontend 472 testes, 76,42%; prod audit 0; dev 9 moderate; e2e 23/27 (mesmas 4 falhas de favicon) | B6 e B14 aguardam o dono; decidir B15/O6 |
| 2026-12-01 | Ruff, mypy, pytest com cobertura, `pip-audit`, lint, typecheck, Vitest com cobertura, build, audit e e2e com o Chrome do sistema; CI só sob demanda (não disparado; runs do Dependabot `success`); backlog sem item elegível (B6/B14 aguardam o dono; B13/B15 em objetivo monitorado); nenhuma feature (F1 e o restante de F5 exigem endpoint novo e snapshot da demo) | `0e984f7` `cross-spawn` 7.1.2 (GHSA-ghv9-86vm-4v8m) | dev audit 1 critical + 9 moderate → 9 moderate; backend 39 testes, 83,21% → 83,27%; frontend 472 testes, 76,42%; prod audit 0; e2e 23/27 (mesmas 4 falhas de favicon) | PR #33 do Dependabot; B6 e B14 aguardam o dono |
| 2026-12-08 | Ruff, mypy, pytest com cobertura, `pip-audit`, lint, typecheck, Vitest com cobertura, build, audit e e2e com o Chrome do sistema; CI só sob demanda (não disparado; nenhum run novo); backlog sem item elegível (B6/B14 aguardam o dono; B13/B15 em objetivo monitorado); feature de risco baixo F6 | `61b5b35` CSV das anomalias (F6) | frontend 472 → 474 testes, 76,42% → 76,53% de linhas; backend 39 testes, 83,21%; prod audit 0; dev 9 moderate; e2e 23/27 (mesmas 4 falhas de favicon) | `next` 16.5.x após a release de 2026-12-15; PR #33; B6 e B14 aguardam o dono |
| 2026-12-15 | Ruff, mypy, pytest com cobertura, `pip-audit`, lint, typecheck, Vitest com cobertura, build, audit e e2e com o Chrome do sistema; CI só sob demanda (não disparado); backlog sem item elegível (B6/B14 aguardam o dono; B13/B15 em objetivo monitorado); nenhuma feature (F1 e o restante de F5 exigem endpoint novo e snapshot da demo, risco médio); patch de segurança do Next.js ainda não publicado; Vite transitivo em faixa critical fora do `npm audit` | `dabe38a` Vite transitivo 8.4.3 (B16) | sem piora: backend 39 testes, 83,21%; frontend 474 testes, 76,53%; prod audit 0; dev 9 moderate; e2e 23/27 (mesmas 4 falhas de favicon); Vite 8.3.5 → 8.4.3 | `next` 16.5.x corrigido assim que publicado; PR #33; B6 e B14 aguardam o dono |
| 2026-12-22 | Ruff, mypy, pytest com cobertura, `pip-audit`, lint, typecheck, Vitest com cobertura, build, audit e e2e com o Chrome do sistema; CI só sob demanda (não disparado); backlog sem outro item elegível (B6/B14 aguardam o dono; B13/B15 em objetivo monitorado); nenhuma feature (F1 e o restante de F5 exigem endpoint novo, risco médio) | `13ff9b7` Next.js 16.5.3 e `semver` corrigido (B17) | sem piora: backend 39 testes, 83,21%; frontend 474 testes, 76,53%; prod audit 1 → 0; dev 10 → 2 moderate; e2e 23/27 (mesmas 4 falhas de favicon) | B6 e B14 aguardam o dono; PR #33 |
| 2026-12-27 | Revisão de segurança, revisão de código por PR, suíte completa, e2e na demo local, na stack do Docker e na demo publicada, CI e CodeQL | PR 49 segurança; PR 50 Valkey, Superset, matriz e versão; PR 51 interface; demo publicada | backend 50 → 124 testes, 84% → 85%; frontend 474 → 575 testes, 77% → 84% de linhas; e2e 27 → 59; JavaScript total de `/dashboard` 234 → 159 KB | Importação de CSV e Excel |
| 2026-12-29 | Ruff, mypy, pytest com cobertura, `pip-audit`, lint, typecheck, Vitest com cobertura, build, audit e e2e com o Chrome do sistema; checks de `d3ee20e` verdes; todos os objetivos monitorados e backlog concluído; nenhuma feature (nenhuma aprovada; a importação de CSV e Excel indicada pelo dono ainda não tem item na seção 8) | — (só este documento) | sem piora: backend 122 testes (+2 pulados), 85,10%; frontend 575 testes, 84,66%; audit 0/0; e2e 59/59 | Registrar a importação de CSV e Excel como feature e aguardar aprovação |

## 11. Revisão de segurança de 27/12/2026

Todos os achados foram reproduzidos por teste antes da correção e corrigidos no PR 49.

| ID | Gravidade | Achado | Correção |
| --- | --- | --- | --- |
| SEG-001 | Alta | Uma data extrema na projeção da demo gerava uma resposta desproporcional | Datas e períodos limitados na API e na demo |
| SEG-002 | Média | Listas e textos longos geravam respostas de erro muito maiores que o pedido | Limite de itens e de tamanho; erro sem repetir a entrada |
| SEG-003 | Média | O corpo era lido por inteiro antes da conferência do limite | Leitura interrompida ao passar de 64 KB |
| SEG-004 | Média | Todos os visitantes dividiam um único limite de requisições | Limite por visitante no BFF, com teto para o gateway na API |
| SEG-005 | Média | Páginas sem CSP e sem outros cabeçalhos de segurança | CSP com nonce e demais cabeçalhos em todas as páginas |
| SEG-006 | Baixa | Datas e identificadores fora da faixa causavam erro 500 | Validação com resposta 422 |
| SEG-007 | Baixa | Chave de API com caracteres não ASCII causava erro 500 | Comparação segura, com resposta 401 |
| SEG-008 | Baixa | O identificador de requisição do cliente era aceito sem limite | Formato e tamanho restritos |
| SEG-009 | Baixa | Documentação da API e nome do ambiente visíveis em produção | Expostos só fora de produção |
| SEG-010 | Baixa | Respostas 401 e 403 da API chegavam ao visitante | O BFF responde indisponibilidade, sem detalhe interno |
| SEG-011 | Baixa | Valores recebidos eram gravados em log | Log sem o conteúdo da entrada |
| SEG-012 | Baixa | Lacunas na neutralização de fórmulas em CSV e na leitura de cenários salvos | Regra ampliada e validação do conteúdo salvo |

**Riscos aceitos:** o contador de limite fica na memória de cada instância; `style-src-attr 'unsafe-inline'` permanece para larguras calculadas nas tabelas. **Fora do escopo:** login, organizações e dados reais. A revisão reduz o risco conhecido e não garante ausência de falhas.
