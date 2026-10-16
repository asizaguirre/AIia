#!/usr/bin/env bash
# subir-tudo.sh — Sobe e pára a stack de dados + backend + frontend em 3 VMs Multipass.
#   VM1  maquina1-dados      Postgres + Elasticsearch + Kibana + Logstash
#   VM2  maquina2-backend    Ollama (CPU/CUDA) + API Spring Boot :8080
#   VM3  maquina3-frontend   Proxy Nginx / Frontend (:3000)
set -euo pipefail

ADMIN_EMAIL="${ADMIN_EMAIL:-asizaguirre@gmail.com}"
GOOGLE_CLIENT_ID="${GOOGLE_CLIENT_ID:-599790018760-j3nqa9ke0r88m7f1cs0aoki4aoe7ck18.apps.googleusercontent.com}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SECRETS_FILE="$ROOT/.deploy.secrets"

VM1="${VM1:-maquina1-dados}"; VM1_DIR="maquina1-dados"
VM2="${VM2:-maquina2-backend}"; VM2_DIR="maquina2-backend"
VM3="${VM3:-maquina3-frontend}"; VM3_DIR="maquina3-frontend"

REMOTE_HOME="/home/ubuntu"
VM1_REMOTE="$REMOTE_HOME/$VM1_DIR"
VM2_REMOTE="$REMOTE_HOME/$VM2_DIR"
VM3_REMOTE="$REMOTE_HOME/$VM3_DIR"

VM1_IP=""; VM2_IP=""; VM3_IP=""; ADMIN_SOURCE_IP=""
REBUILD_M1=0; SKIP_MODELS=0; ONLY=""; ASSUME_YES=0; VOLUMES=0

if [[ -t 1 ]]; then OK=$'\e[32m'; WARN=$'\e[33m'; ERR=$'\e[31m'; B=$'\e[1m'; R=$'\e[0m'
else OK=""; WARN=""; ERR=""; B=""; R=""; fi
say()  { printf '%s\n' "${B}==>${R} $*"; }
good() { printf '%s\n' "  ${OK}OK${R} $*"; }
warn() { printf '%s\n' "  ${WARN}AVISO${R} $*"; }
bad()  { printf '%s\n' "  ${ERR}ERRO${R} $*" >&2; }
die()  { bad "$*"; exit 1; }

need() { command -v "$1" >/dev/null 2>&1 || die "comando obrigatório ausente no host: $1"; }

vm_exec() { multipass exec "$1" -- bash -c "$2"; }

vm_ip() {
  local ip
  ip="$(multipass info "$1" 2>/dev/null | awk '/IPv4/{print $2; exit}' || true)"
  printf '%s' "$ip"
}

discover_ips() {
  VM1_IP="$(vm_ip "$VM1")"
  VM2_IP="$(vm_ip "$VM2")"
  VM3_IP="$(vm_ip "$VM3")"
  [[ -n "$VM1_IP" && -n "$VM2_IP" ]] || die "não consegui descobrir os IPs atuais das VMs principais."
}

host_source_ip() {
  local source_ip
  source_ip="$(ip -o -4 route get "$1" 2>/dev/null \
    | awk '{for (i = 1; i <= NF; i++) if ($i == "src") {print $(i + 1); exit}}')"
  [[ -n "$source_ip" ]] || die "não consegui descobrir o IP do host usado para acessar $1."
  printf '%s' "$source_ip"
}

pre_flight() {
  need multipass
  local vm
  for vm in "$VM1" "$VM2" "$VM3"; do
    multipass list 2>/dev/null | awk '{print $1}' | grep -qx "$vm" \
      || die "VM '$vm' não existe. Rode 'multipass list' ou crie-a com 'multipass launch'."
    if ! multipass info "$vm" 2>/dev/null | grep -q '^State:[[:space:]]*Running$'; then
      say "Iniciando VM $vm..."
      multipass start "$vm" >/dev/null \
        || die "não consegui iniciar a VM '$vm'."
    fi
  done
  discover_ips
  ADMIN_SOURCE_IP="$(host_source_ip "$VM1_IP")"
  say "VMs no ar. IPs: VM1=$VM1_IP | VM2=$VM2_IP | VM3=${VM3_IP:-não obtido}"
}

