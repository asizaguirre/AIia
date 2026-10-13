#!/bin/bash
# maquina2-backend/start.sh — Sobe Ollama (CPU) + backend RAG/admin.
# Uso: ./start.sh [--skip-models]
#   --skip-models : pula o `ollama pull` dos modelos
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v docker >/dev/null 2>&1; then
  echo "ERRO: 'docker' não encontrado neste host ($(hostname))."
  echo "Este script deve rodar DENTRO da VM maquina2-backend, não no seu PC."
  echo "Use:"
  echo "  multipass transfer -r ~/workspace/maquina2-backend maquina2-backend:/home/ubuntu/maquina2-backend"
  echo "  multipass shell maquina2-backend   # ou: multipass exec maquina2-backend -- bash -c 'cd ~/maquina2-backend && ./start.sh'"
  exit 2
fi

SKIP_MODELS=0
for a in "$@"; do
  case "$a" in
    --skip-models) SKIP_MODELS=1 ;;
    *) echo "Uso: $0 [--skip-models]"; exit 1 ;;
  esac
done

echo "=== [M2] Verificando .env ==="
if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "Criado .env a partir de .env.example. EDITE antes de continuar:"
  echo "  POSTGRES_PASSWORD (igual ao .env da M1) | JWT_SECRET (openssl rand -hex 32) | ADMIN_EMAILS"
  exit 1
fi
# shellcheck disable=SC1091
set -a; source .env; set +a
if [[ "${POSTGRES_PASSWORD:-}" == "TROQUE-PELA-MESMA-SENHA-DA-MAQUINA1" || -z "${POSTGRES_PASSWORD:-}" ]]; then
  echo "ERRO: defina POSTGRES_PASSWORD no .env (igual ao da Máquina 1)."; exit 1
fi
if [[ "${JWT_SECRET:-}" == "TROQUE-POR-SAIDA-DO-OPENSSL-RAND-HEX-32" || -z "${JWT_SECRET:-}" ]]; then
  echo "ERRO: defina JWT_SECRET no .env (gere com: openssl rand -hex 32)."; exit 1
fi
if [[ ${#JWT_SECRET} -lt 32 ]]; then
  echo "ERRO: JWT_SECRET precisa ter pelo menos 32 caracteres."; exit 1
fi
if [[ -z "${ADMIN_EMAILS:-}" ]]; then
  echo "ERRO: defina ADMIN_EMAILS no .env."; exit 1
fi
if [[ -z "${GOOGLE_CLIENT_ID:-}" ]]; then
  echo "ERRO: defina GOOGLE_CLIENT_ID no .env."; exit 1
fi
chmod 600 .env 2>/dev/null || true

echo "=== [M2] Checando Máquina 1 (${POSTGRES_URL}) ==="
M1_ES="${ELASTICSEARCH_URL:?Defina ELASTICSEARCH_URL no .env}"
if [[ -z "${ELASTICSEARCH_USERNAME:-}" || -z "${ELASTICSEARCH_PASSWORD:-}" ]]; then
  echo "ERRO: defina ELASTICSEARCH_USERNAME e ELASTICSEARCH_PASSWORD no .env."
  exit 1
fi
if [[ "${ELASTICSEARCH_PASSWORD}" == "DEFINA-A-MESMA-SENHA-PLATFORM_ES_PASSWORD-DA-M1" ]]; then
  echo "ERRO: substitua o valor de exemplo de ELASTICSEARCH_PASSWORD."
  exit 1
fi
if ! curl -sf --max-time 8 -u "${ELASTICSEARCH_USERNAME}:${ELASTICSEARCH_PASSWORD}" \
    "$M1_ES/_cluster/health" >/dev/null 2>&1; then
  echo "ERRO: Elasticsearch da M1 inacessível em $M1_ES"
  echo "Verifique: M1 no ar? credenciais de serviço válidas? firewall liberando 9200 para esta máquina?"
  exit 1
fi
echo "M1 Elasticsearch OK."

echo "=== [M2] Subindo containers ==="
docker compose up -d --build

if [[ $SKIP_MODELS -eq 0 ]]; then
  echo "=== [M2] Garantindo modelos Ollama (idempotente) ==="
  docker exec ollama_cuda ollama pull "${EMBEDDING_MODEL:-nomic-embed-text}"
  docker exec ollama_cuda ollama pull "${OLLAMA_MODEL:-qwen2.5:3b}"
else
  echo "=== [M2] Pulando pull de modelos (--skip-models) ==="
fi

echo "=== [M2] Aguardando API (até ~3min, 1º build é lento) ==="
API_HOST="${API_BIND_IP:-127.0.0.1}"
PORT_NOW="${PORT:-8080}"
for i in $(seq 1 36); do
  if curl -sf "http://${API_HOST}:${PORT_NOW}/api/health" >/dev/null 2>&1; then
    echo "API OK."
    break
  fi
  if [[ $i -eq 36 ]]; then echo "ERRO: API não respondeu."; docker compose logs --tail=40 backend_rag_admin; exit 1; fi
  sleep 5
done

echo
echo "=== [M2] Resumo ==="
docker compose ps
curl -s "http://${API_HOST}:${PORT_NOW}/api/health"; echo
echo "Login: Google Sign-In na interface; CLI admin importa JWT emitido: ./admin.sh login"
