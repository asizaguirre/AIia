#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "==> Parando containers do Full-Node..."
docker compose --profile ollama-scale -f docker-compose.yml -f docker-compose.gpu.yml down
echo "✔ Todos os serviços do Full-Node foram finalizados."