ensure_vm_docker() {
  local vm="$1"
  if vm_exec "$vm" "command -v docker >/dev/null && docker compose version >/dev/null 2>&1" >/dev/null 2>&1; then
    good "[$vm] Docker Engine e Compose já instalados."
    return
  fi
  say "[$vm] Instalando Docker Engine e Docker Compose..."
  vm_exec "$vm" "sudo apt-get update && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io docker-compose-v2 curl && sudo usermod -aG docker ubuntu && sudo systemctl enable --now docker" \
    || die "[$vm] falha ao instalar Docker."
  good "[$vm] Docker instalado com sucesso."
}

load_secrets() {
  POSTGRES_PASSWORD=""; JWT_SECRET=""; ELASTIC_PASSWORD=""; KIBANA_PASSWORD=""
  LOGSTASH_ES_PASSWORD=""; LOGSTASH_MONITOR_PASSWORD=""; PLATFORM_ES_PASSWORD=""
  [[ -f "$SECRETS_FILE" ]] && { set -a; source "$SECRETS_FILE" 2>/dev/null || true; set +a; }
  local novo=0
  [[ -z "${POSTGRES_PASSWORD:-}" ]] && { POSTGRES_PASSWORD="$(openssl rand -base64 24 | tr -d '\n/+=')"; novo=1; }
  [[ -z "${JWT_SECRET:-}" ]] && { JWT_SECRET="$(openssl rand -hex 32)"; novo=1; }
  [[ -z "${ELASTIC_PASSWORD:-}" ]] && { ELASTIC_PASSWORD="$(openssl rand -hex 32)"; novo=1; }
  [[ -z "${KIBANA_PASSWORD:-}" ]] && { KIBANA_PASSWORD="$(openssl rand -hex 32)"; novo=1; }
  [[ -z "${LOGSTASH_ES_PASSWORD:-}" ]] && { LOGSTASH_ES_PASSWORD="$(openssl rand -hex 32)"; novo=1; }
  [[ -z "${LOGSTASH_MONITOR_PASSWORD:-}" ]] && { LOGSTASH_MONITOR_PASSWORD="$(openssl rand -hex 32)"; novo=1; }
  [[ -z "${PLATFORM_ES_PASSWORD:-}" ]] && { PLATFORM_ES_PASSWORD="$(openssl rand -hex 32)"; novo=1; }

  if [[ $novo -eq 1 ]]; then
    ( umask 077; cat > "$SECRETS_FILE" <<EOF
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
JWT_SECRET=${JWT_SECRET}
ELASTIC_PASSWORD=${ELASTIC_PASSWORD}
KIBANA_PASSWORD=${KIBANA_PASSWORD}
LOGSTASH_ES_PASSWORD=${LOGSTASH_ES_PASSWORD}
LOGSTASH_MONITOR_PASSWORD=${LOGSTASH_MONITOR_PASSWORD}
PLATFORM_ES_PASSWORD=${PLATFORM_ES_PASSWORD}
EOF
    )
    good "Segredos gerados e gravados em ${SECRETS_FILE#$ROOT/}."
  else
    good "Reaproveitando segredos existentes."
  fi
}

