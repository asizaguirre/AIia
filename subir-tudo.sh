#!/usr/bin/env bash
# subir-tudo.sh — sobe e pára a stack de dados + backend em 2 VMs Multipass.
#
#   M1  maquina1-dados    Postgres + Elasticsearch + Kibana + Logstash
#   M2  maquina2-backend  Ollama (CPU) + API Spring Boot :8080
#
# Uso:
#   ./subir-tudo.sh up [--rebuild-m1] [--skip-models] [--only=m1|m2] [--yes]
#   ./subir-tudo.sh down [--volumes] [--yes]        (para M2 -> M1)
#   ./subir-tudo.sh status                          (healthcheck das 2 máquinas)
#   ./subir-tudo.sh logs <m1|m2> [-f] [--tail=N]
#   ./subir-tudo.sh ips                             (redescobre os IPs via multipass)
#
# Regras:
#   * Roda SEMPRE no host (PC). Usa multipass — não precisa de docker no host.
#   * Ordem obrigatória de subida: M1 -> M2 (o backend depende de Postgres/Elasticsearch da M1).
#   * IPs são descobertos do Multipass a cada execução; não dependem de endereços antigos/fixos.
#   * Este perfil é para testes na rede privada; não publica a API na Internet.
#   * Segredos ficam em .deploy.secrets (chmod 600, gitignored) e são gerados 1x com openssl.
#   * O .env de cada VM é (re)escrito pelo script com os IPs reais — o .env local do PC NÃO é enviado.
set -euo pipefail

# ─────────────────────────── CONFIG ───────────────────────────
ADMIN_EMAIL="${ADMIN_EMAIL:-asizaguirre@gmail.com}"
GOOGLE_CLIENT_ID="${GOOGLE_CLIENT_ID:-800464070591-33nvvitct598mb53dccehl15q8cjm4m9.apps.googleusercontent.com}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SECRETS_FILE="$ROOT/.deploy.secrets"

M1_VM="${M1_VM:-maquina1-dados}"; M1_DIR="maquina1-dados"
M2_VM="${M2_VM:-maquina2-backend}"; M2_DIR="maquina2-backend"

REMOTE_HOME="/home/ubuntu"
M1_REMOTE="$REMOTE_HOME/$M1_DIR"
M2_REMOTE="$REMOTE_HOME/$M2_DIR"

M1_IP=""; M2_IP=""; ADMIN_SOURCE_IP=""
FRONTEND_URL="${FRONTEND_URL:-}"
REBUILD_M1=0; SKIP_MODELS=0; ONLY=""; ASSUME_YES=0; VOLUMES=0
TAIL="80"; FOLLOW=""

# ─────────────────────────── HELPERS ───────────────────────────
if [[ -t 1 ]]; then OK=$'\e[32m'; WARN=$'\e[33m'; ERR=$'\e[31m'; B=$'\e[1m'; R=$'\e[0m'
else OK=""; WARN=""; ERR=""; B=""; R=""; fi
say()  { printf '%s\n' "${B}==>${R} $*"; }
good() { printf '%s\n' "  ${OK}OK${R} $*"; }
warn() { printf '%s\n' "  ${WARN}AVISO${R} $*"; }
bad()  { printf '%s\n' "  ${ERR}ERRO${R} $*" >&2; }
die()  { bad "$*"; exit 1; }

need() { command -v "$1" >/dev/null 2>&1 || die "comando obrigatório ausente no host: $1"; }

vm_exec() { # $1=vm  $2=comando (string única)
  multipass exec "$1" -- bash -c "$2"
}

vm_ip() { # $1=vm  -> imprime o IP primário (primeira linha IPv4 de `multipass info`)
  local ip
  ip="$(multipass info "$1" 2>/dev/null | awk '/IPv4/{print $2; exit}' || true)"
  printf '%s' "$ip"
}

discover_ips() {
  M1_IP="$(vm_ip "$M1_VM")"
  M2_IP="$(vm_ip "$M2_VM")"
  [[ -n "$M1_IP" && -n "$M2_IP" ]] || die "não consegui descobrir os IPs atuais das VMs Multipass."
}

