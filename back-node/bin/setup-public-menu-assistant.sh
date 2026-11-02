#!/usr/bin/env bash
set -Eeuo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
project_dir="$(cd "$script_dir/.." && pwd)"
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

workflow_file="/opt/alex-grid/n8n-workflows/public-menu-assistant.json"
workflow_name="AlEx Grid - Atendente Público da Matriz"

find_workflow_id() {
  docker compose exec -T n8n n8n export:workflow --all \
    | jq -er --arg name "$workflow_name" \
      '[.[] | select(.name == $name)] | if length == 1 then .[0].id else error("workflow ausente ou duplicado") end'
}

if ! workflow_id="$(find_workflow_id 2>/dev/null)"; then
  echo "Importando workflow do atendente público..."
  docker compose exec -T n8n n8n import:workflow --input="$workflow_file"
  workflow_id="$(find_workflow_id)"
else
  echo "Workflow do atendente público já importado; publicando a versão atual."
fi

docker compose exec -T n8n n8n publish:workflow --id="$workflow_id"
docker compose restart n8n

n8n_port="$(
  docker compose config --format json \
    | jq -er '.services.n8n.ports[] | select(.target == 5678) | .published'
)"
ollama_model="$(
  docker compose config --format json \
    | jq -er '.services.backend_api.environment.OLLAMA_MODEL'
)"
for attempt in {1..30}; do
  if curl -fsS --max-time 2 "http://127.0.0.1:${n8n_port}/healthz" >/dev/null 2>&1; then
    break
  fi
  if [[ "$attempt" -eq 30 ]]; then
    echo "ERRO: n8n não ficou saudável após publicar o workflow." >&2
    exit 1
  fi
  sleep 2
done

test_payload="$(
  jq -cn --arg model "$ollama_model" '{
    agent_id: "setup-check",
    agent: "Atendente",
    agent_name: "Atendente",
    role: "Atende consumidores da loja",
    tenant_id: "setup-check",
    message: "Responda com uma saudação curta.",
    model: $model,
    prompt: "Você é um atendente de loja. Responda com uma saudação curta em português."
  }'
)"
response="$(
  curl -fsS --max-time 50 -X POST \
    -H 'Content-Type: application/json' \
    -d "$test_payload" \
    "http://127.0.0.1:${n8n_port}/webhook/public-menu-assistant"
)"
if ! jq -e '.response | type == "string" and length > 0' <<<"$response" >/dev/null; then
  echo "ERRO: o webhook do atendente público não retornou uma resposta válida: $response" >&2
  exit 1
fi

echo "Workflow publicado e validado: $response"
