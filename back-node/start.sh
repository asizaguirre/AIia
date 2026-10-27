#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "==> Iniciando Back-Node (API, Gateway, IA)..."
if [[ ! -f .env ]]; then
  echo "✖ ERRO: Arquivo .env não encontrado. Importe o data-conf antes com: ./bin/back-node-tool import-data-conf <data-conf.enc>"
  exit 1
fi

# ── Verifica e corrige .env antes de subir (evita loop de reinicializações) ──
echo "==> Verificando integridade do .env..."
bash "$(dirname "$0")/bin/check-env" --check-only 2>/dev/null || {
  echo "⚠  Problemas detectados no .env. Corrigindo automaticamente..."
  bash "$(dirname "$0")/bin/check-env"
}

OLLAMA_PORT="$(sed -n 's/^OLLAMA_PORT=//p' .env | tail -n 1)"
OLLAMA_PORT="${OLLAMA_PORT:-11434}"
if ! [[ "$OLLAMA_PORT" =~ ^[0-9]+$ ]] || (( OLLAMA_PORT < 1 || OLLAMA_PORT > 65535 )); then
  echo "✖ ERRO: OLLAMA_PORT precisa ser uma porta TCP válida (1-65535)." >&2
  exit 2
fi

if command -v ss >/dev/null 2>&1 \
    && ss -H -ltn "sport = :${OLLAMA_PORT}" | grep -q .; then
  gateway_ports="$(docker ps --filter name='^/back_node_gateway$' --format '{{.Ports}}')"
  if ! grep -Fq ":${OLLAMA_PORT}->" <<< "$gateway_ports"; then
    echo "✖ ERRO: a porta ${OLLAMA_PORT} já está em uso por um processo do host ou outro container." >&2
    echo "  Nenhum serviço foi iniciado. Defina OLLAMA_PORT para uma porta livre no .env." >&2
    exit 1
  fi
fi

HW_JSON=$("../full-node/bin/hardware-detector" --json 2>/dev/null || echo "{}")
DOCKER_GPU_OK=$(echo "$HW_JSON" | python3 -c "import sys, json; print(json.load(sys.stdin).get('gpu', {}).get('docker_gpu_enabled', False))" 2>/dev/null || echo "False")

if [[ "$DOCKER_GPU_OK" == "True" ]]; then
  echo "🚀 NVIDIA Container Toolkit detectado; iniciando Ollama primary com GPU."
  docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d
else
  echo "⚙️ GPU NVIDIA não disponível ao Docker; iniciando Ollama primary em CPU."
  docker compose up -d
fi
python3 ../scripts/ollama-autoscaler.py --project back-node --prepare
echo "✔ Serviços do Back-Node iniciados com sucesso."