host_source_ip() {
  local source_ip
  source_ip="$(ip -o -4 route get "$1" 2>/dev/null \
    | awk '{for (i = 1; i <= NF; i++) if ($i == "src") {print $(i + 1); exit}}')"
  [[ -n "$source_ip" ]] || die "não consegui descobrir o IP do host usado para acessar $1."
  printf '%s' "$source_ip"
}

confirm() { # $1=pergunta  -> 0 se confirmar
  [[ $ASSUME_YES -eq 1 ]] && return 0
  read -r -p "$1 [s/N] " r
  [[ "$r" =~ ^[SsYy] ]]
}

pre_flight() {
  need multipass
  local vm
  for vm in "$M1_VM" "$M2_VM"; do
    multipass list 2>/dev/null | awk '{print $1}' | grep -qx "$vm" \
      || die "VM '$vm' não existe. Rode 'multipass list' para ver as VMs disponíveis."
    if ! multipass info "$vm" 2>/dev/null | grep -q '^State:[[:space:]]*Running$'; then
      say "Iniciando VM $vm..."
      multipass start "$vm" >/dev/null \
        || die "não consegui iniciar a VM '$vm'. Rode: multipass start $vm"
    fi
    multipass info "$vm" 2>/dev/null | grep -q '^State:[[:space:]]*Running$' \
      || die "VM '$vm' não ficou Running após multipass start."
  done
  discover_ips
  ADMIN_SOURCE_IP="$(host_source_ip "$M1_IP")"
  say "VMs no ar. IPs: M1=$M1_IP  M2=$M2_IP; host admin visto pela rede VM: $ADMIN_SOURCE_IP"
}

ensure_vm_docker() {
  local vm="$1"
  if vm_exec "$vm" "command -v docker >/dev/null && docker compose version >/dev/null 2>&1" >/dev/null 2>&1; then
    good "[$vm] Docker Engine e Compose já instalados."
    return
  fi
  say "[$vm] Instalando Docker Engine e Docker Compose (pacotes Ubuntu)..."
  vm_exec "$vm" "sudo -n apt-get update && sudo -n env DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io docker-compose-v2 curl && sudo -n usermod -aG docker ubuntu && sudo -n systemctl enable --now docker" \
    || die "[$vm] não consegui instalar/iniciar Docker. Confira acesso à Internet da VM e tente novamente."
  vm_exec "$vm" "docker compose version >/dev/null && docker info >/dev/null" \
    || die "[$vm] Docker não ficou pronto após a instalação."
  good "[$vm] Docker Engine e Compose instalados e ativos."
}

# ─────────────────────────── SEGREDOS ───────────────────────────
load_secrets() {
  POSTGRES_PASSWORD=""; JWT_SECRET=""; ELASTIC_PASSWORD=""
  KIBANA_PASSWORD=""; LOGSTASH_ES_PASSWORD=""; LOGSTASH_MONITOR_PASSWORD=""
  PLATFORM_ES_PASSWORD=""
  [[ -f "$SECRETS_FILE" ]] && { set -a; # shellcheck disable=SC1091
                                source "$SECRETS_FILE" 2>/dev/null || true; set +a; }
  local novo=0
  if [[ -z "${POSTGRES_PASSWORD:-}" ]]; then
    POSTGRES_PASSWORD="$(openssl rand -base64 24 | tr -d '\n/+=')"
    novo=1
  fi
  if [[ -z "${JWT_SECRET:-}" ]]; then
    JWT_SECRET="$(openssl rand -hex 32)"
    novo=1
  fi
  if [[ -z "${ELASTIC_PASSWORD:-}" ]]; then
    ELASTIC_PASSWORD="$(openssl rand -hex 32)"
    novo=1
  fi
  if [[ -z "${KIBANA_PASSWORD:-}" ]]; then
    KIBANA_PASSWORD="$(openssl rand -hex 32)"
    novo=1
  fi
  if [[ -z "${LOGSTASH_ES_PASSWORD:-}" ]]; then
    LOGSTASH_ES_PASSWORD="$(openssl rand -hex 32)"
    novo=1
  fi
  if [[ -z "${LOGSTASH_MONITOR_PASSWORD:-}" ]]; then
    LOGSTASH_MONITOR_PASSWORD="$(openssl rand -hex 32)"
    novo=1
  fi
  if [[ -z "${PLATFORM_ES_PASSWORD:-}" ]]; then
    PLATFORM_ES_PASSWORD="$(openssl rand -hex 32)"
    novo=1
  fi
  if [[ $novo -eq 1 ]]; then
    ( umask 077; cat > "$SECRETS_FILE" <<EOF
# Gerado por subir-tudo.sh em $(date -u +%FT%TZ) — NUNCA commitar.
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
JWT_SECRET=${JWT_SECRET}
ELASTIC_PASSWORD=${ELASTIC_PASSWORD}
KIBANA_PASSWORD=${KIBANA_PASSWORD}
LOGSTASH_ES_PASSWORD=${LOGSTASH_ES_PASSWORD}
LOGSTASH_MONITOR_PASSWORD=${LOGSTASH_MONITOR_PASSWORD}
PLATFORM_ES_PASSWORD=${PLATFORM_ES_PASSWORD}
EOF
    )
    good "Segredos gerados e gravados em ${SECRETS_FILE#$ROOT/} (chmod 600)."
  else
    good "Reaproveitando segredos existentes de ${SECRETS_FILE#$ROOT/}."
  fi
}


