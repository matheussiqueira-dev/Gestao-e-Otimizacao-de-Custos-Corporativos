# The official image has no PostgreSQL driver since 4.1; add it and nothing else.
FROM apache/superset:6.1.0
USER root
RUN . /app/.venv/bin/activate && uv pip install --no-cache psycopg2-binary==2.9.13
COPY --chown=superset superset_config.py init.sh /app/costintel/
ENV SUPERSET_CONFIG_PATH=/app/costintel/superset_config.py
USER superset
CMD ["/bin/bash", "/app/costintel/init.sh"]
