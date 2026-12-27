# Camada de BI (opcional)

Apache Superset 6.1.0 sobre as mesmas tabelas da API. O produto funciona sem ele: a página `/bi` traz a exploração por dimensão e só incorpora um dashboard quando há um endereço configurado.

## Subir

1. Defina `SUPERSET_SECRET_KEY` (por exemplo, `openssl rand -hex 32`) e `SUPERSET_ADMIN_PASSWORD` no `.env` da raiz. Sem eles, o contêiner não inicia.
2. Rode `docker compose --profile bi up -d --build` e abra http://localhost:8088 com o usuário `admin`.

A imagem de [`Dockerfile`](Dockerfile) acrescenta o driver do PostgreSQL à imagem oficial. O primeiro início cria o banco de metadados no volume `superset_home`, o usuário administrador e a conexão `costintel`. A sessão dessa conexão é somente leitura, então o SQL Lab não altera os dados de custo.

## Montar os dashboards

1. Crie os datasets a partir das views `vw_costs_monthly` e `vw_waste_signals`.
2. Siga [`dashboard_blueprints.md`](dashboard_blueprints.md); [`queries.sql`](queries.sql) tem as consultas de partida.

## Incorporar em `/bi`

Defina `NEXT_PUBLIC_SUPERSET_EMBED_URL=http://localhost:8088/superset/dashboard/<id>/?standalone=1` no `.env` e refaça a imagem do frontend (`docker compose up -d --build frontend`). [`superset_config.py`](superset_config.py) só permite a incorporação a partir do endereço do frontend.

A pessoa precisa ter sessão aberta no Superset. Para uso corporativo, configure SSO e HTTPS antes de expor o serviço fora da máquina local.
