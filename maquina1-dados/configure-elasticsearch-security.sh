#!/usr/bin/env bash
set -euo pipefail

if [[ "${XPACK_SECURITY_ENABLED:-}" != "true" ]]; then
  echo "ERRO: XPACK_SECURITY_ENABLED precisa estar true no .env." >&2
  exit 1
fi

if [[ -z "${ELASTIC_PASSWORD:-}" || -z "${KIBANA_PASSWORD:-}" \
   || -z "${LOGSTASH_ES_PASSWORD:-}" || -z "${LOGSTASH_MONITOR_PASSWORD:-}" \
   || -z "${PLATFORM_ES_PASSWORD:-}" ]]; then
  echo "ERRO: faltam credenciais do Elasticsearch no .env." >&2
  exit 1
fi

ES_URL="http://localhost:9200"

es_api() {
  docker compose exec -T elasticsearch sh -c \
    'curl --fail --silent --show-error --max-time 30 --user "elastic:$ELASTIC_PASSWORD" -H "Content-Type: application/json" "$@"' \
    sh "$@"
}

es_put() {
  local path="$1"
  es_api -X PUT --data-binary @- "$ES_URL$path" >/dev/null
}

echo "=== [M1] Provisionando usuários e permissões do Elasticsearch ==="

es_put "/_security/role/platform_search_role" <<'JSON'
{
  "cluster": ["monitor"],
  "indices": [{
    "names": ["public_pages", "clientes"],
    "privileges": ["read", "write", "create_index", "view_index_metadata"]
  }]
}
JSON

es_put "/_security/role/logstash_clientes_role" <<'JSON'
{
  "cluster": ["monitor"],
  "indices": [{
    "names": ["clientes"],
    "privileges": ["read", "write", "create_index", "view_index_metadata"]
  }]
}
JSON

printf '{"password":"%s"}\n' "$KIBANA_PASSWORD" \
  | es_put "/_security/user/kibana_system/_password"
printf '{"password":"%s"}\n' "$LOGSTASH_MONITOR_PASSWORD" \
  | es_put "/_security/user/logstash_system/_password"
printf '{"password":"%s","roles":["platform_search_role"],"enabled":true,"full_name":"M2 platform backend"}\n' \
  "$PLATFORM_ES_PASSWORD" | es_put "/_security/user/platform_service"
printf '{"password":"%s","roles":["logstash_clientes_role"],"enabled":true,"full_name":"M1 Logstash CDC"}\n' \
  "$LOGSTASH_ES_PASSWORD" | es_put "/_security/user/logstash_ingest"

echo "Usuários de serviço do Elasticsearch provisionados."
