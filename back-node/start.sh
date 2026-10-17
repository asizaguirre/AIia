#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "==> Iniciando Back-Node (API, Gateway, IA)..."
if [[ ! -f .env ]]; then
  echo "✖ ERRO: Arquivo .env não encontrado. Importe o data-conf antes com: ./bin/back-node-tool import-data-conf <data-conf.enc>"
  exit 1
fi

docker compose up -d
echo "✔ Serviços do Back-Node iniciados com sucesso."
