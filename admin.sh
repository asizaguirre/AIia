#!/usr/bin/env bash
# admin.sh — SESSÃO DE ADMINISTRAÇÃO CENTRAL (roda no host/PC).
# Administra a stack e valida sessões JWT emitidas pelo backend.
#
# Uso:
#   ./admin.sh login                 # valida/salva um JWT emitido após login Google
#   ./admin.sh session               # valida o JWT guardado (admin:true)
#   ./admin.sh logout                # encerra a sessão local (apaga .admin.session)
#   ./admin.sh start-all [--yes] [--rebuild-m1] [--skip-models]
#   ./admin.sh stop-all  [--volumes] [--yes]
#   ./admin.sh restart-all [--yes]
#   ./admin.sh status                # healthcheck das máquinas
#   ./admin.sh logs <m1|m2> [-f] [--tail=N]
#   ./admin.sh env                   # config efetiva de auth (Google Client ID / modo)
#
# start-all/stop-all EXIGEM sessão de admin válida (ou --force) — é o "botão" da sessão.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SESSION_FILE="$ROOT/.admin.session"
ORQUESTRADOR="$ROOT/subir-tudo.sh"

M1_VM="${M1_VM:-maquina1-dados}"
M2_VM="${M2_VM:-maquina2-backend}"
M1_IP=""; M2_IP=""

if [[ -t 1 ]]; then OK=$'\e[32m'; WARN=$'\e[33m'; ERR=$'\e[31m'; B=$'\e[1m'; R=$'\e[0m'
else OK=""; WARN=""; ERR=""; B=""; R=""; fi
say()  { printf '%s\n' "${B}==>${R} $*"; }
good() { printf '%s\n' "  ${OK}OK${R} $*"; }
warn() { printf '%s\n' "  ${WARN}AVISO${R} $*"; }
bad()  { printf '%s\n' "  ${ERR}ERRO${R} $*" >&2; }
die()  { bad "$*"; exit 1; }

# Utiliza localhost quando a stack está rodando no host, ou IPs fixos/multipass
discover_ips() {
  if curl -sf --max-time 1 "http://127.0.0.1:8080/api/health" >/dev/null 2>&1; then
    M1_IP="127.0.0.1"
    M2_IP="127.0.0.1"
  else
    M1_IP="${M1_IP:-10.119.60.103}"
    M2_IP="${M2_IP:-10.119.60.25}"
  fi
}

token_of() { grep '^token=' "$SESSION_FILE" 2>/dev/null | cut -d= -f2- || true; }
email_of() { grep '^email=' "$SESSION_FILE" 2>/dev/null | cut -d= -f2- || true; }
confirm() {
  [[ "${ASSUME_YES:-0}" -eq 1 ]] && return 0
  read -r -p "$1 [s/N] " r
  [[ "$r" =~ ^[SsYy] ]]
}

session_at() { # $1=base URL -> corpo JSON (vazio se inválido)
  local base="$1" tok; tok="$(token_of)"
  [[ -z "$tok" ]] && return 0
  curl -sf --max-time 10 "$base/api/admin/session" -H "Authorization: Bearer $tok" 2>/dev/null || true
}

session_ok() {
  [[ -f "$SESSION_FILE" ]] || return 1
  discover_ips
  local body
  body="$(session_at "http://$M2_IP:8080")"
  printf '%s' "$body" | grep -q '"admin"[[:space:]]*:[[:space:]]*true'
}

require_session() {
  [[ "${1:-}" == "--force" ]] && return 0
  if session_ok; then good "Sessão admin válida ($(email_of))."; return 0; fi
  warn "Sem sessão de administração válida (token expirado, apagado ou stack no ar?)."
  if [[ -t 0 ]] && confirm "Continuar como admin local (--force)?"; then return 0; fi
  die "Faça login primeiro no Google e importe a sessão: ./admin.sh login"
}

usage() {
  cat <<'EOF'
admin.sh — sessão de administração central da stack (host)

  ./admin.sh login             importa um JWT admin emitido após login Google
  ./admin.sh session           valida o JWT guardado em .admin.session
  ./admin.sh logout            encerra a sessão local

  ./admin.sh start-all  [--yes] [--rebuild-m1] [--skip-models]   LIGA TUDO (M1->M2)
  ./admin.sh stop-all   [--volumes] [--yes]                      DESLIGA TUDO (M2->M1)
  ./admin.sh restart-all [--yes]                                 stop + start
  ./admin.sh status                                              healthcheck das máquinas
  ./admin.sh logs <m1|m2> [-f] [--tail=N]                        logs de uma máquina
  ./admin.sh env                                                 config de auth efetiva
  ./admin.sh ips                                                 IPs/URLs atuais

  --force: ignora a exigência de sessão válida (automação/CI).
EOF
}

cmd_login() {
  discover_ips
  [[ -n "$M2_IP" ]] || die "M2 não está disponível; inicie a stack antes de validar a sessão."
  local tok origem="http://$M2_IP:8080" body email
  tok="${ALEX_ADMIN_TOKEN:-}"
  if [[ -z "$tok" ]]; then
    tok="$(curl -sf --max-time 2 "$origem/api/admin/dev-login" -X POST 2>/dev/null | jq -r '.token' 2>/dev/null || true)"
    if [[ -n "$tok" && "$tok" != "null" ]]; then
      good "Token obtido automaticamente do endpoint dev-login local."
    else
      tok=""
      read -r -s -p "Cole o JWT da sessão admin Google (sessionStorage alexAccessToken): " tok
      printf '\n'
    fi
  fi
  [[ -n "$tok" ]] || die "nenhum token informado."
  body="$(curl -sf --max-time 10 "$origem/api/admin/session" \
      -H "Authorization: Bearer $tok" 2>/dev/null || true)"
  printf '%s' "$body" | grep -q '"admin"[[:space:]]*:[[:space:]]*true' \
    || die "JWT inválido, expirado ou sem privilégio admin."
  email="$(printf '%s' "$body" | sed -n 's/.*"email"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"
  ( umask 077; cat > "$SESSION_FILE" <<EOF
# Sessão admin central. Gerado em $(date -u +%FT%TZ) — NUNCA commitar.
email=$email
base=$origem
token=$tok
EOF
  )
  good "Sessão validada para $email via $origem"
  good "Token guardado em ${SESSION_FILE#$ROOT/} (chmod 600, ~8h)."
}