# ─────────────────────────── TRANSFERÊNCIA ───────────────────────────
sync_dir() { # $1=projeto local  $2=vm  $3=path remoto
  local dir="$1" vm="$2" remote="$3"
  # IMPORTANTE: o multipass é um snap com /tmp privado e sem acesso a pastas ocultas
  # do $HOME. Por isso o tarball vai para um diretório VISÍVEL dentro de $HOME.
  local stage="$HOME/alex-deploy-tmp"
  local tar="$stage/$dir.tgz"
  [[ -d "$ROOT/$dir" ]] || die "pasta local não encontrada: $ROOT/$dir"
  say "[$vm] Enviando $dir (sem .env/.admin.session/build)..."
  mkdir -p "$stage"
  # tar: preserva permissões dos *.sh e não envia segredos nem artefactos.
  tar -czf "$tar" -C "$ROOT" \
      --exclude=".env" --exclude=".env.proxy" --exclude=".admin.session" \
      --exclude="nginx.conf" --exclude="target" --exclude="node_modules" \
      --exclude="__pycache__" --exclude="*.log" \
      "$dir"
  multipass transfer "$tar" "$vm:$REMOTE_HOME/$dir.tgz"
  rm -f "$tar"
  vm_exec "$vm" "tar -xzf $REMOTE_HOME/$dir.tgz -C $REMOTE_HOME && rm -f $REMOTE_HOME/$dir.tgz && chmod +x $remote/*.sh 2>/dev/null; ls $remote/*.sh >/dev/null && echo sincronizado" >/dev/null
  good "[$vm] código sincronizado em $remote"
}

# ─────────────────────────── EXECUÇÃO DESTACADA + POLLING ───────────────────────────
# `multipass exec` pode ficar pendurado depois do comando terminar (a sessão não
# fecha sozinha). Por isso os start.sh rodam DESANEXADOS DENTRO da VM (setsid) e o
# host apenas monitora por healthcheck — nenhuma sessão exec fica viva por minutos.
RUN_LOG="$REMOTE_HOME/start-run.log"
RUN_STATUS="$REMOTE_HOME/start-run.status"

vm_bg() { # $1=vm  $2=dir  $3=args extras -> dispara ./start.sh em background na VM
  local vm="$1" dir="$2" extra="${3:-}"
  local runner runner_arg
  runner="./start.sh ${extra}; result=\$?; printf '%s\\n' \"\$result\" > '$RUN_STATUS'; exit \"\$result\""
  printf -v runner_arg '%q' "$runner"
  vm_exec "$vm" "cd '$dir' && rm -f '$RUN_STATUS' && : > '$RUN_LOG' && (setsid bash -c $runner_arg > '$RUN_LOG' 2>&1 < /dev/null &)"
}

show_remote_log() { # $1=vm  $2=label
  bad "$2 — últimas linhas de $RUN_LOG:"
  vm_exec "$1" "if [[ -s '$RUN_LOG' ]]; then tail -n 25 '$RUN_LOG'; else echo '(log de inicialização vazio ou ausente)'; fi; printf '\\nMarcador de saída: '; cat '$RUN_STATUS' 2>/dev/null || echo ausente; printf '\\nProcessos start.sh:\\n'; ps -eo pid,ppid,stat,etime,args | grep '[s]tart.sh' || true" \
    2>/dev/null | sed 's/^/    /' || true
}

