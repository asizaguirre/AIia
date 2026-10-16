#!/bin/bash
# maquina3-frontend/admin.sh — Sessão admin via proxy M3 (repassa para a M2).
# Prova o caminho real do usuário final: M3 :3000 -> M2 :8080.
# Uso:
#   ./admin.sh login [email]   # importa e valida JWT emitido após login Google
#   ./admin.sh session          # GET /api/admin/session via proxy
#   ./admin.sh logout           # apaga .admin.session
set -euo pipefail
cd "$(dirname "$0")"
SESSION_FILE=".admin.session"
CMD="${1:-help}"
FRONT_PORT="3000"
if [[ -f .env.proxy ]]; then
  # shellcheck disable=SC1091
  set -a; source .env.proxy 2>/dev/null; set +a
  FRONT_PORT="${FRONTEND_PORT:-3000}"
fi
BASE="http://localhost:${FRONT_PORT}"

token_of() { grep '^token=' "$SESSION_FILE" 2>/dev/null | cut -d= -f2-; }

case "$CMD" in
  login)
    EXPECTED_EMAIL="${2:-}"
    TOKEN="${ALEX_ADMIN_TOKEN:-}"
    if [[ -z "$TOKEN" ]]; then
      read -r -s -p "Cole o JWT da sessão Google aberta via proxy: " TOKEN
      printf '\n'
    fi
    [[ -n "$TOKEN" ]] || { echo "ERRO: nenhum token informado."; exit 1; }

    if ! RESP="$(curl -sS --max-time 8 -w '\n%{http_code}' "$BASE/api/admin/session" \
      -H "Authorization: Bearer $TOKEN" 2>/dev/null)"; then
      echo "ERRO: não foi possível conectar ao proxy/M2."
      exit 1
    fi
    HTTP_STATUS="${RESP##*$'\n'}"
    RESP="${RESP%$'\n'*}"
    if [[ "$HTTP_STATUS" != "200" ]]; then
      echo "ERRO: a API recusou a sessão (HTTP $HTTP_STATUS); confira o JWT admin."
      exit 1
    fi
    EMAIL="$(printf '%s' "$RESP" | python3 -c 'import json,sys; print(json.load(sys.stdin)["email"])')" \
      || { echo "ERRO: resposta inválida da API de sessão."; exit 1; }
    IS_ADMIN="$(printf '%s' "$RESP" | python3 -c 'import json,sys; print(json.load(sys.stdin)["admin"])')" \
      || { echo "ERRO: resposta inválida da API de sessão."; exit 1; }
    [[ "$IS_ADMIN" == "True" ]] || { echo "ERRO: a sessão não possui privilégio administrativo."; exit 1; }
    if [[ -n "$EXPECTED_EMAIL" && "${EMAIL,,}" != "${EXPECTED_EMAIL,,}" ]]; then
      echo "ERRO: o token pertence a $EMAIL, não a $EXPECTED_EMAIL."
      exit 1
    fi

    umask 077
    cat > "$SESSION_FILE" <<EOF
# Sessão admin via proxy M3. Gerado em $(date -u +%FT%TZ)
email=$EMAIL
token=$TOKEN
base=$BASE
EOF
    chmod 600 "$SESSION_FILE"
    echo "Login OK via proxy: $EMAIL (token em $SESSION_FILE, ~8h)"
    ;;
  session)
    [[ -f "$SESSION_FILE" ]] || { echo "ERRO: sem sessão. Rode: $0 login <email>"; exit 1; }
    TOKEN="$(token_of)"
    [[ -z "$TOKEN" ]] && { echo "ERRO: $SESSION_FILE sem token."; exit 1; }
    curl -sf "$BASE/api/admin/session" -H "Authorization: Bearer $TOKEN"; echo
    ;;
  logout)
    rm -f "$SESSION_FILE"
    echo "Sessão encerrada (token local apagado)."
    ;;
  *)
    echo "Uso: $0 {login [email]|session|logout}"
    exit 1
    ;;
esac