sync_dir() {
  local dir="$1" vm="$2" remote="$3"
  local stage="$HOME/alex-deploy-tmp"
  local tar="$stage/$dir.tgz"
  [[ -d "$ROOT/$dir" ]] || die "pasta local não encontrada: $ROOT/$dir"
  say "[$vm] Enviando $dir..."
  mkdir -p "$stage"
  tar -czf "$tar" -C "$ROOT" \
      --exclude=".env" --exclude=".env.proxy" --exclude=".admin.session" \
      --exclude="nginx.conf" --exclude="target" --exclude="node_modules" \
      --exclude="__pycache__" --exclude="*.log" \
      "$dir"
  multipass transfer "$tar" "$vm:$REMOTE_HOME/$dir.tgz"
  rm -f "$tar"
  vm_exec "$vm" "tar -xzf $REMOTE_HOME/$dir.tgz -C $REMOTE_HOME && rm -f $REMOTE_HOME/$dir.tgz && chmod +x $remote/*.sh 2>/dev/null" >/dev/null
  good "[$vm] Código sincronizado em $remote"
}

up_vm1() {
  say "[VM1] Subindo Camada de Dados (Postgres + ES + Kibana + Logstash)"
  ensure_vm_docker "$VM1"
  sync_dir "$VM1_DIR" "$VM1" "$VM1_REMOTE"
  vm_exec "$VM1" "sudo $VM1_REMOTE/configure-firewall.sh install $VM2_IP $ADMIN_SOURCE_IP"

  printf '%s\n' \
    "POSTGRES_DB=app_db" \
    "POSTGRES_USER=app_user" \
    "POSTGRES_PASSWORD=${POSTGRES_PASSWORD}" \
    "M1_BIND_IP=${VM1_IP}" \
    "POSTGRES_PORT=5432" \
    "ES_PORT=9200" \
    "KIBANA_PORT=5601" \
    "XPACK_SECURITY_ENABLED=true" \
    "ELASTIC_PASSWORD=${ELASTIC_PASSWORD}" \
    "KIBANA_PASSWORD=${KIBANA_PASSWORD}" \
    "LOGSTASH_ES_PASSWORD=${LOGSTASH_ES_PASSWORD}" \
    "LOGSTASH_MONITOR_PASSWORD=${LOGSTASH_MONITOR_PASSWORD}" \
    "PLATFORM_ES_PASSWORD=${PLATFORM_ES_PASSWORD}" \
    | vm_exec "$VM1" "cat > $VM1_REMOTE/.env && chmod 600 $VM1_REMOTE/.env"

  local extra=""
  [[ $REBUILD_M1 -eq 1 ]] && extra="--rebuild"
  vm_exec "$VM1" "cd '$VM1_REMOTE' && ./start.sh $extra"
  good "[VM1] Dados operacionais prontos."
}

up_vm2() {
  say "[VM2] Subindo Backend e IA (Ollama + API Spring Boot)"
  ensure_vm_docker "$VM2"
  sync_dir "$VM2_DIR" "$VM2" "$VM2_REMOTE"

  printf '%s\n' \
    "API_BIND_IP=${VM2_IP}" \
    "PORT=8080" \
    "ELASTICSEARCH_URL=http://$VM1_IP:9200" \
    "ELASTICSEARCH_ENABLED=true" \
    "ELASTICSEARCH_USERNAME=platform_service" \
    "ELASTICSEARCH_PASSWORD=${PLATFORM_ES_PASSWORD}" \
    "POSTGRES_URL=jdbc:postgresql://$VM1_IP:5432/app_db" \
    "POSTGRES_USER=app_user" \
    "POSTGRES_PASSWORD=${POSTGRES_PASSWORD}" \
    "OLLAMA_MODEL=qwen2.5:3b" \
    "EMBEDDING_MODEL=nomic-embed-text" \
    "JWT_SECRET=${JWT_SECRET}" \
    "ADMIN_EMAILS=${ADMIN_EMAIL}" \
    "GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID}" \
    | vm_exec "$VM2" "cat > $VM2_REMOTE/.env && chmod 600 $VM2_REMOTE/.env"

  local extra=""
  [[ $SKIP_MODELS -eq 1 ]] && extra="--skip-models"
  vm_exec "$VM2" "cd '$VM2_REMOTE' && ./start.sh $extra"
  good "[VM2] Backend pronto e modelos garantidos."
}

