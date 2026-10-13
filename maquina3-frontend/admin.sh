#!/bin/bash
# maquina3-frontend/admin.sh — Sessão admin via proxy M3 (repassa para a M2).
# Prova o caminho real do usuário final: M3 :3000 -> M2 :8080.
# Uso:
#   ./admin.sh login <email>   # POST /api/admin/login via proxy -> .admin.session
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
    EMAIL="${2:-}"
    [[ -z "$EMAIL" ]] && { echo "Uso: $0 login <email>"; exit 1; }
    RESP="$(curl -sf -X POST "$BASE/api/admin/login" -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\"}")" \
      || { echo "ERRO: login recusado ou proxy/M2 fora do ar."; exit 1; }
    TOKEN="$(echo "$RESP" | python3 -c 'import sys,json; print(json.load(sys.stdin)["token"])')"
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
    echo "Uso: $0 {login <email>|session|logout}"
    exit 1
    ;;
esac
