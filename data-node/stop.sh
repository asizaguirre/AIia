#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
echo "==> Parando Data-Node..."
docker compose down
echo "==> Serviços parados."
