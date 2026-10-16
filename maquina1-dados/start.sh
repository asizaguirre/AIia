#!/bin/bash
# maquina1-dados/start.sh — Sobe Postgres + Elasticsearch + Kibana + Logstash (M1: 10.119.60.7)
# Uso: ./start.sh [--rebuild]   (--rebuild força rebuild das imagens, ex.: Logstash)
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v docker >/dev/null 2>&1; then
  echo "ERRO: 'docker' não encontrado neste host ($(hostname))."
  echo "Este script deve rodar DENTRO da maquina1-dados, não no seu PC."
  echo "Use:"
  echo "  multipass transfer -r ~/workspace/maquina1-dados maquina1-dados:/home/ubuntu/maquina1-dados"
  echo "  multipass shell maquina1-dados   # ou: multipass exec maquina1-dados -- bash -c 'cd ~/maquina1-dados && ./start.sh'"
  exit 2
fi

REBUILD=""
if [[ "${1:-}" == "--rebuild" ]]; then REBUILD="--build"; fi

echo "=== [M1] Verificando .env ==="
if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "Criado .env a partir de .env.example. Edite POSTGRES_PASSWORD antes de continuar."
  exit 1
fi

python3 - <<'PY'
import os
import secrets
import stat
import tempfile
from pathlib import Path

path = Path(".env")
lines = path.read_text().splitlines()
values = {}
for line in lines:
    if "=" in line and not line.lstrip().startswith("#"):
        key, value = line.split("=", 1)
        values[key] = value.strip().strip("'\"")

updates = {"XPACK_SECURITY_ENABLED": "true"}
for key in ("ELASTIC_PASSWORD", "KIBANA_PASSWORD", "LOGSTASH_ES_PASSWORD",
            "LOGSTASH_MONITOR_PASSWORD", "PLATFORM_ES_PASSWORD"):
    current = values.get(key, "")
    if not current or current.startswith("GERADA-AUTOMATICAMENTE") or current.startswith("TROQUE-"):
        updates[key] = secrets.token_hex(32)

updated = []
written = set()
for line in lines:
    if "=" in line and not line.lstrip().startswith("#"):
        key = line.split("=", 1)[0]
        if key in updates:
            updated.append(f"{key}={updates[key]}")
            written.add(key)
            continue
    updated.append(line)

for key, value in updates.items():
    if key not in written:
        updated.append(f"{key}={value}")

mode = stat.S_IMODE(path.stat().st_mode)
fd, temporary = tempfile.mkstemp(prefix=".env.", dir=".")
try:
    with os.fdopen(fd, "w") as output:
        output.write("\n".join(updated) + "\n")
        output.flush()
        os.fsync(output.fileno())
    os.chmod(temporary, mode)
    os.replace(temporary, path)
finally:
    if os.path.exists(temporary):
        os.unlink(temporary)
PY

# shellcheck disable=SC1091
set -a; source .env; set +a
if [[ "${POSTGRES_PASSWORD:-}" == "TROQUE-POR-SENHA-FORTE-AQUI" || -z "${POSTGRES_PASSWORD:-}" ]]; then
  echo "ERRO: defina POSTGRES_PASSWORD forte no .env antes de subir."
  exit 1
fi
chmod 600 .env 2>/dev/null || true

if [[ "${XPACK_SECURITY_ENABLED:-}" != "true" ]]; then
  echo "ERRO: XPACK_SECURITY_ENABLED precisa estar true."
  exit 1
fi

echo "=== [M1] Iniciando Postgres e Elasticsearch protegido ==="
docker compose up -d postgres elasticsearch

echo "=== [M1] Aguardando Postgres (até 60s) ==="
for i in $(seq 1 30); do
  if docker compose exec -T postgres pg_isready -U "${POSTGRES_USER:-app_user}" -d "${POSTGRES_DB:-app_db}" >/dev/null 2>&1; then
    echo "Postgres OK."
    break
  fi
  if [[ $i -eq 30 ]]; then echo "ERRO: Postgres não ficou pronto."; docker compose logs --tail=30 postgres; exit 1; fi
  sleep 2
