#!/bin/bash
# First start: metadata database, admin user and the connection to the cost database.
set -euo pipefail

: "${SUPERSET_SECRET_KEY:?Defina SUPERSET_SECRET_KEY no .env}"
: "${SUPERSET_ADMIN_PASSWORD:?Defina SUPERSET_ADMIN_PASSWORD no .env}"

superset db upgrade
superset fab create-admin --username admin --firstname Cost --lastname Admin \
  --email admin@costintel.local --password "$SUPERSET_ADMIN_PASSWORD"
superset init
superset set-database-uri --database_name costintel --uri "$COSTINTEL_DATABASE_URI"

exec /app/docker/entrypoints/run-server.sh