remote_failed() { # $1=vm -> verdadeiro se o start.sh da VM já abortou
  local result
  result="$(vm_exec "$1" "cat '$RUN_STATUS' 2>/dev/null" 2>/dev/null || true)"
  [[ "$result" =~ ^[1-9][0-9]*$ ]]
}

wait_start() { # $1=label $2=vm $3=tentativas $4=intervalo(s)
  local label="$1" vm="$2" tries="$3" pause="$4" result i
  printf '  ... aguardando término de %s' "$label"
  for ((i = 1; i <= tries; i++)); do
    result="$(vm_exec "$vm" "cat '$RUN_STATUS' 2>/dev/null" 2>/dev/null || true)"
    if [[ "$result" =~ ^[0-9]+$ ]]; then
      if [[ "$result" == 0 ]]; then
        printf ' %s\n' "${OK}concluído${R}"
        return 0
      fi
      printf ' %s\n' "${ERR}falhou (código $result)${R}"
      show_remote_log "$vm" "$label"
      return 1
    fi
    printf '.'
    sleep "$pause"
  done
  printf ' %s\n' "${ERR}tempo limite${R}"
  show_remote_log "$vm" "$label"
  return 1
}

wait_http() { # $1=label $2=url $3=tentativas $4=intervalo(s) $5=vm $6=dica $7=usuario:senha (opcional)
  local label="$1" url="$2" tries="$3" pause="$4" vm="$5" dica="${6:-}" auth="${7:-}" i
  printf '  ... aguardando %s' "$label"
  for ((i = 1; i <= tries; i++)); do
    if [[ -n "$auth" ]]; then
      if curl -sf --max-time 5 --user "$auth" "$url" >/dev/null 2>&1; then
        printf ' %s\n' "${OK}OK${R} (${i}x${pause}s)"; return 0
      fi
    elif http_ok "$url"; then
      printf ' %s\n' "${OK}OK${R} (${i}x${pause}s)"; return 0
    fi
    # a cada ~1 min: se o start.sh da VM morreu (build/erro fatal), não espera mais
    if [[ -n "$vm" ]] && (( i % 5 == 0 )) && remote_failed "$vm"; then
      printf ' %s\n' "${ERR}FALHA — o start.sh da VM abortou${R}"
      show_remote_log "$vm" "$label"
      return 1
    fi
    printf '.'
    sleep "$pause"
  done
  printf ' %s\n' "${ERR}FALHA${R}"
  [[ -n "$dica" ]] && warn "$dica"
  show_remote_log "$vm" "$label"
  return 1
}

wait_tcp() { # $1=label $2=host $3=porta $4=tentativas $5=intervalo(s) $6=vm
  local label="$1" host="$2" port="$3" tries="$4" pause="$5" vm="$6" i
  printf '  ... aguardando %s' "$label"
  for ((i = 1; i <= tries; i++)); do
    if tcp_ok "$host" "$port"; then printf ' %s\n' "${OK}OK${R} (${i}x${pause}s)"; return 0; fi
    printf '.'
    sleep "$pause"
  done
  printf ' %s\n' "${ERR}FALHA${R}"
  show_remote_log "$vm" "$label"
  return 1
}

wait_vm_http() { # $1=label $2=vm $3=url $4=tentativas $5=intervalo(s) $6=usuario:senha (opcional)
  local label="$1" vm="$2" url="$3" tries="$4" pause="$5" auth="${6:-}" auth_args="" i
  if [[ -n "$auth" ]]; then auth_args="--user '$auth'"; fi
  printf '  ... aguardando %s' "$label"
  for ((i = 1; i <= tries; i++)); do
    if vm_exec "$vm" "curl -sf --max-time 5 $auth_args '$url' >/dev/null 2>&1"; then
      printf ' %s\n' "${OK}OK${R} (${i}x${pause}s)"
      return 0
    fi
    if (( i % 5 == 0 )) && remote_failed "$vm"; then
      printf ' %s\n' "${ERR}FALHA — o start.sh da VM abortou${R}"
      show_remote_log "$vm" "$label"
      return 1
    fi
    printf '.'
    sleep "$pause"
  done
  printf ' %s\n' "${ERR}FALHA${R}"
  show_remote_log "$vm" "$label"
  return 1
}

