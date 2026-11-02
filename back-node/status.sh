#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "==> Status dos Containers do Back-Node:"
docker compose ps

status_failed=0
if [[ -f .env ]]; then
  set -a; source .env; set +a
  echo ""
  echo "==> Healthchecks de Conectividade:"
  
  # Testa conexão com a API
  if curl -sf "http://localhost:${API_PORT:-8081}/actuator/health" >/dev/null 2>&1 || curl -sf "http://localhost:${API_PORT:-8081}/" >/dev/null 2>&1; then
    echo "  ✔ API Multi-Tenant:    ONLINE (Porta ${API_PORT:-8081})"
  else
    echo "  ✖ API Multi-Tenant:    OFFLINE ou sem resposta (Porta ${API_PORT:-8081})"
    status_failed=1
  fi

  # Testa conexão com Ollama
  if curl -sf "http://localhost:${OLLAMA_PORT:-11434}/api/tags" >/dev/null 2>&1; then
    echo "  ✔ Ollama Local LLM:    ONLINE (Porta ${OLLAMA_PORT:-11434})"
  else
    echo "  ▲ Ollama Local LLM:    INICIALIZANDO / STANDBY (Porta ${OLLAMA_PORT:-11434})"
  fi

  if curl -sf "http://127.0.0.1:${N8N_PORT:-5678}/healthz" >/dev/null 2>&1; then
    echo "  ✔ n8n (webhooks locais): ONLINE (http://127.0.0.1:${N8N_PORT:-5678})"
  else
    echo "  ▲ n8n (webhooks locais): INICIALIZANDO / OFFLINE"
  fi

  # Testa conexão com o Data-Node remoto (Elasticsearch / Postgres)
  if [[ -n "${ELASTICSEARCH_URL:-}" ]]; then
    if curl -sf -u "${ELASTICSEARCH_USERNAME}:${ELASTICSEARCH_PASSWORD}" "${ELASTICSEARCH_URL}/_cluster/health" >/dev/null 2>&1; then
      echo "  ✔ Link com Data-Node (ES): CONECTADO (${ELASTICSEARCH_URL})"
    else
      echo "  ✖ Link com Data-Node (ES): SEM CONEXÃO (${ELASTICSEARCH_URL})"
      status_failed=1
    fi
    echo ""
    python3 ../scripts/ollama-autoscaler.py --project back-node --status
  fi
fi

exit "$status_failed"
