#!/usr/bin/env bash
set -Eeuo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
project="back-node"
if [[ "${1:-}" == "--project" && $# -eq 2 ]]; then
  project="$2"
elif [[ $# -ne 0 ]]; then
  echo "Uso: $0 [--project back-node|full-node]" >&2
  exit 2
fi

case "$project" in
  back-node) project_dir="$(cd "$script_dir/.." && pwd)" ;;
  full-node) project_dir="$(cd "$script_dir/../../full-node" && pwd)" ;;
  *)
    echo "Projeto inválido: use back-node ou full-node." >&2
    exit 2
    ;;
esac
cd "$project_dir"

for required_command in docker jq curl; do
  if ! command -v "$required_command" >/dev/null 2>&1; then
    echo "ERRO: comando obrigatório não encontrado: $required_command" >&2
    exit 1
  fi
done

if ! docker compose ps --status running --services | grep -Fxq n8n; then
  echo "ERRO: o n8n não está em execução. Inicie-o com: docker compose up -d n8n" >&2
  exit 1
fi

workflow_file="/opt/alex-grid/n8n-workflows/alex-grid-webhook-test.json"
n8n_port="$(docker compose config --format json \
  | jq -er '.services.n8n.ports[] | select(.target == 5678) | .published')"

find_workflow_id() {
  docker compose exec -T n8n n8n export:workflow --all \
    | jq -er '[.[] | select(.name == "AlEx Grid - Webhook de teste")] | if length == 1 then .[0].id else error("workflow ausente ou duplicado") end'
}

if ! workflow_id="$(find_workflow_id 2>/dev/null)"; then
  echo "Importando workflow de teste..."
  docker compose exec -T n8n n8n import:workflow --input="$workflow_file"
  workflow_id="$(find_workflow_id)"
else
  echo "Workflow de teste já importado; publicando a versão atual."
fi

docker compose exec -T n8n n8n publish:workflow --id="$workflow_id"
docker compose restart n8n

response=""
for attempt in {1..30}; do
  if response="$(curl -fsS -X POST \
    -H 'Content-Type: application/json' \
    -d '{"source":"al-ex-grid-local-test"}' \
    "http://127.0.0.1:${n8n_port}/webhook/alex-grid-n8n-test" 2>/dev/null)" \
      && jq -e '.ok == true' <<<"$response" >/dev/null; then
    break
  fi
  if [[ "$attempt" -eq 30 ]]; then
    echo "ERRO: o webhook não respondeu corretamente após publicar o workflow." >&2
    exit 1
  fi
  sleep 2
done

echo "Webhook publicado: http://n8n:5678/webhook/alex-grid-n8n-test"
echo "Teste local respondeu: $response"
