# Plano mestre de evolução

> Resumo executivo, arquitetura de longo prazo, guias de implementação e código refatorado por domínio.
> Referência: commit `4d590b2`, 27/12/2026. Veja também [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) e [ROADMAP_AND_SKILLS.md](ROADMAP_AND_SKILLS.md).

## 1. Resumo executivo

O projeto era um protótipo bem estruturado, mas difícil de mostrar e arriscado de expor. Hoje é uma aplicação testada, com verificações de segurança e uma demonstração que dispensa banco de dados.

| Dimensão | Antes | Hoje |
|---|---|---|
| Decisão | Mostrava o passado e simulava cortes manuais | Projeta o fechamento, explica o desvio e propõe o plano de cortes |
| Segurança | Chave da API no navegador e dependências com falhas críticas | Chave só no servidor e nenhuma falha conhecida nas dependências de produção |
| Demonstração | Exigia Docker, PostgreSQL e Redis | Roda só com o frontend, com os mesmos números da API |
| Testes | 15 no backend e nenhum no frontend | 41 no backend, 474 no frontend e 27 de ponta a ponta |
| Entrega | Sem CI | Testes, tipos, auditoria, imagens Docker e análise estática |
| Banco | Script SQL único | Migrações versionadas e testadas |

**Ainda não é um produto pronto para dados reais.** Faltam login de usuários, isolamento entre organizações, importação de dados e operação monitorada. A seção 4 mostra como chegar lá.

### Prioridades recomendadas

1. **Fechar pendências curtas:** escopo das chaves de API, licença e revisão das dependências.
2. **Publicar a demonstração,** que já está tecnicamente pronta.
3. **Construir a importação de dados,** o passo que transforma a demo em produto.
4. **Adicionar login e organizações** antes de aceitar dados reais.

## 2. Princípios que guiam a evolução

- **Manter o monólito modular.** O volume e a equipe não justificam microsserviços.
- **Falhar cedo.** Configuração insegura impede a aplicação de iniciar.
- **Degradar com clareza.** Sem cache, a API continua. Sem API, a interface explica o problema.
- **Números rastreáveis.** Toda recomendação leva aos dados que a geraram.
- **Custo zero.** Ferramentas open source ou gratuitas de forma permanente.

## 3. Arquitetura de longo prazo

### 3.1 Uma única definição para as regras analíticas

**Problema.** Cada regra existe em Python e em TypeScript. Os testes de paridade evitam divergência, mas não evitam o trabalho dobrado.

**Proposta.** Escrever as agregações em SQL e executá-las com DuckDB nos dois lados: no servidor e, na demo, via WebAssembly.

| Opção | Vantagem | Custo |
|---|---|---|
| Manter as duas versões | Já funciona e está testada | Cada regra é escrita duas vezes |
| DuckDB com SQL compartilhado | Uma definição para agregações | Novo motor, download maior e nova validação numérica |
| Demo chamando a API real | Nenhuma duplicação | Exige hospedar API e banco |

**Recomendação.** Manter como está até surgir uma terceira grande feature analítica. Antes de migrar, fazer um teste com o ranking de desperdício e comparar com as respostas gravadas. A projeção e a meta de economia são algoritmos iterativos e provavelmente continuariam em código.

### 3.2 Valores monetários exatos

**Problema.** O banco guarda `Numeric(14,2)`, mas o repositório converte os valores para `float` em 10 pontos. O arredondamento na saída contém o erro na escala atual, mas isso não é adequado para conciliação contábil.

**Proposta.** Manter `Decimal` do banco até o JSON em somas e diferenças, e usar `float` apenas em estatística, como z-score e projeção.

**Cuidado.** A mudança atinge serviços, contratos e respostas gravadas. Vale fazê-la junto com a importação de dados, quando os valores passam a ser reais.

### 3.3 Limite de requisições por usuário

**Problema.** O contador fica na memória do processo e usa o IP. Como as chamadas passam pelo BFF, a API enxerga todos os usuários com o mesmo endereço. Com mais de um processo, cada um conta separado.