wait_vm_command() { # $1=label $2=vm $3=comando $4=tentativas $5=intervalo(s)
  local label="$1" vm="$2" command="$3" tries="$4" pause="$5" i
  printf '  ... aguardando %s' "$label"
  for ((i = 1; i <= tries; i++)); do
    if vm_exec "$vm" "$command" >/dev/null 2>&1; then
      printf ' %s\n' "${OK}OK${R} (${i}x${pause}s)"
      return 0
    fi
    if (( i % 5 == 0 )) && remote_failed "$vm"; then
      printf ' %s\n' "${ERR}FALHA — o start.sh da VM abortou${R}"
      show_remote_log "$vm" "$label"
      return 1
    fi
    printf '.'
    sleep "$pause"
  done
  printf ' %s\n' "${ERR}FALHA${R}"
  show_remote_log "$vm" "$label"
  return 1
}

# ─────────────────────────── MÁQUINA 1 (dados) ───────────────────────────
up_m1() {
  say "[M1] Postgres + Elasticsearch + Kibana + Logstash"
  ensure_vm_docker "$M1_VM"
  sync_dir "$M1_DIR" "$M1_VM" "$M1_REMOTE"
  vm_exec "$M1_VM" "sudo -n $M1_REMOTE/configure-firewall.sh install $M2_IP $ADMIN_SOURCE_IP"
  good "[M1] filtro persistente DOCKER-USER ativo (Postgres/ES: M2; Kibana: host admin)."
  # .env da VM (nunca o do PC). Senha forte já gerada em load_secrets.
  printf '%s\n' \
    "POSTGRES_DB=app_db" \
    "POSTGRES_USER=app_user" \
    "POSTGRES_PASSWORD=${POSTGRES_PASSWORD}" \
    "M1_BIND_IP=${M1_IP}" \
    "POSTGRES_PORT=5432" \
    "ES_PORT=9200" \
    "KIBANA_PORT=5601" \
    "XPACK_SECURITY_ENABLED=true" \
    "ELASTIC_PASSWORD=${ELASTIC_PASSWORD}" \
    "KIBANA_PASSWORD=${KIBANA_PASSWORD}" \
    "LOGSTASH_ES_PASSWORD=${LOGSTASH_ES_PASSWORD}" \
    "LOGSTASH_MONITOR_PASSWORD=${LOGSTASH_MONITOR_PASSWORD}" \
    "PLATFORM_ES_PASSWORD=${PLATFORM_ES_PASSWORD}" \
    'LOGSTASH_SCHEDULE="*/30 * * * * *"' \
    | vm_exec "$M1_VM" "cat > $M1_REMOTE/.env && chmod 600 $M1_REMOTE/.env"
  good "[M1] .env escrito (senha de $((${#POSTGRES_PASSWORD})) chars)."

  local extra=""
  [[ $REBUILD_M1 -eq 1 ]] && extra="--rebuild"
  vm_bg "$M1_VM" "$M1_REMOTE" "$extra"
  say "[M1] Primeiro boot baixa as imagens Docker — pode demorar."
  wait_start "M1" "$M1_VM" 240 5 \
    || die "[M1] start.sh falhou. Veja: ./subir-tudo.sh logs m1"
  wait_vm_http "M1 Elasticsearch autenticado visto pela M2" "$M2_VM" \
    "http://$M1_IP:9200/_cluster/health" 12 5 "platform_service:${PLATFORM_ES_PASSWORD}" \
    || die "[M1] Elasticsearch não está acessível pela M2. Veja: ./subir-tudo.sh logs m1"
  wait_vm_command "M1 Postgres acessível pela M2" "$M2_VM" \
    "timeout 3 bash -c '</dev/tcp/$M1_IP/5432'" 12 5 \
    || die "[M1] Postgres não está acessível pela M2. Veja: ./subir-tudo.sh logs m1"
  wait_http "M1 Kibana (5601)" "http://$M1_IP:5601/api/status" 12 5 "$M1_VM" \
    || warn "[M1] Kibana ainda não responde do host administrador."
  good "[M1] camada de dados no ar."
}

