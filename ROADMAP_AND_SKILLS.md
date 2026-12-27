# Roadmap, ferramentas e próximos passos

> O que foi feito em cada fase, com quais ferramentas, e o que vem depois.
> Referência: versão 3.0.0, commit `c39d053`, 27/12/2026. Contexto técnico em [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md); guias de implementação em [MASTER_EVOLUTION_PLAN.md](MASTER_EVOLUTION_PLAN.md).

**Regra de custo:** toda biblioteca, ferramenta ou integração precisa ser open source ou gratuita de forma permanente, sem período de teste, cartão ou créditos pagos.

## 1. Linha do tempo

| Fase | Período | Resultado | Referência |
|---|---|---|---|
| Base original | Fev. a out. de 2026 | API em camadas, dashboard e simulador | 10 commits, até `fd83b56` |
| 1. Diagnóstico | Out. de 2026 | Relatório com riscos e plano, sem mudança de código | - |
| 2. Auditoria e refatoração | Out. de 2026 | Segurança, atualização da stack, demo e CI | [PR 5](https://github.com/matheussiqueira-dev/Gestao-e-Otimizacao-de-Custos-Corporativos/pull/5) |
| 3. Mercado e features | Out. de 2026 | Projeção, explicação de desvios, meta de economia e filtros | [PR 6](https://github.com/matheussiqueira-dev/Gestao-e-Otimizacao-de-Custos-Corporativos/pull/6) |
| Manutenção | Nov. e dez. de 2026 | mypy, fontes locais, CSV e correções de segurança | [`docs/EVOLUTION.md`](docs/EVOLUTION.md) |
| 4. Documentação | Dez. de 2026 | Repositório público, code scanning ativo e estes três documentos | - |
| 5. Segurança, interface e demonstração | Dez. de 2026 | Entrada limitada, Valkey, Superset 6.1, matriz, relatório, interface refeita e demo pública | [PR 49](https://github.com/matheussiqueira-dev/Gestao-e-Otimizacao-de-Custos-Corporativos/pull/49), [PR 50](https://github.com/matheussiqueira-dev/Gestao-e-Otimizacao-de-Custos-Corporativos/pull/50) e [PR 51](https://github.com/matheussiqueira-dev/Gestao-e-Otimizacao-de-Custos-Corporativos/pull/51) |

## 2. O que foi feito em cada fase

### Fase 1: diagnóstico

O projeto funcionava, mas com três problemas sérios: dependências com vulnerabilidades críticas, trabalho ainda sem commit e nenhuma forma de mostrar o produto sem Docker, PostgreSQL e Redis.

**Técnicas:** leitura do código e do histórico Git; execução de testes, lint, tipos e build; consulta de vulnerabilidades na base OSV e no `npm audit`.

### Fase 2: auditoria e refatoração

| Frente | Entrega |
|---|---|
| Segurança | BFF com a chave só no servidor, recusa de padrões inseguros em produção, portas locais e contêineres sem privilégios |
| Atualização | Next.js 14 → 16, React 18 → 19 e FastAPI com Starlette 1.x |
| Banco | Alembic no lugar do `schema.sql`, com adoção automática de bancos antigos |
| Frontend | Páginas de 664 e 750 linhas divididas em módulos por feature |
| Demonstração | Motor em TypeScript com paridade testada contra a API |
| Correções | Totais do orçamento, disputa entre filtros, ordem instável do ranking, cache sem versão e fórmulas em CSV |
| Entrega | Primeira CI do projeto: backend, frontend e Docker |

**Técnicas:** guia oficial e skill de migração do Next.js; testes de paridade com respostas gravadas; Playwright e axe; validação visual no navegador; stack completa em Docker.

### Fase 3: mercado, features e ecossistema

A pesquisa comparou ferramentas de FP&A e gestão de gastos (Cube, Pigment, Vena, Workday Adaptive) com projetos abertos de FinOps (OpenCost, OptScale, OpenOps, Komiser). A oportunidade encontrada foi o planejamento com meta de economia, pouco atendido pelas opções abertas analisadas.

| Feature | Pergunta que responde |
|---|---|
| Projeção de fechamento | Onde vamos fechar o ano? |
| Explicação de desvios | Por que estamos fora do orçado? |
| Meta de economia (*goal seek*) | O que cortar para voltar ao orçado? |
| Filtros em todos os painéis | E se eu olhar só para este centro, projeto ou categoria? |

A fase também incluiu Ruff, Dependabot, CodeQL e Trivy.

**Técnicas:** pesquisa na web, com alegações de fornecedores tratadas como não comprovadas; Holt amortecido com busca em grade; distribuição por *water-filling*; testes de mutação para provar que a suíte de paridade detecta desvios.

### Manutenção após a Fase 3

- mypy sem erros e cobertura mínima de 80% no backend.
- Fontes locais, para o build não depender da rede.
- Valor esperado e excesso em cada anomalia, com exportação em CSV.
- Correções de segurança em Next.js, Vite, `cross-spawn` e `semver`.
- CI e CodeQL só com disparo manual, para poupar minutos do plano gratuito.

### Fase 4: publicação e documentação

- Varredura do histórico em busca de credenciais antes da publicação. Só havia valores de exemplo.
- Repositório público, com code scanning, detecção de segredos e bloqueio de push com segredos.
- CodeQL sem alertas abertos: os 6 iniciais eram falsos positivos e foram dispensados com justificativa.
- Correção de uma falha HIGH do BusyBox na imagem do frontend, encontrada pelo Trivy.
- API keys sem escopo passam a ser recusadas na inicialização. Antes, recebiam acesso total.
- Licença MIT.
- Estes três documentos, conferidos contra o código e a CI.

### Fase 5: segurança, interface e demonstração

- Doze achados de segurança confirmados por teste e corrigidos. A lista está em [`docs/EVOLUTION.md`](docs/EVOLUTION.md#11-revisão-de-segurança-de-27122026).
- Redis trocado por Valkey e Superset atualizado para a 6.1, validados na stack do Docker.
- Matriz de centro por mês, relatório para impressão e cruzamento de custo por duas dimensões.
- Interface refeita em todas as telas, conforme o [DESIGN.md](DESIGN.md).
- [Demonstração pública](https://cost-intelligence-platform-demo.vercel.app) na Vercel, no plano Hobby.

![Painel e simulações, antes e depois](docs/images/antes-e-depois.png)

**Técnicas:** teste que falha antes de cada correção; revisão de código por PR; axe, teclado, zoom e impressão no Playwright; totais recalculados fora da aplicação.

## 3. Ferramentas e bibliotecas

### 3.1 Ferramentas de trabalho

| Categoria | Ferramenta | Uso |
|---|---|---|
| Assistente | Claude Code | Análise, implementação, testes e documentação, com decisões do autor |
| Skill | `vercel:next-upgrade` | Migração do Next.js 14 para o 16 |
| Skill | [anti-slop](https://github.com/miqdadbadjuber/anti-slop) (MIT) | Revisão de interface e texto; uso local, fora do repositório |
| Hospedagem | Vercel, plano Hobby | Demonstração pública, uso pessoal e não comercial |
| Navegador integrado | Painel do Claude | Validação visual, responsividade e rede |
| Repositório | Git e GitHub CLI | Branches, PRs, CI e configurações |
| Ambiente | Docker Compose | PostgreSQL, Valkey e stack completa |

### 3.2 Bibliotecas do produto

| Área | Biblioteca | Licença |
|---|---|---|
| API | FastAPI, Alembic, SQLAlchemy, pydantic-settings, redis-py | MIT |
| Servidor | Uvicorn | BSD-3-Clause |
| PostgreSQL | Psycopg 3 | LGPL-3.0 |
| Datas | python-dateutil | Apache-2.0 ou BSD |
| Web | Next.js, React | MIT |
| Fonte | IBM Plex Sans, via Fontsource | OFL-1.1 |

### 3.3 Qualidade e segurança

| Área | Ferramenta | Licença ou condição |
|---|---|---|
| Testes | pytest, pytest-cov, Vitest | MIT |
| Ponta a ponta | Playwright | Apache-2.0 |
| Acessibilidade | axe-core para Playwright | MPL-2.0 |
| Lint e tipos | Ruff, mypy, ESLint | MIT |
| Linguagem | TypeScript | Apache-2.0 |
| Vulnerabilidades | Trivy, pip-audit, `npm audit` | Gratuitos |
| Análise estática | CodeQL | Gratuito em repositórios públicos |
| CI | GitHub Actions | Gratuito em repositórios públicos, nos runners padrão |

### 3.4 Serviços em contêiner

| Serviço | Licença | Observação |
|---|---|---|
| PostgreSQL 16 | PostgreSQL License | - |
| Superset 6.1 (opcional) | Apache-2.0 | - |
| Valkey 9 | BSD-3-Clause | Substituiu o Redis, cuja licença mudou na 7.4 |

## 4. Próximos passos

A ordem considera risco, valor e dependências. Esforço: **P** até um dia, **M** alguns dias, **G** mais de uma semana. São estimativas para uma pessoa.

### Da demonstração ao produto

| # | Item | Esforço | Guia |
|---|---|---|---|
| 1 | Importar CSV e Excel | G | [4.2](MASTER_EVOLUTION_PLAN.md#42-importar-dados-em-csv-e-excel) |
| 2 | Alertas de orçamento e anomalia | M | [4.4](MASTER_EVOLUTION_PLAN.md#44-alertas-de-orçamento-e-anomalia) |

A CI continua com disparo manual, por decisão registrada em `docs/EVOLUTION.md`.

### Mais adiante: uso corporativo

| # | Item | Esforço | Guia |
|---|---|---|---|
| 3 | Login, papéis e organizações | G | [4.6](MASTER_EVOLUTION_PLAN.md#46-login-papéis-e-organizações) |
| 4 | Cenários compartilhados no servidor | M | [4.7](MASTER_EVOLUTION_PLAN.md#47-cenários-compartilhados) |
| 5 | Métricas e rastreamento | M | [4.8](MASTER_EVOLUTION_PLAN.md#48-métricas-e-rastreamento) |
| 6 | Definição única das regras analíticas | G | [3.1](MASTER_EVOLUTION_PLAN.md#31-uma-única-definição-para-as-regras-analíticas) |

O login (3) precisa vir antes dos cenários compartilhados (4) e de qualquer dado real.

## 5. Critérios para aceitar uma mudança

1. A ferramenta é gratuita de forma permanente, com a condição conferida em fonte oficial.
2. Regra de cálculo alterada na API também muda na demonstração, com as respostas gravadas atualizadas.
3. Mudança de schema entra como migração Alembic.
4. Todo endpoint novo declara um escopo e entra na allowlist do BFF somente se a interface o usar.
5. Testes cobrem o que deve funcionar e o que deve ser negado.
6. A CI é executada antes do merge, enquanto o disparo for manual.