**Proposta.** Contar por usuário autenticado, com o estado no Redis ou Valkey. Depende do login (4.6).

### 3.4 Processamento em segundo plano

Importações grandes e alertas não devem prender uma requisição. O caminho mais simples é uma tabela de tarefas no PostgreSQL, consumida por um processo separado com `SELECT ... FOR UPDATE SKIP LOCKED`. Isso evita um novo serviço de filas enquanto o volume for baixo.

### 3.5 Visão de destino

```mermaid
flowchart LR
  U[Usuário] --> W["Next.js<br/>sessão e BFF"]
  W --> A["FastAPI<br/>autorização por organização"]
  A --> P[(PostgreSQL)]
  A --> C[(Cache e limites)]
  A -->|registra tarefa| P
  K["Worker<br/>importação e alertas"] --> P
  K --> N[Webhook ou e-mail]
  A -.-> O[Métricas e traces]
  K -.-> O
```

## 4. Guias de implementação

> O código desta seção é **proposta**, ainda não implementada. O código que já existe está na seção 5.

### 4.1 Publicar a demonstração

**Objetivo:** um link público, sem banco e sem custo.

1. Criar um projeto de hospedagem com a raiz em `frontend/`.
2. Definir `COSTINTEL_DATA_SOURCE=demo` e `NEXT_PUBLIC_SITE_URL` com o endereço final, antes do build.
3. Não cadastrar `COSTINTEL_API_URL` nem `COSTINTEL_API_KEY`.
4. Rodar a CI e publicar.