# ─────────────────────────── MÁQUINA 2 (backend) ───────────────────────────
up_m2() {
  say "[M2] Ollama (CPU) + API Spring Boot :8080"
  ensure_vm_docker "$M2_VM"
  say "[M2] Checando Elasticsearch da M1 ($M1_IP)..."
  if ! vm_exec "$M2_VM" "curl -sf --max-time 8 -u 'platform_service:${PLATFORM_ES_PASSWORD}' http://$M1_IP:9200/_cluster/health" >/dev/null 2>&1; then
    die "[M2] ES da M1 inacessível em http://$M1_IP:9200 — suba a M1 primeiro (./subir-tudo.sh up --only=m1)."
  fi
  sync_dir "$M2_DIR" "$M2_VM" "$M2_REMOTE"
  printf '%s\n' \
    "API_BIND_IP=${M2_IP}" \
    "PORT=8080" \
    "ELASTICSEARCH_URL=http://$M1_IP:9200" \
    "ELASTICSEARCH_ENABLED=true" \
    "ELASTICSEARCH_USERNAME=platform_service" \
    "ELASTICSEARCH_PASSWORD=${PLATFORM_ES_PASSWORD}" \
    "POSTGRES_URL=jdbc:postgresql://$M1_IP:5432/app_db" \
    "POSTGRES_USER=app_user" \
    "POSTGRES_PASSWORD=${POSTGRES_PASSWORD}" \
    "OLLAMA_MODEL=qwen2.5:3b" \
    "EMBEDDING_MODEL=nomic-embed-text" \
    "OLLAMA_WARMUP_ENABLED=true" \
    "JWT_SECRET=${JWT_SECRET}" \
    "ADMIN_EMAILS=${ADMIN_EMAIL}" \
    "FRONTEND_URL=${FRONTEND_URL}" \
    "GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID}" \
    | vm_exec "$M2_VM" "cat > $M2_REMOTE/.env && chmod 600 $M2_REMOTE/.env"
  good "[M2] .env escrito (admin=$ADMIN_EMAIL, M1=$M1_IP, CORS frontend=$FRONTEND_URL)."

  local extra=""
  [[ $SKIP_MODELS -eq 1 ]] && extra="--skip-models"
  vm_bg "$M2_VM" "$M2_REMOTE" "$extra"
  wait_start "M2 (build, modelos e healthcheck)" "$M2_VM" 240 15 \
    || die "[M2] start.sh falhou. Veja: ./subir-tudo.sh logs m2"
  wait_http "M2 API após conclusão do start.sh" "http://$M2_IP:8080/api/health" 12 5 "$M2_VM" \
    || die "[M2] API deixou de responder após o start.sh. Veja: ./subir-tudo.sh logs m2"

  local cfg
  cfg="$(curl -sf --max-time 10 "http://$M2_IP:8080/api/auth/config" 2>/dev/null || true)"
  if printf '%s' "$cfg" | grep -q "$GOOGLE_CLIENT_ID"; then
    good "[M2] /api/auth/config devolve o GOOGLE_CLIENT_ID (login Google ligado)."
  else
    warn "[M2] /api/auth/config sem o GOOGLE_CLIENT_ID esperado: ${cfg:-<vazio>}"
  fi

  good "[M2] autenticação exige Google ID token verificado pelo backend."
}

up_all() {
  say "Subindo VMs e serviços na ordem dependente: M1 (dados) -> M2 (backend)."
  up_m1
  up_m2
  resumo
}

# ─────────────────────────── DERRUBAR ───────────────────────────
down_one() { # $1=vm  $2=remote  $3=label  $4=flags
  say "[$3] parando containers..."
  vm_exec "$1" "cd $2 && ./stop.sh $4" >/dev/null 2>&1 \
    && good "[$3] parado." \
    || warn "[$3] stop.sh retornou erro (containers já estavam parados?)"
}

down_all() {
  local flags=""
  if [[ $VOLUMES -eq 1 ]]; then
    printf '%s\n' "${ERR}ATENÇÃO:${R} --volumes APAGA dados (Postgres/ES) e modelos Ollama."
    confirm "Confirma a remoção dos volumes?" || die "cancelado pelo utilizador."
    flags="--volumes --yes"
  fi
  down_one "$M2_VM" "$M2_REMOTE" "M2" "$flags"   # ordem inversa da subida
  down_one "$M1_VM" "$M1_REMOTE" "M1" "$flags"
  say "Stack parada (M2 backend/Ollama, depois M1 PostgreSQL/Elasticsearch/Kibana/Logstash)."
  [[ $VOLUMES -eq 1 ]] && warn "Volumes removidos: o próximo 'up' recria o banco vazio e re-baixa os modelos."
  return 0
}