cmd_status() {
  say "Status da Stack AlEx Platform v2:"
  # PostgreSQL
  if docker ps --format '{{.Names}}' | grep -q 'db_postgres'; then
    good "PostgreSQL: ativo (127.0.0.1:5432)"
  else
    warn "PostgreSQL: inativo"
  fi
  # Elasticsearch
  if curl -sf --max-time 2 -u "platform_service:524071389196132c973f8335bc5a279820a5c512d38dcedb7a3f68bef60319b0" "http://127.0.0.1:9200/_cluster/health" >/dev/null 2>&1; then
    good "Elasticsearch: ativo (127.0.0.1:9200)"
  else
    warn "Elasticsearch: inativo"
  fi
  # Kibana
  if docker ps --format '{{.Names}}' | grep -q 'kibana'; then
    good "Kibana: ativo (http://localhost:5601)"
  else
    warn "Kibana: inativo"
  fi
  # Ollama
  if curl -sf --max-time 2 "http://127.0.0.1:11434/api/tags" >/dev/null 2>&1; then
    good "Ollama Engine: ativo (http://localhost:11434)"
  else
    warn "Ollama Engine: inativo"
  fi
  # Backend
  if curl -sf --max-time 2 "http://127.0.0.1:8080/api/health" >/dev/null 2>&1; then
    good "Backend Spring Boot API: ativo (http://localhost:8080)"
  else
    warn "Backend Spring Boot API: inativo"
  fi
  # Frontend Proxy
  if curl -sf --max-time 2 "http://127.0.0.1:3000/healthz" >/dev/null 2>&1; then
    good "Frontend Nginx Proxy: ativo (http://localhost:3000)"
  else
    warn "Frontend Nginx Proxy: inativo"
  fi
}

cmd_session() {
  discover_ips
  [[ -f "$SESSION_FILE" ]] || die "sem sessão. Rode: ./admin.sh login"
  local body
  body="$(session_at "http://$M2_IP:8080")"
  [[ -n "$body" ]] || die "sessão inválida/expirada ou stack fora do ar. Refaça: ./admin.sh login"
  good "Sessão válida: $body"
  cmd_env
}

cmd_env() {
  discover_ips
  local cfg
  cfg="$(curl -sf --max-time 8 "http://$M2_IP:8080/api/auth/config" 2>/dev/null || true)"
  if [[ -n "$cfg" ]]; then
    say "Auth efetiva: $cfg"
    printf '%s' "$cfg" | grep -q "599790018760-j3nqa9ke0r88m7f1cs0aoki4aoe7ck18" \
      && good "GOOGLE_CLIENT_ID ativo = o esperado." \
      || warn "GOOGLE_CLIENT_ID diferente do esperado (o Google pode recusar a origem)."
  else
    warn "API fora do ar — não consegui ler /api/auth/config."
  fi
}

cmd_start_all() {
  [[ -x "$ORQUESTRADOR" ]] || die "orquestrador ausente: $ORQUESTRADOR"
  local force="" args=()
  for a in "$@"; do
    if [[ "$a" == "--force" ]]; then force="--force"; else args+=("$a"); fi
  done
  require_session "$force"
  say "LIGANDO TUDO (M1 -> M2)..."
  exec "$ORQUESTRADOR" up "${args[@]+"${args[@]}"}"
}

cmd_stop_all() {
  [[ -x "$ORQUESTRADOR" ]] || die "orquestrador ausente: $ORQUESTRADOR"
  local force="" args=()
  for a in "$@"; do
    if [[ "$a" == "--force" ]]; then force="--force"; else args+=("$a"); fi
  done
  require_session "$force"
  say "DESLIGANDO TUDO (M2 -> M1)..."
  exec "$ORQUESTRADOR" down "${args[@]+"${args[@]}"}"
}

cmd_restart_all() {
  [[ -x "$ORQUESTRADOR" ]] || die "orquestrador ausente: $ORQUESTRADOR"
  local force="" args=()
  for a in "$@"; do
    if [[ "$a" == "--force" ]]; then force="--force"; else args+=("$a"); fi
  done
  require_session "$force"
  say "REINICIANDO TUDO (down + up)..."
  "$ORQUESTRADOR" down "${args[@]+"${args[@]}"}"
  "$ORQUESTRADOR" up "${args[@]+"${args[@]}"}"
}

# ─────────────────────────── DISPATCHER ───────────────────────────
CMD="${1:-help}"
shift || true

case "$CMD" in
  login)         cmd_login ;;
  session)       cmd_session ;;
  logout)        rm -f "$SESSION_FILE"; good "Sessão encerrada (token local apagado)." ;;
  start-all)     cmd_start_all "$@" ;;
  stop-all)      cmd_stop_all "$@" ;;
  restart-all)   cmd_restart_all "$@" ;;
  status)        cmd_status ;;
  logs)          "$ORQUESTRADOR" logs "$@" ;;
  env)           cmd_env ;;
  ips)           "$ORQUESTRADOR" ips ;;
  help|-h|--help) usage ;;
  *)             usage; exit 1 ;;
esac