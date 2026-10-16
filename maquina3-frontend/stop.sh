#!/bin/bash
# maquina3-frontend/stop.sh — Para o proxy Nginx da M3 (sem volumes persistentes).
# Uso: ./stop.sh [--volumes] [--yes]   (--volumes é aceite por simetria; não há volumes aqui)
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v docker >/dev/null 2>&1; then
  echo "ERRO: 'docker' não encontrado neste host ($(hostname))."
  echo "Este script deve rodar DENTRO da maquina3-frontend, não no seu PC."
  echo "No PC use:  ./subir-tudo.sh down"
  exit 2
fi

for a in "$@"; do
  case "$a" in
    --volumes|-v|--yes|-y) : ;;
    *) echo "Uso: $0 [--volumes] [--yes]"; exit 1 ;;
  esac
done

echo "=== [M3] Parando proxy ==="
docker compose --env-file .env.proxy down
echo "=== [M3] Estado final ==="
docker compose --env-file .env.proxy ps || true
rm -f .admin.session
echo "Pronto. Para subir de novo: ./start.sh"