# ─────────────────────────── STATUS ───────────────────────────
tcp_ok() { timeout 3 bash -c "</dev/tcp/$1/$2" >/dev/null 2>&1; }
http_ok() { curl -sf --max-time 5 "$1" >/dev/null 2>&1; }
mark() { [[ "$1" == OK ]] && printf '%s' "${OK}OK${R}" || printf '%s' "${ERR}FALHA${R}"; }

status_all() {
  discover_ips
  say "multipass:"
  multipass list 2>/dev/null | sed 's/^/  /'
  printf '\n%s\n' "${B}Serviços (visão do host, via IP das VMs)${R}"
  printf '  %-22s %-42s %s\n' "SERVIÇO" "ENDPOINT" "ESTADO"

  local m1_pg m1_es m1_kb m2_api m2_oll
  vm_exec "$M1_VM" "cd '$M1_REMOTE' && docker compose exec -T postgres pg_isready -U app_user -d app_db" \
    >/dev/null 2>&1 && m1_pg=OK || m1_pg=FALHA
  vm_exec "$M1_VM" "cd '$M1_REMOTE' && docker compose exec -T elasticsearch sh -c 'curl -sf --max-time 5 --user \"elastic:\$ELASTIC_PASSWORD\" http://localhost:9200/_cluster/health'" \
    >/dev/null 2>&1 && m1_es=OK || m1_es=FALHA
  http_ok "http://$M1_IP:5601/api/status" && m1_kb=OK || m1_kb=FALHA
  http_ok "http://$M2_IP:8080/api/health" && m2_api=OK || m2_api=FALHA
  vm_exec "$M2_VM" "docker exec ollama_cuda ollama list" >/dev/null 2>&1 \
    && m2_oll=OK || m2_oll=FALHA

  printf '  %-22s %-42s %s\n' "M1 Postgres"      "$M1_IP:5432"                   "$(mark $m1_pg)"
  printf '  %-22s %-42s %s\n' "M1 Elasticsearch" "http://$M1_IP:9200"             "$(mark $m1_es)"
  printf '  %-22s %-42s %s\n' "M1 Kibana"        "http://$M1_IP:5601"             "$(mark $m1_kb)"
  printf '  %-22s %-42s %s\n' "M2 API+admin"     "http://$M2_IP:8080/api/health"  "$(mark $m2_api)"
  printf '  %-22s %-42s %s\n' "M2 Ollama"        "(rede interna Docker)"           "$(mark $m2_oll)"

  printf '\n%s\n' "${B}Containers por VM${R}"
  local vm
  for vm in "$M1_VM" "$M2_VM"; do
    printf '  --- %s ---\n' "$vm"
    vm_exec "$vm" "docker ps --format '    {{.Names}} | {{.Status}} | {{.Ports}}'" 2>/dev/null \
      || printf '    (docker indisponível nesta VM)\n'
  done

  [[ "$m1_pg" == OK && "$m1_es" == OK && "$m2_api" == OK && "$m2_oll" == OK ]]
}


# ─────────────────────────── LOGS / IPS ───────────────────────────
logs_vm() { # $1=m1|m2
  case "$1" in
    m1) vm_exec "$M1_VM" "if [[ -s '$RUN_LOG' ]]; then echo '--- start.sh (inicialização) ---'; tail -n $TAIL '$RUN_LOG'; else echo '--- start.sh: log vazio ou ausente ---'; fi; echo '--- containers M1 ---'; cd '$M1_REMOTE' && docker compose logs --tail=$TAIL $FOLLOW" ;;
    m2) vm_exec "$M2_VM" "if [[ -s '$RUN_LOG' ]]; then echo '--- start.sh (inicialização) ---'; tail -n $TAIL '$RUN_LOG'; else echo '--- start.sh: log vazio ou ausente ---'; fi; echo '--- containers M2 ---'; cd '$M2_REMOTE' && docker compose logs --tail=$TAIL $FOLLOW" ;;
    *)  die "use: ./subir-tudo.sh logs <m1|m2> [-f]" ;;
  esac
}