sync_local_frontend_hosts() {
  local old_ip temporary
  old_ip="$(awk '
    $1 !~ /^#/ {
      for (i = 2; i <= NF && $i !~ /^#/; i++) {
        if ($i == "aiex.com") print $1
      }
    }
  ' /etc/hosts)"
  if [[ -z "$old_ip" ]]; then
    warn "nenhuma entrada local de aiex.com em /etc/hosts; DNS público não foi alterado."
    return
  fi
  if [[ "$old_ip" == "$VM3_IP" ]]; then
    good "aiex.com já aponta localmente para a VM3 ($VM3_IP)."
    return
  fi
  if [[ ! "$VM3_IP" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
    die "IP inválido para atualizar a entrada local de aiex.com: '$VM3_IP'."
  fi
  if ! command -v sudo >/dev/null 2>&1; then
    warn "sudo não está disponível; a entrada local de aiex.com não foi atualizada."
    return 1
  fi
  if ! sudo -v; then
    warn "permissão sudo não concedida; a entrada local de aiex.com não foi atualizada."
    return 1
  fi
  temporary="$(mktemp)" || {
    warn "não consegui criar arquivo temporário para /etc/hosts."
    return 1
  }
  if ! awk -v ip="$VM3_IP" '
    {
      line = $0
      comment = ""
      hash = index(line, "#")
      if (hash) {
        comment = substr(line, hash)
        line = substr(line, 1, hash - 1)
      }
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", line)
      if (line == "") {
        print $0
        next
      }
      count = split(line, fields, /[[:space:]]+/)
      output = fields[1]
      aliases = 0
      matched = 0
      for (i = 2; i <= count; i++) {
        if (fields[i] == "aiex.com") {
          matched = 1
        } else {
          output = output "\t" fields[i]
          aliases++
        }
      }
      if (!matched) {
        print $0
      } else if (aliases > 0) {
        print output (comment == "" ? "" : "\t" comment)
      }
    }
    END {
      printf "%s\taiex.com\t# managed by subir-tudo.sh\n", ip
    }
  ' /etc/hosts > "$temporary"; then
    rm -f "$temporary"
    warn "não foi possível preparar a nova configuração local de hosts."
    return 1
  fi
  if ! sudo install -o root -g root -m 644 "$temporary" /etc/hosts; then
    rm -f "$temporary"
    warn "não foi possível atualizar /etc/hosts."
    return 1
  fi
  rm -f "$temporary"
  good "Entrada local atualizada: aiex.com -> $VM3_IP."
}

sync_current_frontend_hosts() {
  need multipass
  if ! multipass info "$VM3" 2>/dev/null | grep -q '^State:[[:space:]]*Running$'; then
    die "a VM3 está desligada; inicie-a antes de sincronizar a entrada local."
  fi
  VM3_IP="$(vm_ip "$VM3")"
  [[ -n "$VM3_IP" ]] || die "não consegui descobrir o IP atual da VM3."
  sync_local_frontend_hosts || die "não foi possível sincronizar a entrada local de aiex.com."
  print_ips
}

up_vm3() {
  say "[VM3] Subindo Proxy Frontend Nginx"
  ensure_vm_docker "$VM3"
  sync_dir "$VM3_DIR" "$VM3" "$VM3_REMOTE"

  printf '%s\n' \
    "FRONTEND_PORT=3000" \
    "BACKEND_URL=http://$VM2_IP:8080" \
    | vm_exec "$VM3" "cat > $VM3_REMOTE/.env.proxy && chmod 600 $VM3_REMOTE/.env.proxy"

  vm_exec "$VM3" "cd '$VM3_REMOTE' && ./start.sh"
  good "[VM3] Proxy frontend no ar."
  if ! sync_local_frontend_hosts; then
    warn "proxy está no ar, mas a origem aiex.com pode continuar apontando para outro IP."
  fi
}

up_all() {
  say "Iniciando subida sequencial: VM1 -> VM2 -> VM3"
  up_vm1
  up_vm2
  up_vm3
  say "=== STACK COMPLETA NO AR ==="
  print_ips
}

down_all() {
  say "Parando stack em ordem reversa: VM3 -> VM2 -> VM1 (diretamente via Docker Compose)"
  local down_flags=""
  [[ $VOLUMES -eq 1 ]] && down_flags="-v"

  if multipass info "$VM3" >/dev/null 2>&1 \
      && multipass info "$VM3" | grep -q '^State:[[:space:]]*Running$'; then
    vm_exec "$VM3" "if [[ -d '$VM3_REMOTE' ]]; then cd '$VM3_REMOTE' && docker compose --env-file .env.proxy down $down_flags; else echo 'Frontend ainda não implantado; ignorando.'; fi" \
      || die "falha ao parar o proxy na $VM3."
  fi
  if multipass info "$VM2" >/dev/null 2>&1 \
      && multipass info "$VM2" | grep -q '^State:[[:space:]]*Running$'; then
    vm_exec "$VM2" "if [[ -d '$VM2_REMOTE' ]]; then cd '$VM2_REMOTE' && docker compose down $down_flags; else echo 'Backend ainda não implantado; ignorando.'; fi" \
      || die "falha ao parar o backend na $VM2."
  fi
  if multipass info "$VM1" >/dev/null 2>&1 \
      && multipass info "$VM1" | grep -q '^State:[[:space:]]*Running$'; then
    vm_exec "$VM1" "if [[ -d '$VM1_REMOTE' ]]; then cd '$VM1_REMOTE' && docker compose down $down_flags; else echo 'Dados ainda não implantados; ignorando.'; fi" \
      || die "falha ao parar a camada de dados na $VM1."
  fi

  if [[ $VOLUMES -eq 1 ]]; then
    warn "Containers parados e volumes removidos (--volumes); dados/modelos persistidos foram apagados."
  else
    say "Containers parados. Volumes e dados foram preservados."
  fi
}

print_ips() {
  VM1_IP="$(vm_ip "$VM1")"
  VM2_IP="$(vm_ip "$VM2")"
  VM3_IP="$(vm_ip "$VM3")"
  local resolved_ip=""
  if command -v getent >/dev/null 2>&1; then
    resolved_ip="$(getent ahostsv4 aiex.com 2>/dev/null | awk 'NR == 1 {print $1}')"
  fi
  printf '\nEndpoints Principais:\n'
  if [[ -n "$VM1_IP" ]]; then
    printf '  VM1 Data (Postgres/ES/Kibana): http://%s:5601\n' "$VM1_IP"
  else
    printf '  VM1 Data:                     desligada ou sem IP\n'
  fi
  if [[ -n "$VM2_IP" ]]; then
    printf '  VM2 Backend API:               http://%s:8080/api/health\n' "$VM2_IP"
  else
    printf '  VM2 Backend API:               desligada ou sem IP\n'
  fi
  if [[ -n "$VM3_IP" ]]; then
    printf '  VM3 Frontend Proxy:            http://%s:3000\n' "$VM3_IP"
  else
    printf '  VM3 Frontend Proxy:            desligada ou sem IP\n'
  fi
  if [[ -n "$resolved_ip" ]]; then
    printf '  DNS aiex.com:                  %s\n' "$resolved_ip"
  else
    warn "aiex.com não resolve neste host."
  fi
  if [[ -n "$resolved_ip" && -n "$VM3_IP" && "$resolved_ip" != "$VM3_IP" ]]; then
    warn "aiex.com resolve para $resolved_ip; VM3 está em $VM3_IP."
    warn "Verifique DNS/hosts e, se usar acesso externo, encaminhamento/firewall da porta 3000."
  elif [[ -n "$resolved_ip" && -n "$VM3_IP" ]]; then
    good "DNS aiex.com aponta diretamente para a VM3."
  elif [[ -z "$resolved_ip" && -n "$VM3_IP" ]]; then
    warn "Para teste local, associe aiex.com a $VM3_IP no arquivo hosts do cliente."
  elif [[ -z "$resolved_ip" ]]; then
    warn "Inicie a VM3 para obter o endereço privado do proxy."
  fi
}

component_values() {
  case "$1" in
    vm1) printf '%s\n' "$VM1" "$VM1_REMOTE" ;;
    vm2) printf '%s\n' "$VM2" "$VM2_REMOTE" ;;
    vm3) printf '%s\n' "$VM3" "$VM3_REMOTE" ;;
    *) die "componente inválido: $1" ;;
  esac
}

