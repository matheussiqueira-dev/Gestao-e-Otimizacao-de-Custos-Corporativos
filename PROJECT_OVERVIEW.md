# Cost Intelligence Platform: visão geral do projeto

> O que o sistema faz, como faz e como foi modernizado. Referência: versão 3.0.0, commit `c39d053`, 27/12/2026.
> Documentos irmãos: [ROADMAP_AND_SKILLS.md](ROADMAP_AND_SKILLS.md) (fases, ferramentas e próximos passos) e [MASTER_EVOLUTION_PLAN.md](MASTER_EVOLUTION_PLAN.md) (plano executivo e guias de implementação). Para instalar e rodar, veja o [README](README.md).

## 1. O que o produto resolve

A plataforma apoia CFOs, controllers e líderes de operação em quatro perguntas:

| Pergunta | Resposta no produto | Onde |
|---|---|---|
| Quanto gastamos, onde e com quê? | Custos por centro, projeto, categoria e mês, com comparação ao período anterior | `/dashboard` |
| Onde vamos fechar o ano? | Projeção de fechamento com faixa de 80% e comparação com o orçamento | `/dashboard` |
| Por que estamos fora do orçado? | Desvio decomposto por categoria e por mês, com narrativa gerada por regras | `/dashboard` |
| O que cortar para voltar ao orçado? | Simulação de cortes, comparação de cenários e meta de economia (*goal seek*) | `/simulacoes` |

O painel também traz a matriz de centro por mês, valores fora do padrão, oportunidades de corte e exportação em CSV. `/relatorio` monta o resumo executivo para impressão. `/bi` cruza o custo por duas dimensões e incorpora um painel do Apache Superset, quando configurado.

