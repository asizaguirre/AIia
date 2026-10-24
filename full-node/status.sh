#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "==> Status dos Containers do Full-Node:"
docker compose ps

if [[ -f .env ]]; then
  source ./bin/load-env.sh
  load_full_node_env .env
  status_failed=0
  echo ""
  echo "==> Healthchecks dos Serviços:"

  # PostgreSQL
  if docker exec fn_postgres pg_isready -U "${POSTGRES_USER:-app_user}" -d "${POSTGRES_DB:-app_db}" >/dev/null 2>&1; then
    echo "  ✔ PostgreSQL 16 (Dados):        ONLINE (Porta ${POSTGRES_PORT:-5432})"
  else
    echo "  ✖ PostgreSQL 16:                OFFLINE"
    status_failed=1
  fi

  # Elasticsearch
  if curl -sf -u "elastic:${ELASTIC_PASSWORD}" "http://localhost:${ES_PORT:-9200}/_cluster/health" >/dev/null 2>&1; then
    echo "  ✔ Elasticsearch 8.x (RAG):       ONLINE (Porta ${ES_PORT:-9200})"
  else
    echo "  ✖ Elasticsearch 8.x:             OFFLINE"
    status_failed=1
  fi

  # Ollama
  if curl -sf "http://localhost:${OLLAMA_PORT:-11434}/api/tags" >/dev/null 2>&1; then
    echo "  ✔ Ollama LLM Runtime:           ONLINE (Porta ${OLLAMA_PORT:-11434})"
  else
    echo "  ▲ Ollama LLM Runtime:           STANDBY / INICIALIZANDO"
  fi

  # API
  if curl -sf "http://localhost:${API_PORT:-8080}/" >/dev/null 2>&1 || curl -sf "http://localhost:${API_PORT:-8080}/actuator/health" >/dev/null 2>&1; then
    echo "  ✔ API Multi-Tenant:             ONLINE (Porta ${API_PORT:-8080})"
  else
    echo "  ✖ API Multi-Tenant:             OFFLINE ou sem resposta"
    status_failed=1
  fi

  if curl -sf "http://127.0.0.1:${N8N_PORT:-5678}/healthz" >/dev/null 2>&1; then
    echo "  ✔ n8n (webhooks locais):        ONLINE (http://127.0.0.1:${N8N_PORT:-5678})"
  else
    echo "  ▲ n8n (webhooks locais):        INICIALIZANDO / OFFLINE"
  fi
  echo ""
  python3 ../scripts/ollama-autoscaler.py --project full-node --status
  exit "$status_failed"
else
  echo "  ✖ Full-Node ainda não configurado (execute ./install.sh)."
  exit 1
fi

# Estatísticas de GPU se presente
if command -v nvidia-smi >/dev/null 2>&1; then
  echo ""
  echo "==> Monitor de GPU NVIDIA (Host):"
  nvidia-smi --query-gpu=name,memory.used,memory.total,temperature.gpu,utilization.gpu --format=csv,noheader
fi