print_ips() {
  discover_ips
  printf 'M1  %-14s %s\n' "$M1_VM" "$M1_IP"
  printf 'M2  %-14s %s\n' "$M2_VM" "$M2_IP"
  printf '\nAcesso a partir do PC (NUNCA use localhost):\n'
  printf '  Elasticsearch  http://%s:9200/_cluster/health\n' "$M1_IP"
  printf '  Kibana         http://%s:5601\n' "$M1_IP"
  printf '  API/Admin LAN  http://%s:8080/api/health\n' "$M2_IP"
  printf '  API mobile/PC  indisponível fora da rede privada (TLS/publicação ainda não configurados)\n'
}

# ─────────────────────────── RESUMO / AJUDA ───────────────────────────
resumo() {
  printf '\n%s\n' "${B}=== STACK NO AR ===${R}"
  printf '  M1 dados    : ES http://%s:9200  |  Kibana http://%s:5601\n' "$M1_IP" "$M1_IP"
  printf '  M2 backend  : http://%s:8080/api/health  (rede privada de teste)\n' "$M2_IP"
  printf '  Frontend    : app externo futuro; API ainda não publicada na Internet\n'
  printf '\n  Admin       : %s  (botão "Entrar com Google" ou ./admin.sh login)\n' "$ADMIN_EMAIL"
  printf '  Sessão      : ./admin.sh login && ./admin.sh session\n'
  printf '  Parar tudo  : ./admin.sh stop-all   (ou ./subir-tudo.sh down)\n\n'
}

usage() {
  cat <<'EOF'
subir-tudo.sh — stack de dados + backend em 2 VMs Multipass

  ./subir-tudo.sh up [--rebuild-m1] [--skip-models] [--only=m1|m2] [--yes]
      Inicia as VMs necessárias, instala Docker se faltar e sobe M1 -> M2,
      aguardando cada start.sh
      terminar e validar saúde antes de iniciar a máquina dependente seguinte.

  ./subir-tudo.sh down [--volumes] [--yes]
      Para M2 -> M1. --volumes APAGA dados/modelos (pede confirmação).

  ./subir-tudo.sh status                    healthcheck das 2 VMs + containers
  ./subir-tudo.sh logs <m1|m2> [-f] [--tail=N]
  ./subir-tudo.sh ips                       IPs atuais + URLs de acesso

  Sessão de administração (host): ./admin.sh login && ./admin.sh start-all
EOF
}

# ─────────────────────────── MAIN ───────────────────────────
CMD="${1:-help}"
shift || true
LOGS_VM=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --rebuild-m1|--rebuild) REBUILD_M1=1 ;;
    --skip-models)          SKIP_MODELS=1 ;;
    --volumes|-v)           VOLUMES=1 ;;
    --yes|-y)               ASSUME_YES=1 ;;
    --only=*)               ONLY="${1#*=}" ;;
    --only)                 shift; ONLY="${1:-}" ;;
    --tail=*)               TAIL="${1#*=}" ;;
    --tail)                 shift; TAIL="${1:-80}" ;;
    -f|--follow)            FOLLOW="-f" ;;
    m1|m2)                  LOGS_VM="$1" ;;
    -h|--help)              CMD="help" ;;
    *)                      die "opção desconhecida: $1 (use -h)" ;;
  esac
  shift || break
done

# ajuda não exige multipass
case "$CMD" in help|-h|--help) usage; exit 0 ;; esac
need multipass
need ip

case "$CMD" in
  up)
    need curl
    need openssl
    pre_flight
    load_secrets
    case "$ONLY" in
      ""|all) up_all ;;
      m1)     up_m1 ;;
      m2)     up_m2 ;;
      *)      die "--only aceita m1 ou m2" ;;
    esac
    ;;
  down)
    discover_ips
    down_all
    ;;
  status)
    status_all
    ;;
  logs)
    logs_vm "${LOGS_VM:-m2}"
    ;;
  ips)
    print_ips
    ;;
  help|-h|--help)
    usage
    ;;
  *)
    usage
    exit 1
    ;;
esac