**Demonstração pública:** [cost-intelligence-platform-demo.vercel.app](https://cost-intelligence-platform-demo.vercel.app), sem login.

**Os dados são sintéticos.** O seed tem 5 centros de custo, 4 projetos, 8 categorias, 325 lançamentos e 120 linhas de orçamento. Duas anomalias foram plantadas de propósito, e a interface avisa isso no modo demonstração.

### Exemplo com os dados da demo

Com realizado até janeiro de 2026, a projeção de fechamento é de R$ 29,1 milhões, contra um orçamento anual de R$ 23,2 milhões (+25,8%). A faixa de 80% vai de R$ 24,3 a R$ 34,0 milhões. Os números estão fixados em [`api-responses.json`](frontend/tests/golden/api-responses.json).

## 2. Arquitetura

O repositório é um monorepo: um monólito modular em FastAPI e um frontend Next.js que também atua como *backend for frontend* (BFF).

```mermaid
flowchart LR
  B[Navegador] -->|"/api/v1/* na mesma origem"| G["BFF Next.js<br/>allowlist, limite de corpo"]
  G -->|"modo api: chave só no servidor"| A[FastAPI]
  G -->|"modo demo"| D["Motor em TypeScript<br/>dataset sintético"]
  A --> R[(Valkey: cache)]
  A --> P[(PostgreSQL 16)]
  S["Superset (opcional)"] --> P
```

### 2.1 Duas fontes de dados atrás do mesmo contrato

| Modo | Quem responde | Para que serve |
|---|---|---|
| `api` | FastAPI, PostgreSQL e Valkey | Execução completa, via Docker Compose |
| `demo` | Motor em TypeScript, no próprio servidor Next.js | Demonstração sem banco, cache ou API |

A escolha fica em [`data-source.ts`](frontend/lib/server/data-source.ts). A variável `COSTINTEL_DATA_SOURCE` decide. Sem ela, vale `api` quando `COSTINTEL_API_URL` existe e `demo` quando não existe. Para a interface, nada muda.

### 2.2 Camadas do backend

| Camada | Responsabilidade | Código |
|---|---|---|
| Rotas | Contrato HTTP, escopo exigido e chave de cache | [`backend/app/api`](backend/app/api) |
| Serviços | Regras de negócio, sem SQL nem HTTP | [`backend/app/services`](backend/app/services) |
| Repositório | SQL agregado, parametrizado e com ordem determinística | [`cost_repository.py`](backend/app/repositories/cost_repository.py) |
| Core | Configuração, cache, segurança, middlewares e observabilidade | [`backend/app/core`](backend/app/core) |
| Banco | Modelos, migrações Alembic e seed | [`entities.py`](backend/app/models/entities.py), [`migrations`](backend/migrations) |

Os serviços recebem o repositório pelo construtor. Por isso, os testes de regra usam um repositório falso e dispensam banco.

### 2.3 Organização do frontend

- `app/`: páginas e a rota do BFF.
- `features/`: código por domínio (`dashboard`, `simulations`, `budget`, `report`, `explore`, `home`), com a lógica pura separada dos componentes.
- `lib/server/`: gateway, proxy e motor de demonstração. Nada disso vai para o navegador.
- `components/`: gráficos, navegação e elementos comuns.

### 2.4 Caminho de uma requisição no modo `api`

1. O navegador chama `/api/v1/...` na própria origem.
2. O [gateway](frontend/lib/server/api-gateway.ts) aceita só 16 rotas, confere o método, limita as requisições por visitante e interrompe a leitura do corpo em 64 KB.
3. O [proxy](frontend/lib/server/backend-proxy.ts) anexa a chave da API, que existe apenas no servidor, e aplica timeout de 15 segundos.
4. A API valida a chave e o escopo da rota, por exemplo `analytics:read`.
5. O Valkey responde se houver cache. Se ele estiver fora do ar, a requisição segue para o banco.
6. O serviço calcula a resposta, e o Pydantic valida o formato.

## 3. Como os cálculos funcionam

| Recurso | Método | Limite conhecido |
|---|---|---|
| Desperdício | Crescimento de cada centro × categoria sobre o período anterior | Todo crescimento conta como candidato, mesmo o justificado |
| Anomalias | Z-score contra os 4 meses anteriores; por padrão, alerta a partir de 2 | Janela curta, sensível a séries com pouca variação |
| *Quick wins* | Pontuação por concentração do gasto (até 55), tendência (até 30) e volatilidade (até 15) | Os pesos são heurísticos |
| Projeção | Holt com tendência amortecida, ajustado por centro e somado | Sem sazonalidade, pois há cerca de 13 meses de histórico |
| Desvio por categoria | Orçamento do centro rateado pelo mix do período anterior | O orçamento por categoria é estimado, não cadastrado |
| Meta de economia | Corta primeiro o excesso de crescimento e depois distribui um percentual uniforme, com teto por item | Não considera contratos nem custos fixos |

Detalhes que afetam a leitura dos números:

- **Projeção bottom-up.** O total é sempre a soma dos centros. A faixa do total soma os limites de cada centro, o que a torna conservadora: supõe que todos erram para o mesmo lado.
- **Backtest.** O parâmetro `as_of` refaz a projeção como se estivéssemos em um mês passado. Com os dados até junho de 2025, o modelo projetou R$ 27,38 milhões para aquele ano, e o realizado foi R$ 27,94 milhões (erro de −2%). É um único teste sobre dados sintéticos, não uma medida geral de precisão.
- **Orçamento por centro.** Com filtro de projeto ou categoria, a comparação com o orçamento anual aparece como indisponível (`budget_comparable=false`).
- **Narrativa sem IA.** O texto do desvio sai de regras fixas em [`narrative.ts`](frontend/features/budget/narrative.ts). Cada frase pode ser rastreada até um número.

## 4. Como a demo se mantém fiel à API

O motor de demonstração reimplementa os serviços Python em TypeScript. O risco óbvio é as duas versões divergirem com o tempo. Três mecanismos evitam isso:

1. **Respostas gravadas.** Um [script](backend/scripts/demo_snapshot.py) registra 475 chamadas reais à API com PostgreSQL, sendo 444 de sucesso e 31 de erro. O Vitest exige do motor o mesmo resultado, número por número.
2. **Aritmética portada.** `sum`, `fsum`, `pstdev` e `round` do Python dão resultados diferentes dos equivalentes ingênuos em JavaScript. Em [`pymath.ts`](frontend/lib/server/demo/pymath.ts), eles foram portados bit a bit e são testados contra vetores gerados pelo CPython.
3. **Verificação na CI.** O job do backend gera de novo o dataset e as respostas. Se algo mudou sem atualizar a demo, ele falha.

O custo dessa escolha é manter cada regra em duas linguagens. A alternativa de longo prazo está no [plano de evolução](MASTER_EVOLUTION_PLAN.md#31-uma-única-definição-para-as-regras-analíticas).

## 5. Segurança e confiabilidade

| Controle | Implementação |
|---|---|
| Chave fora do navegador | O BFF injeta a chave no servidor |
| Autorização | API key com escopos: `costs:read`, `analytics:read`, `budgets:read` e `simulations:write` |
| Produção com padrão inseguro | A API se recusa a iniciar com `ENVIRONMENT=production` sem autenticação ou com a chave de desenvolvimento |
| Abuso | Limite por visitante no BFF e na API, com teto para o gateway; limites de período, lista, corpo e identificador. `X-Forwarded-For` só é aceito com ativação explícita |
| Navegador | CSP com nonce, `frame-ancestors`, `nosniff`, `Referrer-Policy` e `Permissions-Policy` em todas as páginas |
| Erros | Formato único com `request_id`; falhas internas não expõem detalhes |
| Documentação da API | `/docs` e o ambiente de execução não são expostos em produção |
| CSV | Textos que uma planilha executaria como fórmula são neutralizados |
| Contêineres | Usuário sem privilégios, healthchecks e portas publicadas só em `127.0.0.1` |
| Cadeia de suprimentos | `pip-audit`, `npm audit`, Trivy, CodeQL, Dependabot e detecção de segredos do GitHub |

**O que ainda não existe:** login de usuários, separação entre organizações, métricas operacionais e alertas. A API key identifica o frontend, não a pessoa. O sistema não deve receber dados reais de empresas antes disso.

## 6. Tecnologias da modernização

| Antes (até outubro de 2026) | Agora | O que motivou |
|---|---|---|
| Next.js 14.2 e React 18 | Next.js 16.5 e React 19 | Vulnerabilidades sem correção na linha usada |
| FastAPI 0.115 | FastAPI 0.162 | Avisos de segurança no Starlette |
| `schema.sql` escrito à mão | Alembic, com teste que acusa divergência entre modelos e migrações | Schema duplicado e sem histórico |
| Navegador chamando a API com chave pública | BFF na mesma origem | Chave visível no bundle |
| Demo dependente de banco e cache | Motor de demonstração em TypeScript | Permitir uma demo sem infraestrutura |
| Páginas de 664 e 750 linhas | Módulos por feature e hooks | Manutenção e testes |
| Frontend sem testes | Vitest, Playwright e axe | Nenhuma proteção contra regressão |
| Sem CI | GitHub Actions, com Ruff, mypy, Trivy e CodeQL | Qualidade dependia de execução manual |
| Redis 7 e Superset 3.1.1 | Valkey 9 e Superset 6.1 | Licença não aberta e versão sem suporte |
| Chart.js | Gráfico próprio em SVG e barras em tabela | Peso da página e acessibilidade |
| Fontes baixadas do Google no build | Fonte local via Fontsource | Build dependente de rede externa |
| Contêiner do frontend com `next dev` | Build *standalone* em múltiplos estágios | Imagem imprópria para produção |

## 7. Estado de qualidade

Resultado de 27/12/2026, na [CI do PR 51](https://github.com/matheussiqueira-dev/Gestao-e-Otimizacao-de-Custos-Corporativos/actions/runs/52177684977) e em execuções locais:

| Verificação | Resultado |
|---|---|
| Backend | 124 testes aprovados, incluindo migrações em PostgreSQL real; 85% de cobertura, com mínimo de 80% |
| Frontend | 575 testes aprovados; 84% de cobertura de linhas |
| Ponta a ponta | 59 de 59 no build local e na demonstração publicada; 56 de 56 na stack do Docker com PostgreSQL, antes dos 3 últimos testes |
| Lint e tipos | Ruff, mypy, ESLint e TypeScript sem erros |
| Dependências de produção | Nenhuma vulnerabilidade conhecida em `npm audit` e `pip-audit` |
| Imagens Docker | Backend e frontend aprovados no Trivy, sem falhas HIGH ou CRITICAL corrigíveis |
| CodeQL | Nenhum alerta aberto |
| Desempenho da demonstração | LCP de até 1,4 s e CLS de até 0,02 em 375, 768 e 1440 px, medidos em laboratório |
