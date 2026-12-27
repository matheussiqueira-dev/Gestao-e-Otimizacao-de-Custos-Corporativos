# Arquitetura Incremental

## Fase 1 - Fundação
- Monorepo com módulos: `backend`, `frontend`, `db`, `bi`.
- Definição de stack obrigatória.
- Padronização de variáveis de ambiente e Docker.

## Fase 2 - Dados
- Modelo relacional normalizado, versionado com Alembic em `backend/migrations`.
- Seeds sintéticos em `db/seeds/seed_data.sql`.
- Views analíticas para BI criadas pela migração baseline (`0001`).

## Fase 3 - Backend
- API FastAPI por camadas.
- Endpoints de agregação, simulação, desperdício e anomalias.
- Cache Valkey para consultas pesadas.

## Fase 4 - Frontend
- Painel com filtros na URL, projeção, causas do desvio e matriz de centro por mês.
- Simulações por meta de economia ou cortes manuais.
- Relatório para impressão e cruzamento de custos por duas dimensões.

## Fase 5 - BI
- Blueprint de dashboards no Superset.
- Queries de apoio e guia de embedding.