O plano Hobby da Vercel é [gratuito](https://vercel.com/docs/plans/hobby). Confira os termos de uso antes de qualquer finalidade comercial.

**Aceite:** aviso de dados sintéticos visível, filtros e simulações funcionando e cabeçalho `X-Data-Source: demo` nas respostas.

### 4.2 Importar dados em CSV e Excel

**Objetivo:** carregar realizado e orçado com validação, sem gravar dados parciais.

1. Criar as tabelas `import_batches` (arquivo, hash, status, autor) e `import_errors` (linha, coluna, motivo).
2. Criar `POST /api/v1/imports` com um novo escopo, `imports:write`, e limite de tamanho próprio. O limite atual do BFF é de 64 KB.
3. Ler o arquivo com o módulo `csv` ou `openpyxl` (MIT), em modo somente leitura.
4. Validar cada linha com Pydantic e devolver uma prévia com os erros.
5. Gravar tudo em uma única transação, somente após a confirmação.
6. Mudar a versão das chaves de cache, para o dashboard não mostrar dados antigos.

```python
class CostRow(BaseModel):
    cost_center_code: str = Field(min_length=1, max_length=32)
    project_code: str = Field(min_length=1, max_length=32)
    category_code: str = Field(min_length=1, max_length=32)
    reference_date: date
    amount: Decimal = Field(ge=0, max_digits=14, decimal_places=2)
```

**Riscos:** arquivo repetido (barrar pelo hash), formatos brasileiros de data e número (declarar o formato, sem adivinhar) e arquivos Excel maliciosos (limitar tamanho descompactado e número de linhas).

**Extensão:** mapear colunas do [FOCUS](https://focus.finops.org/focus-specification/), padrão aberto para custos de nuvem.

**Aceite:** arquivo com uma linha inválida não altera o banco; arquivo reenviado é recusado; os totais importados batem com os do arquivo.

### 4.3 Matriz de centro × mês

**Objetivo:** mostrar de relance em que mês cada centro estourou.

1. O repositório já tem as consultas `get_monthly_center_totals` e `get_monthly_center_budget`.
2. Criar `GET /budgets/matrix` com o escopo `budgets:read`, cruzando as duas.
3. Portar a regra para o motor de demonstração e regenerar as respostas gravadas.
4. Exibir como tabela real, com o valor em cada célula. A cor só reforça a informação.

**Aceite:** a soma das células é igual ao total de `/budgets/variance` no mesmo período.

### 4.4 Alertas de orçamento e anomalia

**Objetivo:** avisar antes do estouro, sem repetir o mesmo aviso.

1. Criar `alert_rules` (tipo, limite, destino) e `alert_events`, com chave única por regra, centro e mês.
2. Avaliar as regras em um comando agendado, por exemplo `python -m app.jobs.alerts`, reutilizando `ForecastService` e `AnalyticsService`.
3. Enviar por webhook ou SMTP, com novas tentativas e limite.

```python
inserted = db.execute(
    insert(AlertEvent)
    .values(rule_id=rule.id, cost_center_id=center_id, month=month)
    .on_conflict_do_nothing()
    .returning(AlertEvent.id)
).scalar_one_or_none()
if inserted is not None:
    enqueue_notification(inserted)
```

**Risco:** um webhook com URL livre permite alcançar a rede interna (SSRF). Aceite apenas HTTPS e domínios autorizados, e bloqueie endereços privados.

**Aceite:** executar o comando duas vezes gera um único aviso.

### 4.5 Relatório executivo em PDF

**Objetivo:** um documento de uma ou duas páginas para reunião.

1. Criar a página `/relatorio`, com os mesmos filtros na URL.
2. Usar CSS de impressão (`@media print`) e o botão "Imprimir" do navegador, sem dependência nova.
3. Incluir período, filtros, data de geração e a origem dos dados.

A geração automática no servidor, com Playwright, só compensa quando houver envio agendado.

**Aceite:** o PDF tem os mesmos números do dashboard e nenhum gráfico cortado.

### 4.6 Login, papéis e organizações

**Objetivo:** saber quem acessa e isolar os dados de cada empresa. É pré-requisito para dados reais.

1. Usar um provedor OIDC mantido, como o Keycloak (Apache-2.0), em vez de criar autenticação própria.
2. Guardar a sessão em cookie `HttpOnly`, `Secure` e `SameSite`, tratada pelo BFF.
3. Adicionar `organization_id` a todas as tabelas de negócio, por migração.
4. Obter a organização a partir da sessão validada, **nunca** de um parâmetro da requisição.
5. Aplicar o filtro no repositório e reforçá-lo com *Row Level Security* no PostgreSQL.
6. Incluir a organização nas chaves de cache.

```sql
ALTER TABLE cost_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE cost_entries FORCE ROW LEVEL SECURITY;
CREATE POLICY cost_entries_by_org ON cost_entries
  USING (organization_id = current_setting('app.organization_id')::bigint)
  WITH CHECK (organization_id = current_setting('app.organization_id')::bigint);
```

O valor deve ser definido com `SET LOCAL` a cada transação, porque as conexões são reaproveitadas. O usuário do banco não pode ser superusuário nem ter `BYPASSRLS`.

**Aceite:** um usuário da organização A recebe 404 ou lista vazia para dados da B em consultas, exportações, simulações e cache.

### 4.7 Cenários compartilhados

**Objetivo:** tirar os cenários do `localStorage` e permitir colaboração.

1. Criar `scenarios`, com autor, organização, período, cortes e versão.
2. Expor criação, leitura, edição e exclusão, com autorização por registro.
3. Usar a versão para detectar edição simultânea e responder 409.
4. Oferecer a importação dos cenários locais no primeiro acesso.

**Depende de:** login (4.6).

### 4.8 Métricas e rastreamento

**Objetivo:** descobrir lentidão e erros antes do usuário.

1. Instrumentar FastAPI e SQLAlchemy com OpenTelemetry (Apache-2.0).
2. Levar o `request_id`, que já existe, para logs e traces.
3. Medir latência por rota, taxa de erros e acertos de cache.
4. Expor as métricas apenas na rede interna.

Metas iniciais, a ajustar com uso real: 95% das leituras em até 500 ms e menos de 1% de respostas 5xx.

## 5. Código refatorado por domínio

> Trechos reais do repositório, alguns abreviados. Reticências (`...`) indicam cortes.

### 5.1 Segurança: a chave saiu do navegador

**Antes.** O prefixo `NEXT_PUBLIC_` embutia a chave no JavaScript enviado a qualquer visitante:

```ts
const PUBLIC_API_KEY = process.env.NEXT_PUBLIC_API_KEY;
// ...
...(PUBLIC_API_KEY ? { "X-API-Key": PUBLIC_API_KEY } : {}),
```

**Depois.** O navegador chama a própria origem, e o [proxy](frontend/lib/server/backend-proxy.ts) anexa a chave no servidor:

```ts
const headers = new Headers({ Accept: "application/json" });
const apiKey = process.env.COSTINTEL_API_KEY;
if (apiKey) {
  headers.set(process.env.COSTINTEL_API_KEY_HEADER ?? "X-API-Key", apiKey);
}
```

O [gateway](frontend/lib/server/api-gateway.ts) só encaminha rotas conhecidas:

```ts
const allowedMethod = resolveAllowedMethod(pathSegments);
if (!allowedMethod) {
  return errorResponse(404, "Recurso não encontrado.", "not_found");
}
```

### 5.2 Configuração: produção insegura não inicia

Em [`config.py`](backend/app/core/config.py):

```python
if self.environment.lower() != "production":
    return self
if not self.auth_enabled:
    raise ValueError("AUTH_ENABLED must be true when ENVIRONMENT=production")
# Mirrors ApiKeyAuthorizer: API_KEYS_JSON, when set, replaces API_KEY_VALUE.
uses_dev_key = DEV_API_KEY in self.api_keys_json if self.api_keys_json else self.api_key_value == DEV_API_KEY
if uses_dev_key:
    raise ValueError("The development API key must not be used when ENVIRONMENT=production")
```

**Próximo ajuste.** Hoje, uma chave declarada em `API_KEYS_JSON` sem escopos recebe acesso total. O padrão deveria ser negar, com erro na inicialização.

### 5.3 Orçamento: totais corretos

**Antes.** Os totais eram somados depois do corte da lista. Pedir os 5 maiores desvios mudava o orçamento total exibido:

```python
if top_n is not None:
    items = items[:top_n]

total_planned = round(sum(item.planned_amount for item in items), 2)
```

**Depois**, em [`budget_service.py`](backend/app/services/budget_service.py). Os totais usam todas as linhas, e o filtro só define o que é listado:

```python
total_planned = round(sum(item.planned_amount for item in all_items), 2)
total_actual = round(sum(item.actual_amount for item in all_items), 2)
total_variance = round(total_actual - total_planned, 2)

items = [item for item in all_items if include_on_track or item.status != "on_track"]
```

### 5.4 Cache: indisponibilidade não derruba a API

Em [`cache.py`](backend/app/core/cache.py), timeouts curtos impedem que um Redis fora do ar trave as requisições:

```python
redis.Redis.from_url(
    settings.redis_url,
    decode_responses=True,
    socket_connect_timeout=settings.cache_socket_timeout_seconds,
    socket_timeout=settings.cache_socket_timeout_seconds,
)
```

A versão da aplicação entrou na chave, então uma versão nova não lê respostas da anterior:

```python
return f"v{get_settings().app_version}:{prefix}:{digest}"
```

### 5.5 Banco: migração com adoção de bancos antigos

Em [`migrate.py`](backend/app/db/migrate.py), bancos criados pelo script antigo são reconhecidos e marcados, sem recriar tabelas:

```python
if "alembic_version" not in tables and "cost_centers" in tables:
    logger.info("Legacy schema detected; stamping baseline revision %s.", BASELINE_REVISION)
    command.stamp(config, BASELINE_REVISION)
command.upgrade(config, "head")
```

### 5.6 Projeção: modelo simples e reproduzível

Em [`forecasting.py`](backend/app/services/forecasting.py), a tendência perde força a cada mês, o que evita extrapolar uma alta recente para sempre:

```python
damping = 0.0
power = 1.0
for _ in range(horizon):
    power *= model.phi
    damping += power
point = max(0.0, model.level + damping * model.trend)
half_width = Z_80 * model.sigma * math.sqrt(horizon)
return point, max(0.0, point - half_width), point + half_width
```

Os parâmetros saem de uma grade fixa, sem aleatoriedade. O mesmo dado gera sempre a mesma projeção.

### 5.7 Meta de economia: menor impacto primeiro

Em [`goal_seek_service.py`](backend/app/services/goal_seek_service.py), a primeira etapa remove o crescimento acima do período anterior:

```python
for bucket in sorted(candidates, key=lambda item: min(item.growth, item.cap), reverse=True):
    if remaining <= 0:
        break
    take = min(min(bucket.growth, bucket.cap), remaining)
    bucket.growth_cut = take
    remaining -= take
```

A segunda distribui o restante em um percentual uniforme. Quem atinge o teto sai da conta, e a diferença é redistribuída:

```python
share = remaining / pool
if share * bucket.baseline <= capacity:
    for other in pool_items[index:]:
        other.proportional_cut = share * other.baseline
    remaining = 0.0
    break
bucket.proportional_cut = capacity
remaining -= capacity
pool -= bucket.baseline
```

Se a meta for inviável, a resposta informa o máximo possível e quanto falta.

### 5.8 Frontend: respostas antigas não vencem as novas

**Antes**, trocar de filtro rapidamente podia deixar na tela o resultado do filtro anterior. **Depois**, em [`use-dashboard-data.ts`](frontend/features/dashboard/use-dashboard-data.ts), cada mudança cancela as requisições pendentes:

```ts
const controller = new AbortController();
loadDashboardData(filters, { signal: controller.signal })
  .then((data) => setResult({ key, data, error: null }))
  .catch((error: unknown) => {
    if (controller.signal.aborted || isAbortError(error)) {
      return;
    }
    // ...
  });
return () => controller.abort();
```

### 5.9 Demonstração: paridade verificada

Em [`demo-engine.test.ts`](frontend/tests/demo-engine.test.ts), cada resposta gravada da API vira um teste:

```ts
const response = handleDemoRequest(method, path.slice(1), toSearchParams(query), /* ... */);
const payload = await response.json();

expect(response.status).toBe(goldenCase.status);
// ...
expect(payload).toEqual(goldenCase.body);
```

Não há margem de tolerância: qualquer diferença numérica reprova a CI.

### 5.10 Exportação: planilhas sem fórmulas injetadas

Em [`csv.ts`](frontend/features/simulations/csv.ts), um nome cadastrado como `=HYPERLINK(...)` é tratado como texto:

```ts
const FORMULA_TRIGGERS = /^[=+\-@\t\r]/;

export function escapeCsvCell(value: string | number): string {
  let text = String(value);
  if (typeof value === "string" && FORMULA_TRIGGERS.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
}
```

## 6. Riscos e respostas

| Risco | Impacto | Resposta |
|---|---|---|
| Regras em duas linguagens | Desenvolvimento mais lento | Paridade na CI; reavaliar com DuckDB (3.1) |
| CI manual | Uma regressão pode chegar à `main` | Disparar antes de cada merge; rever a política |
| Dados reais sem isolamento | Vazamento entre empresas | Bloquear até concluir 4.6 |
| Projeção com pouco histórico | Decisão baseada em faixa larga | Exibir a faixa e o backtest; sazonalidade só com 24 meses ou mais |
| Dependências desatualizadas | Novas vulnerabilidades | Dependabot, auditorias e Trivy |
| Repositório sem licença | Reuso indefinido | Escolher uma licença |

## 7. Como medir o progresso

| Indicador | Hoje | Meta |
|---|---|---|
| Vulnerabilidades altas ou críticas corrigíveis | 0, com o PR 41 | 0 |
| Cobertura do backend | 83% | Manter em 80% ou mais |
| Testes de ponta a ponta | 27 de 27 | 100% aprovados |
| Diferenças entre demo e API | 0 em 431 casos | 0 |
| Demonstração pública | Não publicada | No ar |
| Importação de dados | Inexistente | Arquivo de exemplo carregado e conferido |
| Conversões de dinheiro para `float` no repositório | 10 | 0, salvo em estatística |
