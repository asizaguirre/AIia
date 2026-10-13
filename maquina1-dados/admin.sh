#!/bin/bash
# maquina1-dados/admin.sh — Admin operacional da infra (M1). Sem backend aqui:
# o "admin" valida credenciais + acesso a Postgres/ES/Kibana. Não cria usuário no banco.
# Uso:
#   ./admin.sh init [senha]     # gera/valida POSTGRES_PASSWORD no .env + valida acessos
#   ./admin.sh status           # revalida Postgres/ES/Kibana
#   ./admin.sh reset-password   # troca a senha (ATENÇÃO: banco já inicializado exige recriar volume)
set -euo pipefail
cd "$(dirname "$0")"
SESSION_FILE=".admin.session"
CMD="${1:-help}"

need_env() {
  if [[ ! -f .env ]]; then cp .env.example .env; echo "Criado .env — edite antes de continuar."; exit 1; fi
  # shellcheck disable=SC1091
  set -a; source .env; set +a
}

save_session() { # $1=es_ok $2=kibana_ok $3=pg_ok
  cat > "$SESSION_FILE" <<EOF
# Sessão admin M1 (metadados — SEM segredos). Gerado em $(date -u +%FT%TZ)
host=10.119.60.7
user=${POSTGRES_USER:-app_user}
db=${POSTGRES_DB:-app_db}
postgres_ok=$3
elasticsearch_ok=$1
kibana_ok=$2
EOF
  chmod 600 "$SESSION_FILE"
  echo "Sessão registrada em $SESSION_FILE"
}

check_pg() {
  docker compose exec -T postgres pg_isready -U "${POSTGRES_USER:-app_user}" -d "${POSTGRES_DB:-app_db}" >/dev/null 2>&1
}

check_es() {
  [[ -n "${ELASTIC_PASSWORD:-}" ]] &&
    docker compose exec -T elasticsearch sh -c \
      'curl -sf --user "elastic:$ELASTIC_PASSWORD" http://localhost:9200/_cluster/health' \
      >/dev/null 2>&1
}
check_kibana() {
  docker compose exec -T kibana curl -sf http://localhost:5601/api/status \
    >/dev/null 2>&1
}

case "$CMD" in
  init)
    need_env
    NEW_PASS="${2:-}"
    if [[ -z "$NEW_PASS" || "$NEW_PASS" == "TROQUE-POR-SENHA-FORTE-AQUI" ]]; then
      if [[ "${POSTGRES_PASSWORD:-}" == "TROQUE-POR-SENHA-FORTE-AQUI" || -z "${POSTGRES_PASSWORD:-}" ]]; then
        NEW_PASS="$(openssl rand -base64 24 | tr -d '\n')"
        echo "Senha forte gerada automaticamente."
      else
        NEW_PASS="$POSTGRES_PASSWORD"
        echo "Usando POSTGRES_PASSWORD já definido no .env."
      fi
    fi
    # Atualiza .env de forma idempotente
    if grep -q '^POSTGRES_PASSWORD=' .env; then
      sed -i "s#^POSTGRES_PASSWORD=.*#POSTGRES_PASSWORD=${NEW_PASS}#" .env
    else
      echo "POSTGRES_PASSWORD=${NEW_PASS}" >> .env
    fi
    chmod 600 .env
    # shellcheck disable=SC1091
    set -a; source .env; set +a
    echo "Validando acessos..."
    PG_OK="FALHA"; ES_OK="FALHA"; KB_OK="FALHA"
    check_pg && PG_OK="OK" || echo "Postgres: FALHA (suba com ./start.sh primeiro)"
    check_es && ES_OK="OK" || echo "Elasticsearch: FALHA"
    check_kibana && KB_OK="OK" || echo "Kibana: FALHA (pode demorar ~2min no 1º boot)"
    save_session "$ES_OK" "$KB_OK" "$PG_OK"
    echo "Postgres=$PG_OK Elasticsearch=$ES_OK Kibana=$KB_OK"
    ;;
  status)
    need_env
    PG_OK="FALHA"; ES_OK="FALHA"; KB_OK="FALHA"
    check_pg && PG_OK="OK"
    check_es && ES_OK="OK"
    check_kibana && KB_OK="OK"
    echo "Postgres=$PG_OK Elasticsearch=$ES_OK Kibana=$KB_OK"
    [[ -f "$SESSION_FILE" ]] && echo "--- $SESSION_FILE ---" && cat "$SESSION_FILE"
    [[ "$PG_OK" == "OK" && "$ES_OK" == "OK" ]] || exit 1
    ;;
  reset-password)
    need_env
    echo "ATENÇÃO: se o Postgres JÁ foi inicializado com a senha antiga, só trocar o .env QUEBRA o acesso."
    echo "Nesse caso é preciso: docker compose down -v postgres  (APAGA OS DADOS) e subir de novo."
    read -r -p "Digite a nova senha (ou Enter para gerar): " NP
    [[ -z "$NP" ]] && NP="$(openssl rand -base64 24 | tr -d '\n')"
    sed -i "s#^POSTGRES_PASSWORD=.*#POSTGRES_PASSWORD=${NP}#" .env
    chmod 600 .env
    echo "Senha atualizada no .env. Reinicie: docker compose up -d postgres"
    ;;
  *)
    echo "Uso: $0 {init [senha]|status|reset-password}"
    exit 1
    ;;
esac
