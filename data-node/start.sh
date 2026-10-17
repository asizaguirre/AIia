#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
echo "==> Iniciando Data-Node..."
docker compose up -d
echo "==> Serviços iniciados."
