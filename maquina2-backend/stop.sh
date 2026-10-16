#!/bin/bash
# maquina2-backend/stop.sh — Para Ollama + API (M2).
# Uso: ./stop.sh [--volumes] [--yes]
#   --volumes : também remove o volume ollama_data (APAGA os modelos baixados). Exige confirmação.
#   --yes     : não pergunta (usado pelo subir-tudo.sh depois de já ter confirmado no host).
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v docker >/dev/null 2>&1; then
  echo "ERRO: 'docker' não encontrado neste host ($(hostname))."
  echo "Este script deve rodar DENTRO da maquina2-backend, não no seu PC."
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
  echo "ATENÇÃO: --volumes APAGA os modelos Ollama (ollama_data) — o próximo start re-baixa tudo."
  read -r -p "Digite APAGAR para confirmar: " R
  [[ "$R" == "APAGAR" ]] || { echo "Cancelado."; exit 1; }
fi

echo "=== [M2] Parando containers ==="
if [[ $VOLUMES -eq 1 ]]; then
  docker compose down -v
  echo "Containers e volume ollama_data removidos."
else
  docker compose down
  echo "Containers parados (modelos Ollama preservados)."
fi

# Contêiner legado da fase anterior, se ainda existir, também deve sair da 11434.
if docker ps -a --format '{{.Names}}' 2>/dev/null | grep -qx 'ollama_service'; then
  echo "Removendo contêiner legado 'ollama_service' (liberando a porta 11434)..."
  docker rm -f ollama_service >/dev/null
fi

echo "=== [M2] Estado final ==="
docker compose ps || true
rm -f .admin.session
echo "Pronto. Para subir de novo: ./start.sh"
