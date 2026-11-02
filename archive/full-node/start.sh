#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "==> Iniciando FULL-NODE (AlEx Grid)..."
if [[ ! -f .env ]]; then
  echo "✖ ERRO: Arquivo .env não encontrado. Execute ./install.sh primeiro."
  exit 1
fi
source ./bin/load-env.sh
load_full_node_env .env
bash ./bin/check-host-ports \
  "${POSTGRES_PORT:-5432}:PostgreSQL" \
  "${ES_PORT:-9200}:Elasticsearch" \
  "${OLLAMA_PORT:-11434}:Ollama" \
  "${API_PORT:-8080}:API" \
  "${GATEWAY_PORT:-3001}:Gateway"

HW_JSON=$("./bin/hardware-detector" --json 2>/dev/null || echo "{}")
DOCKER_GPU_OK=$(echo "$HW_JSON" | python3 -c "import sys, json; data=json.load(sys.stdin); print(data.get('gpu',{}).get('docker_gpu_enabled', False))")

if [[ "$DOCKER_GPU_OK" == "True" ]]; then
  echo "🚀 Iniciando com Aceleração CUDA (docker-compose.gpu.yml)..."
  docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d
else
  echo "⚙️ Iniciando em Modo CPU..."
  docker compose up -d
fi

python3 ../scripts/ollama-autoscaler.py --project full-node --prepare
echo "✔ Serviços do Full-Node iniciados com sucesso."
