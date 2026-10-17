#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "==> Status dos Containers do Full-Node:"
docker compose ps

if [[ -f .env ]]; then
  set -a; source .env; set +a
  echo ""
  echo "==> Healthchecks dos Serviços:"

  # PostgreSQL
  if docker exec fn_postgres pg_isready -U "${POSTGRES_USER:-app_user}" -d "${POSTGRES_DB:-app_db}" >/dev/null 2>&1; then
    echo "  ✔ PostgreSQL 16 (Dados):        ONLINE (Porta ${POSTGRES_PORT:-5432})"
  else
    echo "  ✖ PostgreSQL 16:                OFFLINE"
  fi

  # Elasticsearch
  if curl -sf -u "elastic:${ELASTIC_PASSWORD}" "http://localhost:${ES_PORT:-9200}/_cluster/health" >/dev/null 2>&1; then
    echo "  ✔ Elasticsearch 8.x (RAG):       ONLINE (Porta ${ES_PORT:-9200})"
  else
    echo "  ✖ Elasticsearch 8.x:             OFFLINE"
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
    echo "  ▲ API Multi-Tenant:             AGUARDANDO REQUISIÇÕES"
  fi
fi

# Estatísticas de GPU se presente
if command -v nvidia-smi >/dev/null 2>&1; then
  echo ""
  echo "==> Monitor de GPU NVIDIA (Host):"
  nvidia-smi --query-gpu=name,memory.used,memory.total,temperature.gpu,utilization.gpu --format=csv,noheader
fi

# Tenants Registrados
if [[ -f ./config/tenants_registry.json ]]; then
  echo ""
  echo "==> Tenants Cadastrados no Nó:"
  python3 -c "
import json
from pathlib import Path
p = Path('./config/tenants_registry.json')
if p.exists():
    try:
        data = json.loads(p.read_text())
        print(f'  Total de Tenants Ativos: {len(data)}')
        for tid, info in data.items():
            print(f'   • {info[\"business_name\"]} (ID: {tid}, Nível: {info.get(\"tier\",\"standard\")})')
    except Exception:
        pass
"
fi
