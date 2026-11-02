#!/usr/bin/env bash
set -euo pipefail

FRONTEND_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$FRONTEND_DIR"
FRONTEND_PORT="${DEPLOY_FRONTEND_PORT:-8080}"

if ! command -v ngrok >/dev/null 2>&1; then
  echo "ngrok CLI não encontrado. Instale-o e configure o token da sua conta." >&2
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "curl é necessário para verificar o servidor Vite." >&2
  exit 1
fi

npx vite --host 127.0.0.1 --port "$FRONTEND_PORT" &
vite_pid=$!
cleanup() {
  kill "$vite_pid" 2>/dev/null || true
  wait "$vite_pid" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

ready=false
for _ in $(seq 1 30); do
  if curl --fail --silent "http://127.0.0.1:${FRONTEND_PORT}/" >/dev/null; then
    ready=true
    break
  fi
  if ! kill -0 "$vite_pid" 2>/dev/null; then
    echo "O Vite encerrou antes de iniciar." >&2
    exit 1
  fi
  sleep 1
done

if [[ "$ready" != true ]]; then
  echo "O Vite não respondeu em http://127.0.0.1:${FRONTEND_PORT}/." >&2
  exit 1
fi

echo "Frontend local ativo. Os caminhos /api e /ws são encaminhados para ${BACK_NODE_PROXY_TARGET:-http://127.0.0.1:3001}."
echo "O serviço Google Identity Services exige conexão com a internet."
if [[ -n "${NGROK_DOMAIN:-}" ]]; then
  ngrok http --domain "$NGROK_DOMAIN" --host-header=rewrite "$FRONTEND_PORT"
else
  ngrok http --host-header=rewrite "$FRONTEND_PORT"
fi
