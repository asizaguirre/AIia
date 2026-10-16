#!/bin/bash
# maquina1-dados/stop.sh — Para os containers da M1 (Postgres, Elasticsearch, Kibana, Logstash).
# Uso: ./stop.sh [--volumes] [--yes]
#   --volumes : também remove os volumes (APAGA OS DADOS do banco/ES). Exige confirmação.
#   --yes     : não pergunta (usado pelo subir-tudo.sh depois de já ter confirmado no host).
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v docker >/dev/null 2>&1; then
  echo "ERRO: 'docker' não encontrado neste host ($(hostname))."
  echo "Este script deve rodar DENTRO da maquina1-dados, não no seu PC."
  echo "No PC use:  ./subir-tudo.sh down    (ou ./subir-tudo.sh down --volumes)"
  exit 2
fi

VOLUMES=0; YES=0
for a in "$@"; do
  case "$a" in
    --volumes|-v) VOLUMES=1 ;;
    --yes|-y)     YES=1 ;;
    *) echo "Uso: $0 [--volumes] [--yes]"; exit 1 ;;
  esac
done

if [[ $VOLUMES -eq 1 && $YES -eq 0 ]]; then
  echo "ATENÇÃO: --volumes APAGA o banco Postgres e os índices do Elasticsearch desta máquina."
  read -r -p "Digite APAGAR para confirmar: " R
  [[ "$R" == "APAGAR" ]] || { echo "Cancelado."; exit 1; }
fi

echo "=== [M1] Parando containers ==="
if [[ $VOLUMES -eq 1 ]]; then
  docker compose down -v
  echo "Containers e volumes removidos (pgdata, esdata, logstash-data)."
else
  docker compose down
  echo "Containers parados (volumes preservados)."
fi

echo "=== [M1] Estado final ==="
docker compose ps || true
rm -f .admin.session
echo "Pronto. Para subir de novo: ./start.sh"