done

echo "=== [M1] Aguardando Elasticsearch autenticado (até ~3min, heap 512m) ==="
for i in $(seq 1 36); do
  if docker compose exec -T elasticsearch sh -c \
      'curl -sf --max-time 5 --user "elastic:$ELASTIC_PASSWORD" http://localhost:9200/_cluster/health' \
      >/dev/null 2>&1; then
    echo "Elasticsearch OK."
    break
  fi
  if [[ $i -eq 36 ]]; then
    echo "ERRO: Elasticsearch autenticado não respondeu. Verifique a configuração sem apagar o volume."
    docker compose logs --tail=30 elasticsearch
    exit 1
  fi
  sleep 5
done

bash ./configure-elasticsearch-security.sh

echo "=== [M1] Iniciando Kibana e Logstash ==="
docker compose up -d ${REBUILD:+--build}

echo "=== [M1] Aguardando Kibana (até ~2min) ==="
for i in $(seq 1 24); do
  if docker compose exec -T kibana curl -sf --max-time 5 \
      http://localhost:5601/api/status >/dev/null 2>&1; then
    echo "Kibana OK."
    break
  fi
  if [[ $i -eq 24 ]]; then echo "AVISO: Kibana ainda não responde (Elasticsearch já está OK). Veja: docker compose logs kibana"; break; fi
  sleep 5
done

echo "=== [M1] Índices do Elasticsearch (mappings de elasticsearch/mappings) ==="
# Cada arquivo vira um índice com o nome do arquivo (clientes.json -> índice "clientes").
# Rodar o Logstash ou o backend antes disso cria o índice com mapping dinâmico, que
# engessa campos (ex.: email como text em vez de keyword e embedding sem dense_vector).
for mapa in elasticsearch/mappings/*.json; do
  [[ -f "$mapa" ]] || continue
  idx="$(basename "$mapa" .json)"
  if docker compose exec -T elasticsearch sh -c \
      'curl -sf --user "elastic:$ELASTIC_PASSWORD" "$1"' sh \
      "http://localhost:9200/${idx}" >/dev/null 2>&1; then
    echo "  ${idx}: já existe — mapping existente preservado."
  else
    code="$(docker compose exec -T elasticsearch sh -c \
      'curl -s --user "elastic:$ELASTIC_PASSWORD" -o /tmp/m1-idx.json -w "%{http_code}" -X PUT "$1" -H "Content-Type: application/json" --data-binary @-' sh \
      "http://localhost:9200/${idx}" < "$mapa" || echo 000)"
    if [[ "$code" == "200" ]]; then
      echo "  ${idx}: criado com mapping declarativo."
    else
      body="$(docker compose exec -T elasticsearch cat /tmp/m1-idx.json 2>/dev/null || true)"
      echo "  AVISO: não consegui criar '${idx}' (HTTP $code): ${body:0:200}"
    fi
  fi
done

echo "=== [M1] Tabelas no Postgres ==="
docker compose exec -T postgres psql -U "${POSTGRES_USER:-app_user}" \
  -d "${POSTGRES_DB:-app_db}" -c '\dt' \
  || echo "AVISO: valide as tabelas com docker compose exec postgres psql -U ${POSTGRES_USER:-app_user} -d ${POSTGRES_DB:-app_db} -c '\\dt'"

echo
echo "=== [M1] Resumo ==="
docker compose ps
echo "ES:      http://${M1_BIND_IP:-127.0.0.1}:${ES_PORT:-9200}/_cluster/health (autenticação obrigatória)"
echo "Usuário M2: platform_service; senha armazenada no .env da M1/M2."
echo "Kibana:  http://${M1_BIND_IP:-127.0.0.1}:${KIBANA_PORT:-5601}"
echo "Pronto. Próximo passo: subir a Máquina 2."
