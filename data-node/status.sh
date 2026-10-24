#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [[ -f .env ]]; then
  set -a; source .env; set +a
  status_failed=0
  echo "==> Status dos Containers do Data-Node:"
  docker compose ps
  echo ""
  echo "==> Healthchecks dos Motores de Dados:"
  if docker exec data_node_postgres pg_isready -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" >/dev/null 2>&1; then
    echo "  ✔ PostgreSQL 16 (Fonte da Verdade): ONLINE (Porta ${POSTGRES_PORT:-5432})"
  else
    echo "  ✖ PostgreSQL 16: OFFLINE"
    status_failed=1
  fi

  if curl -sf -u "elastic:${ELASTIC_PASSWORD}" "http://localhost:${ES_PORT:-9200}/_cluster/health" >/dev/null 2>&1; then
    echo "  ✔ Elasticsearch 8.x (RAG kNN):       ONLINE (Porta ${ES_PORT:-9200})"
  else
    echo "  ✖ Elasticsearch 8.x:               OFFLINE"
    status_failed=1
  fi
  exit "$status_failed"
else
  echo "==> Status dos Containers do Data-Node:"
  echo "  ▲ Nó ainda não configurado (execute ./install.sh para gerar o .env e inicializar)."
  exit 1
fi
