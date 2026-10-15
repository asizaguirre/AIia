#!/usr/bin/env bash
# admin.sh — SESSÃO DE ADMINISTRAÇÃO CENTRAL (roda no host/PC).
# Administra a stack de duas VMs Multipass e valida sessões JWT emitidas pelo backend.
#
# Uso:
#   ./admin.sh login                 # valida/salva um JWT emitido após login Google
#   ./admin.sh session               # valida o JWT guardado (admin:true)
#   ./admin.sh logout                # encerra a sessão local (apaga .admin.session)
#   ./admin.sh start-all [--yes] [--rebuild-m1] [--skip-models]
#   ./admin.sh stop-all  [--volumes] [--yes]
#   ./admin.sh restart-all [--yes]
#   ./admin.sh status                # healthcheck das 2 máquinas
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

vm_ip() { multipass info "$1" 2>/dev/null | awk '/IPv4/{print $2; exit}' || true; }
discover_ips() {
  M1_IP="$(vm_ip "$M1_VM")"
  M2_IP="$(vm_ip "$M2_VM")"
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
  ./admin.sh status                                              healthcheck das 2 VMs
  ./admin.sh logs <m1|m2> [-f] [--tail=N]                        logs de uma VM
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
    read -r -s -p "Cole o JWT da sessão admin Google (sessionStorage alexAccessToken): " tok
    printf '\n'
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
  good "Sessão Google validada para $email via $origem"
  good "Token guardado em ${SESSION_FILE#$ROOT/} (chmod 600, ~8h)."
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
    printf '%s' "$cfg" | grep -q "800464070591-33nvvitct598mb53dccehl15q8cjm4m9" \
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
  status)        "$ORQUESTRADOR" status ;;
  logs)          "$ORQUESTRADOR" logs "$@" ;;
  env)           cmd_env ;;
  ips)           "$ORQUESTRADOR" ips ;;
  help|-h|--help) usage ;;
  *)             usage; exit 1 ;;
esac
