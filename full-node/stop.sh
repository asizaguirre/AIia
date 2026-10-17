#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "==> Parando containers do Full-Node..."
docker compose -f docker-compose.yml -f docker-compose.gpu.yml down 2>/dev/null || docker compose down
echo "✔ Todos os serviços do Full-Node foram finalizados."