start_component() {
  local component="$1"
  pre_flight
  load_secrets
  case "$component" in
    vm1) up_vm1 ;;
    vm2) up_vm2 ;;
    vm3) up_vm3 ;;
    *) die "componente inválido: $component" ;;
  esac
}

stop_component() {
  local component="$1" vm remote compose_prefix="" down_flags=""
  local -a values=()
  mapfile -t values < <(component_values "$component")
  vm="${values[0]}"; remote="${values[1]}"
  [[ $VOLUMES -eq 1 ]] && down_flags="-v"
  [[ "$component" == vm3 ]] && compose_prefix="docker compose --env-file .env.proxy" \
    || compose_prefix="docker compose"
  need multipass
  if ! multipass info "$vm" >/dev/null 2>&1; then
    warn "VM '$vm' não existe; nada para parar."
    return
  fi
  if ! multipass info "$vm" | grep -q '^State:[[:space:]]*Running$'; then
    warn "VM '$vm' já está parada."
    return
  fi
  vm_exec "$vm" "if [[ -d '$remote' ]]; then cd '$remote' && $compose_prefix down $down_flags; else echo 'Pasta remota não encontrada: $remote' >&2; exit 1; fi" \
    || die "falha ao parar o componente $component na $vm."
  good "[$vm] containers parados; volumes preservados, exceto se --volumes foi informado."
}

