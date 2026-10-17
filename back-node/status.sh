#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "==> Status dos Containers do Back-Node:"
docker compose ps

if [[ -f .env ]]; then
  set -a; source .env; set +a
  echo ""
  echo "==> Healthchecks de Conectividade:"
  
  # Testa conexão com a API
  if curl -sf "http://localhost:${API_PORT:-8080}/actuator/health" >/dev/null 2>&1 || curl -sf "http://localhost:${API_PORT:-8080}/" >/dev/null 2>&1; then
    echo "  ✔ API Multi-Tenant:    ONLINE (Porta ${API_PORT:-8080})"
  else
    echo "  ▲ API Multi-Tenant:    INICIALIZANDO OU AGUARDANDO REQUISIÇÕES (Porta ${API_PORT:-8080})"
  fi

  # Testa conexão com Ollama
  if curl -sf "http://localhost:${OLLAMA_PORT:-11434}/api/tags" >/dev/null 2>&1; then
    echo "  ✔ Ollama Local LLM:    ONLINE (Porta ${OLLAMA_PORT:-11434})"
  else
    echo "  ▲ Ollama Local LLM:    INICIALIZANDO / STANDBY (Porta ${OLLAMA_PORT:-11434})"
  fi

  # Testa conexão com o Data-Node remoto (Elasticsearch / Postgres)
  if [[ -n "${ELASTICSEARCH_URL:-}" ]]; then
    if curl -sf -u "${ELASTICSEARCH_USERNAME}:${ELASTICSEARCH_PASSWORD}" "${ELASTICSEARCH_URL}/_cluster/health" >/dev/null 2>&1; then
      echo "  ✔ Link com Data-Node (ES): CONECTADO (${ELASTICSEARCH_URL})"
    else
      echo "  ▲ Link com Data-Node (ES): AGUARDANDO CONEXÃO"
    fi
  fi
fi

# Tenants Registrados
if [[ -f ./config/tenants_registry.json ]]; then
  echo ""
  echo "==> Tenants / Negócios Cadastrados no Nó:"
  python3 -c "
import json
from pathlib import Path
p = Path('./config/tenants_registry.json')
if p.exists():
    data = json.loads(p.read_text())
    print(f'  Total de Tenants Ativos: {len(data)}')
    for tid, info in data.items():
        print(f'   • {info[\"business_name\"]} (ID: {tid}, Nível: {info.get(\"tier\",\"standard\")})')
"
fi
