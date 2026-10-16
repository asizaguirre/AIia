#!/bin/bash
# maquina3-frontend/start.sh — Sobe o proxy Nginx (M3: 10.119.60.224) apontando para a M2.
# Uso: ./start.sh   (usa BACKEND_URL de .env.proxy)
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v docker >/dev/null 2>&1; then
  echo "ERRO: 'docker' não encontrado neste host ($(hostname))."
  echo "Este script deve rodar DENTRO da maquina3-frontend, não no seu PC."
  echo "Use:"
  echo "  multipass transfer -r ~/workspace/maquina3-frontend maquina3-frontend:/home/ubuntu/maquina3-frontend"
  echo "  multipass shell maquina3-frontend   # ou: multipass exec maquina3-frontend -- bash -c 'cd ~/maquina3-frontend && ./start.sh'"
  exit 2
fi

echo "=== [M3] Verificando .env.proxy ==="
if [[ ! -f .env.proxy ]]; then
  cp .env.proxy.example .env.proxy
  echo "Criado .env.proxy. Ajuste BACKEND_URL se a M2 mudou de IP e rode de novo."
fi
# shellcheck disable=SC1091
set -a; source .env.proxy; set +a
if [[ -z "${BACKEND_URL:-}" ]]; then echo "ERRO: defina BACKEND_URL em .env.proxy"; exit 1; fi
chmod 600 .env.proxy 2>/dev/null || true

echo "=== [M3] Checando backend M2 ($BACKEND_URL) ==="
if ! curl -sf --max-time 8 "$BACKEND_URL/api/health" >/dev/null 2>&1; then
  echo "AVISO: M2 inacessível em $BACKEND_URL — o proxy vai subir, mas /api retornará 502 até a M2 voltar."
else
  echo "M2 OK."
fi

echo "=== [M3] Gerando nginx.conf ==="
BACKEND_URL="$BACKEND_URL" ./generate-nginx.sh

echo "=== [M3] Subindo proxy ==="
docker compose --env-file .env.proxy up -d --force-recreate

echo "=== [M3] Healthchecks ==="
for i in $(seq 1 12); do
  if curl -sf "http://localhost:${FRONTEND_PORT:-3000}/healthz" >/dev/null 2>&1; then
    echo "Proxy OK: http://localhost:${FRONTEND_PORT:-3000}/healthz"
    break
  fi
  if [[ $i -eq 12 ]]; then echo "ERRO: proxy não respondeu."; docker compose logs --tail=30 frontend; exit 1; fi
  sleep 2
done
if curl -sf "http://localhost:${FRONTEND_PORT:-3000}/api/health" >/dev/null 2>&1; then
  echo "Repasse /api -> M2 OK."
else
  echo "AVISO: /api/health via proxy falhou — verifique se a M2 está no ar."
fi
echo "Após login Google no navegador, importe a sessão admin via proxy: ./admin.sh login asizaguirre@gmail.com"