stop_vms() {
  need multipass
  say "Parando containers e desligando as VMs (dados persistidos preservados)..."
  down_all
  local vm
  for vm in "$VM3" "$VM2" "$VM1"; do
    if multipass info "$vm" >/dev/null 2>&1 \
        && multipass info "$vm" | grep -q '^State:[[:space:]]*Running$'; then
      multipass stop "$vm" || die "falha ao desligar a VM $vm."
      good "[$vm] desligada."
    fi
  done
}

show_status() {
  need multipass
  printf '\nEstado das VMs:\n'
  multipass list
  local component vm remote compose_prefix
  local -a values=()
  for component in vm1 vm2 vm3; do
    mapfile -t values < <(component_values "$component")
    vm="${values[0]}"; remote="${values[1]}"
    [[ "$component" == vm3 ]] && compose_prefix="docker compose --env-file .env.proxy" \
      || compose_prefix="docker compose"
    printf '\nContainers em %s:\n' "$vm"
    if multipass info "$vm" >/dev/null 2>&1 \
        && multipass info "$vm" | grep -q '^State:[[:space:]]*Running$'; then
      vm_exec "$vm" "if [[ -d '$remote' ]]; then cd '$remote' && $compose_prefix ps; else echo 'Projeto ainda não implantado.'; fi" \
        || warn "não foi possível consultar os containers de $vm."
    else
      printf '  VM desligada ou inexistente.\n'
    fi
  done
  printf '\n'
  print_ips
}

