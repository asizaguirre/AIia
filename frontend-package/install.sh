#!/usr/bin/env bash
set -euo pipefail

PACKAGE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PACKAGE_DIR"

command -v docker >/dev/null 2>&1 || {
  echo "ERRO: Docker não está instalado." >&2
  exit 1
}
docker compose version >/dev/null 2>&1 || {
  echo "ERRO: Docker Compose v2 não está disponível." >&2
  exit 1
}
docker info >/dev/null 2>&1 || {
  echo "ERRO: o daemon Docker não está acessível." >&2
  exit 1
}
[[ -s dist/index.html ]] || {
  echo "ERRO: assets ausentes em dist/. Copie o build do frontend para este pacote." >&2
  exit 1
}

if [[ ! -f .env ]]; then
  install -m 600 .env.example .env
  echo "Criado .env com os padrões locais. Edite-o se o endereço do Back-Node for diferente."
fi

docker compose up -d --build --wait --wait-timeout 90
docker compose ps
echo "Frontend disponível em http://127.0.0.1:${FRONTEND_PORT:-8080}"
