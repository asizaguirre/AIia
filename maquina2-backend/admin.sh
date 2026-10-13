#!/bin/bash
# maquina2-backend/admin.sh — Importa sessão admin JWT emitida após login Google.
# Uso:
#   ./admin.sh login           # valida e salva JWT já emitido pelo backend
#   ./admin.sh session          # GET /api/admin/session com o token guardado
#   ./admin.sh logout           # apaga .admin.session
set -euo pipefail
cd "$(dirname "$0")"
SESSION_FILE=".admin.session"
CMD="${1:-help}"
PORT_NOW="${PORT:-8080}"
if [[ -f .env ]]; then
  # shellcheck disable=SC1091
  set -a; source .env 2>/dev/null; set +a
  PORT_NOW="${PORT:-8080}"
fi
BASE="http://localhost:${PORT_NOW}"

token_of() { grep '^token=' "$SESSION_FILE" 2>/dev/null | cut -d= -f2-; }

case "$CMD" in
  login)
    TOKEN="${ALEX_ADMIN_TOKEN:-}"
    if [[ -z "$TOKEN" ]]; then
      read -r -s -p "Cole o JWT admin da sessão Google (sessionStorage alexAccessToken): " TOKEN
      printf '\n'
    fi
    [[ -n "$TOKEN" ]] || { echo "ERRO: nenhum token informado."; exit 1; }
    RESP="$(curl -sf "$BASE/api/admin/session" -H "Authorization: Bearer $TOKEN")" \
      || { echo "ERRO: token inválido/expirado ou API fora do ar."; exit 1; }
    EMAIL="$(printf '%s' "$RESP" | python3 -c 'import sys,json; print(json.load(sys.stdin)["email"])')"
    [[ "$(printf '%s' "$RESP" | python3 -c 'import sys,json; print(json.load(sys.stdin)["admin"])')" == "True" ]] \
      || { echo "ERRO: a sessão não possui privilégio administrativo."; exit 1; }
    cat > "$SESSION_FILE" <<EOF
# Sessão admin M2. Gerado em $(date -u +%FT%TZ)
email=$EMAIL
token=$TOKEN
base=$BASE
EOF
    chmod 600 "$SESSION_FILE"
    echo "Login OK: $EMAIL (token guardado em $SESSION_FILE, válido ~8h)"
    ;;
  session)
    [[ -f "$SESSION_FILE" ]] || { echo "ERRO: sem sessão. Rode: $0 login"; exit 1; }
    TOKEN="$(token_of)"
    [[ -z "$TOKEN" ]] && { echo "ERRO: $SESSION_FILE sem token."; exit 1; }
    curl -sf "$BASE/api/admin/session" -H "Authorization: Bearer $TOKEN"; echo
    ;;
  logout)
    rm -f "$SESSION_FILE"
    echo "Sessão encerrada (token local apagado)."
    ;;
  *)
    echo "Uso: $0 {login|session|logout}"
    exit 1
    ;;
esac