logs_component() {
  local component="$1" volume="$2" follow="$3" service_choice="$4"
  local vm remote compose_prefix services="" tail_count="$volume" follow_flag=""
  local -a values=()
  mapfile -t values < <(component_values "$component")
  vm="${values[0]}"; remote="${values[1]}"
  case "$volume" in
    verbose) tail_count=all ;;
    100|500|all) tail_count="$volume" ;;
    *) die "volume de log inválido." ;;
  esac
  [[ "$follow" == yes ]] && follow_flag="--follow"
  case "$component:$service_choice" in
    vm1:all) services="" ;;
    vm1:postgres) services="postgres" ;;
    vm1:elasticsearch) services="elasticsearch" ;;
    vm1:kibana) services="kibana" ;;
    vm1:logstash) services="logstash" ;;
    vm2:all) services="" ;;
    vm2:backend) services="backend_rag_admin" ;;
    vm2:ollama) services="ollama" ;;
    vm3:all) services="" ;;
    vm3:frontend) services="frontend" ;;
    *) die "serviço inválido para o componente escolhido." ;;
  esac
  [[ "$component" == vm3 ]] && compose_prefix="docker compose --env-file .env.proxy" \
    || compose_prefix="docker compose"
  need multipass
  if ! multipass info "$vm" >/dev/null 2>&1 \
      || ! multipass info "$vm" | grep -q '^State:[[:space:]]*Running$'; then
    die "a VM $vm está desligada. Inicie a stack antes de consultar logs."
  fi
  if [[ -n "$services" ]]; then
    vm_exec "$vm" "cd '$remote' && $compose_prefix logs --no-color --timestamps --tail='$tail_count' $follow_flag $services"
  else
    vm_exec "$vm" "cd '$remote' && $compose_prefix logs --no-color --timestamps --tail='$tail_count' $follow_flag"
  fi
}

menu_choice() {
  local prompt="$1" answer
  read -r -p "$prompt" answer || return 1
  printf '%s' "$answer"
}

select_component() {
  local action="$1" choice
  printf '\nComponente:\n  1 - Dados (VM1)\n  2 - Backend/IA (VM2)\n  3 - Frontend/proxy (VM3)\n  0 - Cancelar\n'
  choice="$(menu_choice 'Escolha: ')" || return 1
  case "$choice" in
    1)
      if [[ "$action" == start ]]; then start_component vm1; else stop_component vm1; fi
      ;;
    2)
      if [[ "$action" == start ]]; then start_component vm2; else stop_component vm2; fi
      ;;
    3)
      if [[ "$action" == start ]]; then start_component vm3; else stop_component vm3; fi
      ;;
    0) say "Operação cancelada." ;;
    *) warn "opção inválida." ;;
  esac
}

show_logs_menu() {
  local component_choice volume_choice follow_choice service_choice component volume follow
  printf '\nLogs de qual máquina?\n  1 - Dados (PostgreSQL, Elasticsearch, Kibana, Logstash)\n  2 - Backend/IA (API Spring Boot, Ollama)\n  3 - Frontend/proxy (Nginx)\n  4 - Todas (somente snapshot; sem follow)\n  0 - Cancelar\n'
  component_choice="$(menu_choice 'Escolha: ')" || return
  case "$component_choice" in
    1) component=vm1 ;;
    2) component=vm2 ;;
    3) component=vm3 ;;
    4) component=all ;;
    0) say "Consulta cancelada."; return ;;
    *) warn "opção inválida."; return ;;
  esac
  printf '\nQuantidade de saída:\n  1 - Últimas 100 linhas\n  2 - Últimas 500 linhas\n  3 - Verbose (todo o histórico disponível)\n'
  volume_choice="$(menu_choice 'Escolha: ')" || return
  case "$volume_choice" in
    1) volume=100 ;;
    2) volume=500 ;;
    3) volume=verbose ;;
    *) warn "opção inválida."; return ;;
  esac
  follow=no
  if [[ "$component" != all ]]; then
    follow_choice="$(menu_choice 'Acompanhar logs em tempo real? [s/N]: ')" || return
    [[ "$follow_choice" =~ ^[sS]$ ]] && follow=yes
    local services_label
    case "$component" in
      vm1) services_label="  1 - Todos  2 - postgres  3 - elasticsearch  4 - kibana  5 - logstash" ;;
      vm2) services_label="  1 - Todos  2 - backend (API)  3 - ollama" ;;
      vm3) services_label="  1 - Todos  2 - frontend (Nginx)" ;;
    esac
    printf '\nFiltrar por serviço:\n%s\n' "$services_label"
    service_choice="$(menu_choice 'Escolha: ')" || return
    case "$component:$service_choice" in
      *:1) service_choice=all ;;
      vm1:2) service_choice=postgres ;;
      vm1:3) service_choice=elasticsearch ;;
      vm1:4) service_choice=kibana ;;
      vm1:5) service_choice=logstash ;;
      vm2:2) service_choice=backend ;;
      vm2:3) service_choice=ollama ;;
      vm3:2) service_choice=frontend ;;
      *) warn "serviço inválido."; return ;;
    esac
    logs_component "$component" "$volume" "$follow" "$service_choice"
    return
  fi
  for component in vm1 vm2 vm3; do
    logs_component "$component" "$volume" no all
  done
}

interactive_menu() {
  local choice
  while true; do
    printf '\n%s\n' '========== AlEx AI — Gerenciador da stack =========='
    printf '  1 - Iniciar tudo\n'
    printf '  2 - Parar tudo (preserva dados e mantém VMs ligadas)\n'
    printf '  3 - Reiniciar tudo\n'
    printf '  4 - Build geral (backend/logstash) e iniciar tudo\n'
    printf '  5 - Iniciar um componente\n'
    printf '  6 - Parar um componente\n'
    printf '  7 - Ver logs por máquina/serviço (inclui verbose)\n'
    printf '  8 - Status das VMs, containers e endereços\n'
    printf '  9 - Parar tudo e desligar as VMs\n'
    printf ' 10 - Sincronizar a entrada local aiex.com (sem reiniciar)\n'
    printf '  0 - Sair\n'
    choice="$(menu_choice 'Opção: ')" || { printf '\n'; return 0; }
    case "$choice" in
      1) pre_flight; load_secrets; up_all ;;
      2) need multipass; down_all ;;
      3) need multipass; down_all; pre_flight; load_secrets; up_all ;;
      4) REBUILD_M1=1; pre_flight; load_secrets; up_all; REBUILD_M1=0 ;;
      5) select_component start ;;
      6) select_component stop ;;
      7) show_logs_menu ;;
      8) show_status ;;
      9) stop_vms ;;
      10) sync_current_frontend_hosts ;;
      0) return 0 ;;
      *) warn "opção inválida." ;;
    esac
  done
}

usage() {
  cat <<'EOF'
Uso: ./subir-tudo.sh [menu|up|down|status|ips]
  menu
  up [--rebuild-m1] [--skip-models] [--only=vm1|vm2|vm3]
  down [--volumes]
  status
  ips
EOF
}

CMD="${1:-menu}"
shift || true

while [[ $# -gt 0 ]]; do
  case "$1" in
    --rebuild-m1|--rebuild) REBUILD_M1=1 ;;
    --skip-models)          SKIP_MODELS=1 ;;
    --volumes|-v)           VOLUMES=1 ;;
    --yes|-y)               ASSUME_YES=1 ;;
    --only=*)               ONLY="${1#*=}" ;;
    *)                      ;;
  esac
  shift
done

case "$CMD" in
  menu)
    interactive_menu
    ;;
  up)
    pre_flight
    load_secrets
    case "$ONLY" in
      ""|all) up_all ;;
      vm1|m1) up_vm1 ;;
      vm2|m2) up_vm2 ;;
      vm3|m3) up_vm3 ;;
      *)      die "--only aceita vm1, vm2 ou vm3" ;;
    esac
    ;;
  down)
    need multipass
    down_all
    ;;
  status)
    show_status
    ;;
  ips)
    print_ips
    ;;
  --help|-h|help)
    usage
    ;;
  *)
    usage
    exit 1
    ;;
esac