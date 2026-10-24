#!/usr/bin/env bash
# ==============================================================================
# deploy.sh — Script Unificado de Gestão e Deploy dos Nós AlEx Grid
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

if [[ -t 1 ]]; then
  GREEN='\033[0;32m'
  BLUE='\033[0;34m'
  YELLOW='\033[1;33m'
  RED='\033[0;31m'
  BOLD='\033[1m'
  RESET='\033[0m'
else
  GREEN=''
  BLUE=''
  YELLOW=''
  RED=''
  BOLD=''
  RESET=''
fi

print_banner() {
  echo ""
  printf "${BLUE}${BOLD}======================================================================${RESET}\n"
  printf "${BLUE}${BOLD}                 AlEx Grid - Gerenciador de Deploy                   ${RESET}\n"
  printf "${BLUE}${BOLD}======================================================================${RESET}\n"
  echo ""
}

show_usage() {
  print_banner
  echo "Uso:"
  echo "  $0                         Abre o menu interativo (terminal)"
  echo "  $0 menu                    Abre o menu interativo"
  echo "  $0 vm                      Abre a sessão de operações da VM/host atual"
  echo "  $0 host                    Corrige o alias local aiex.com (execute com sudo)"
  echo "  $0 doctor                  Verifica os requisitos do host/VM"
  echo "  $0 images <alvo|all>       Prepara imagens Docker"
  echo "  $0 <install|start|stop|status> <alvo|all>"
  echo "  $0 rebuild <alvo>          Reconstrói somente o serviço principal do nó"
  echo "  $0 logs <back-node|full-node> Mostra falhas upstream do iFood (sem segredos)"
  echo ""
  echo "Alvos: data-node, back-node, full-node, frontend, all (fluxo distribuído)"
  echo ""
  echo "Exemplos:"
  echo "  $0 install data-node"
  echo "  $0 images all"
  echo "  $0 status full-node"
  echo "  $0 rebuild back-node"
  echo "  $0 logs back-node"
  echo ""
}

target_dir() {
  case "$1" in
    data-node|back-node|full-node|frontend)
      printf '%s\n' "$ROOT_DIR/$1"
      ;;
    *)
      printf "${RED}Erro: alvo desconhecido '%s'.${RESET}\n" "$1" >&2
      return 1
      ;;
  esac
}

run_target_action() {
  local command="$1"
  local target="$2"
  local directory
  directory="$(target_dir "$target")" || return 1

  case "$command:$target" in
    install:frontend)
      printf "${GREEN}Instalando dependências do Frontend...${RESET}\n"
      (cd "$directory" && npm install)
      ;;
    install:*)
      printf "${GREEN}Executando instalação de ${target}...${RESET}\n"
      (cd "$directory" && ./install.sh)
      ;;
    start:frontend)
      start_frontend "$directory"
      ;;
    start:*)
      printf "${GREEN}Iniciando ${target}...${RESET}\n"
      (cd "$directory" && ./start.sh)
      ;;
    stop:frontend)
      stop_frontend "$directory"
      ;;
    stop:*)
      printf "${YELLOW}Parando ${target}...${RESET}\n"
      (cd "$directory" && ./stop.sh)
      ;;
    status:frontend)
      status_frontend "$directory"
      ;;
    rebuild:*)
      rebuild_target "$target" "$directory"
      ;;
    logs:*)
      show_target_logs "$target" "$directory"
      ;;
    status:*)
      (cd "$directory" && ./status.sh)
      ;;
    *)
      printf "${RED}Erro: comando desconhecido '%s'.${RESET}\n" "$command" >&2
      return 1
      ;;
  esac
}

rebuild_target() {
  local target="$1"
  local directory="$2"
  local service

  if [[ "$target" == "all" ]]; then
    printf "${RED}Reconstrução exige um alvo específico; 'all' não é permitido.${RESET}\n" >&2
    return 2
  fi

  if [[ "$target" == "frontend" ]]; then
    printf "${BLUE}Gerando novamente o build de produção do Frontend...${RESET}\n"
    (cd "$directory" && npm run build)
    return
  fi

  case "$target" in
    data-node) service=logstash ;;
    back-node|full-node) service=backend_api ;;
    *)
      printf "${RED}Reconstrução direcionada não está disponível para '%s'.${RESET}\n" "$target" >&2
      return 1
      ;;
  esac

  if [[ ! -f "$directory/.env" ]]; then
    printf "${RED}Arquivo .env ausente em %s. Configure o nó antes de reconstruí-lo.${RESET}\n" "$directory" >&2
    return 1
  fi
  if ! docker info >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
    printf "${RED}Docker e Docker Compose precisam estar disponíveis para reconstruir %s.${RESET}\n" "$target" >&2
    return 1
  fi

  printf "${BLUE}Reconstruindo somente %s no nó %s...${RESET}\n" "$service" "$target"
  (cd "$directory" && docker compose build --pull "$service")
  (cd "$directory" && docker compose up -d --no-deps --force-recreate "$service")
}

show_target_logs() {
  local target="$1"
  local directory="$2"
  local since="${DEPLOY_LOG_SINCE:-24h}"
  local tail_lines="${DEPLOY_LOG_TAIL:-500}"
  local log_output

  case "$target" in
    back-node|full-node) ;;
    *)
      printf "${RED}Coleta direcionada de falhas iFood disponível para back-node ou full-node.${RESET}\n" >&2
      return 1
      ;;
  esac
  if [[ ! "$tail_lines" =~ ^[0-9]+$ || "$tail_lines" -lt 1 ]]; then
    printf "${RED}DEPLOY_LOG_TAIL deve ser um inteiro positivo.${RESET}\n" >&2
    return 1
  fi
  if ! docker info >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
    printf "${RED}Docker e Docker Compose precisam estar disponíveis para consultar os logs.${RESET}\n" >&2
    return 1
  fi
  if [[ ! -f "$directory/.env" ]]; then
    printf "${RED}Arquivo .env ausente em %s; não é possível consultar os logs do nó.${RESET}\n" "$directory" >&2
    return 1
  fi

  printf "${BLUE}Falhas upstream iFood recentes em %s (janela: %s; limite: %s linhas):${RESET}\n" \
    "$target" "$since" "$tail_lines"
  log_output="$(cd "$directory" && docker compose logs --no-color --since "$since" --tail "$tail_lines" backend_api)"
  if ! grep -F "IFOOD_UPSTREAM_FAILURE" <<< "$log_output"; then
    printf "${YELLOW}Nenhuma ocorrência registrada. Reproduza o erro e execute novamente este comando.${RESET}\n"
  fi
}

vite_process_is_running() {
  local directory="$1"
  local pid="$2"
  local command_line
  local process_directory

  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  command_line="$(ps -p "$pid" -o args= 2>/dev/null)" || return 1
  process_directory="$(readlink -f "/proc/$pid/cwd" 2>/dev/null)" || return 1
  [[ "$process_directory" == "$directory" && "$command_line" == *"node_modules/vite/bin/vite.js"* ]]
}

start_frontend() {
  local directory="$1"
  local pid_file="$directory/.deploy-vite.pid"
  local log_file="$directory/.deploy-vite.log"
  local port="${DEPLOY_FRONTEND_PORT:-3000}"
  local pid
  local attempt

  [[ -x "$directory/node_modules/.bin/vite" ]] || {
    printf "${RED}Dependências do Frontend ausentes. Execute install frontend primeiro.${RESET}\n" >&2
    return 1
  }
  if [[ -f "$pid_file" ]]; then
    read -r pid < "$pid_file" || true
    if vite_process_is_running "$directory" "$pid"; then
      printf "${YELLOW}Frontend já está em execução (PID %s).${RESET}\n" "$pid"
      return 0
    fi
    if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then
      printf "${RED}O PID salvo em %s pertence a outro processo; não será substituído.${RESET}\n" "$pid_file" >&2
      return 1
    fi
    rm -f "$pid_file"
  fi

  printf "${GREEN}Iniciando Vite na porta %s em segundo plano...${RESET}\n" "$port"
  (cd "$directory" && exec node ./node_modules/vite/bin/vite.js --host 0.0.0.0 --port "$port") >"$log_file" 2>&1 &
  pid=$!
  printf '%s\n' "$pid" > "$pid_file"
  for attempt in {1..20}; do
    if ! vite_process_is_running "$directory" "$pid"; then
      rm -f "$pid_file"
      printf "${RED}O Vite encerrou durante a inicialização. Consulte %s.${RESET}\n" "$log_file" >&2
      return 1
    fi
    if command -v curl >/dev/null 2>&1 && curl --silent --fail "http://127.0.0.1:${port}/" >/dev/null; then
      printf "${GREEN}Frontend disponível em http://localhost:%s (PID %s).${RESET}\n" "$port" "$pid"
      return 0
    fi
    sleep 0.5
  done
  printf "${YELLOW}Vite iniciado (PID %s); verifique %s se ainda não responder.${RESET}\n" "$pid" "$log_file"
}

stop_frontend() {
  local directory="$1"
  local pid_file="$directory/.deploy-vite.pid"
  local pid

  if [[ ! -f "$pid_file" ]]; then
    printf "${YELLOW}Frontend não iniciado pelo gerenciador.${RESET}\n"
    return 0
  fi
  read -r pid < "$pid_file" || true
  [[ "$pid" =~ ^[0-9]+$ ]] || {
    printf "${RED}PID inválido em %s; verifique o processo manualmente.${RESET}\n" "$pid_file" >&2
    return 1
  }
  if vite_process_is_running "$directory" "$pid"; then
    kill "$pid"
  elif kill -0 "$pid" 2>/dev/null; then
    printf "${RED}O PID salvo em %s pertence a outro processo; não será encerrado.${RESET}\n" "$pid_file" >&2
    return 1
  fi
  rm -f "$pid_file"
  printf "${YELLOW}Frontend parado.${RESET}\n"
}

status_frontend() {
  local directory="$1"
  local pid_file="$directory/.deploy-vite.pid"
  local port="${DEPLOY_FRONTEND_PORT:-3000}"
  local pid

  echo "Diretório do Frontend: $directory"
  echo "Build status: $([[ -d "$directory/dist" ]] && echo 'dist/ compilado' || echo 'dist/ ausente')"
  if [[ -f "$pid_file" ]]; then
    read -r pid < "$pid_file" || true
    if vite_process_is_running "$directory" "$pid"; then
      echo "Vite: em execução (PID $pid), http://localhost:$port"
      return
    fi
  fi
  echo "Vite: parado"
}

run_vm_action() {
  local command="$1"
  local target="$2"
  local item
  local failed=0
  local -a targets

  if [[ "$target" != "all" ]]; then
    run_target_action "$command" "$target"
    return
  fi

  case "$command" in
    install|start) targets=(data-node back-node frontend) ;;
    stop) targets=(frontend back-node data-node) ;;
    status) targets=(data-node back-node frontend) ;;
    rebuild|logs)
      printf "${RED}A ação '%s' exige um nó específico; 'all' não é permitido.${RESET}\n" "$command" >&2
      return 2
      ;;
    *)
      printf "${RED}Ação em lote não suportada: %s.${RESET}\n" "$command" >&2
      return 1
      ;;
  esac

  printf "${BLUE}Fluxo distribuído da VM: %s (Data-Node → Back-Node → Frontend).${RESET}\n" "$command"
  for item in "${targets[@]}"; do
    if ! run_target_action "$command" "$item"; then
      if [[ "$command" == "status" ]]; then
        failed=1
      else
        return 1
      fi
    fi
  done
  if [[ "$command" == "install" || "$command" == "start" ]]; then
    printf "${YELLOW}Full-Node é uma topologia alternativa e não entra no fluxo all para evitar conflito de portas/dados.${RESET}\n"
  fi
  return "$failed"
}

prepare_images_for_target() {
  local target="$1"
  local directory
  local -a pull_services

  case "$target" in
    data-node)
      pull_services=(postgres elasticsearch)
      ;;
    back-node)
      pull_services=(ollama ollama-helper-1 ollama-helper-2 gateway n8n)
      ;;
    full-node)
      pull_services=(postgres elasticsearch ollama ollama-helper-1 ollama-helper-2 gateway n8n)
      ;;
    *)
      printf "${RED}Erro: imagens Docker não configuradas para '%s'.${RESET}\n" "$target" >&2
      return 1
      ;;
  esac

  directory="$(target_dir "$target")" || return 1
  if [[ ! -f "$directory/.env" ]]; then
    printf "${RED}Arquivo .env ausente em %s. Instale/configure o nó antes de preparar suas imagens.${RESET}\n" "$directory" >&2
    return 1
  fi
  if ! docker info >/dev/null 2>&1; then
    printf "${RED}Docker não está acessível. Inicie o daemon e verifique as permissões do usuário.${RESET}\n" >&2
    return 1
  fi
  if ! docker compose version >/dev/null 2>&1; then
    printf "${RED}O plugin Docker Compose não está instalado ou acessível.${RESET}\n" >&2
    return 1
  fi

  printf "${BLUE}Baixando imagens publicadas de ${target}...${RESET}\n"
  (cd "$directory" && docker compose pull "${pull_services[@]}")
  printf "${BLUE}Construindo imagens locais de ${target}...${RESET}\n"
  (cd "$directory" && docker compose build)
}

prepare_images() {
  local target="$1"
  local item
  local -a targets

  if [[ "$target" == "all" ]]; then
    targets=(data-node back-node full-node)
  else
    targets=("$target")
  fi

  for item in "${targets[@]}"; do
    prepare_images_for_target "$item" || return 1
  done
}

check_host() {
  local distro="desconhecida"
  local virtualization="não detectada"
  local cpu_count="indisponível"
  local memory_gib="indisponível"
  local disk_free="indisponível"
  local detected_virtualization

  if [[ -r /etc/os-release ]]; then
    distro="$(. /etc/os-release && printf '%s' "${PRETTY_NAME:-desconhecida}")"
  fi
  if command -v systemd-detect-virt >/dev/null 2>&1; then
    if detected_virtualization="$(systemd-detect-virt --vm 2>/dev/null)" \
        && [[ -n "$detected_virtualization" && "$detected_virtualization" != "none" ]]; then
      virtualization="$detected_virtualization"
    else
      virtualization="não detectada (pode ser bare metal)"
    fi
  fi
  if command -v getconf >/dev/null 2>&1; then
    cpu_count="$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 'indisponível')"
  fi
  if [[ -r /proc/meminfo ]]; then
    memory_gib="$(awk '/MemTotal:/ { printf "%.1f GiB", $2 / 1048576 }' /proc/meminfo)"
  fi
  if command -v df >/dev/null 2>&1; then
    disk_free="$(df -h "$ROOT_DIR" | awk 'NR == 2 { print $4 " livres em " $6 }')"
  fi

  print_banner
  echo "Diagnóstico do host/VM (somente leitura):"
  printf "  Sistema:       %s\n" "$distro"
  printf "  Virtualização: %s\n" "$virtualization"
  printf "  CPUs:          %s\n" "$cpu_count"
  printf "  Memória:       %s\n" "$memory_gib"
  printf "  Disco:         %s\n" "${disk_free:-indisponível}"
  printf "  Docker:        %s\n" "$(command -v docker >/dev/null 2>&1 && echo instalado || echo ausente)"
  if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
    printf "  Compose:       disponível\n"
  else
    printf "  Compose:       ausente ou indisponível\n"
  fi
  printf "  OpenSSL:       %s\n" "$(command -v openssl >/dev/null 2>&1 && echo instalado || echo ausente)"
  printf "  Python 3:      %s\n" "$(command -v python3 >/dev/null 2>&1 && echo instalado || echo ausente)"
  if command -v sysctl >/dev/null 2>&1; then
    printf "  vm.max_map_count: %s (mínimo recomendado: 262144)\n" "$(sysctl -n vm.max_map_count 2>/dev/null || echo indisponível)"
  fi
  echo ""
  printf "${YELLOW}Este diagnóstico não cria nem configura máquinas virtuais. Provisione a VM no seu provedor/hypervisor e execute o instalador do nó dentro dela.${RESET}\n"
}

configure_aiex_host() {
  local hosts_file=/etc/hosts
  local hosts_tmp
  local backup_file
  local route
  local host_ip

  if [[ "$EUID" -ne 0 ]]; then
    printf "${RED}Esta operação atualiza /etc/hosts. Execute: sudo %s host${RESET}\n" "$0" >&2
    return 1
  fi
  command -v ip >/dev/null 2>&1 || {
    printf "${RED}O comando ip é necessário para detectar o endereço LAN deste host.${RESET}\n" >&2
    return 1
  }
  route="$(ip -4 route get 1.1.1.1)" || {
    printf "${RED}Não foi possível detectar a interface de saída IPv4.${RESET}\n" >&2
    return 1
  }
  host_ip="$(awk '{ for (i = 1; i <= NF; i++) if ($i == "src") { print $(i + 1); exit } }' <<< "$route")"
  [[ "$host_ip" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || {
    printf "${RED}Não foi possível detectar um endereço IPv4 LAN válido.${RESET}\n" >&2
    return 1
  }

  hosts_tmp="$(mktemp /etc/hosts.aiex.XXXXXX)" || return 1
  backup_file="/etc/hosts.backup.$(date +%Y%m%d%H%M%S)"
  if ! cp -a "$hosts_file" "$backup_file"; then
    rm -f "$hosts_tmp"
    printf "${RED}Não foi possível criar o backup de %s.${RESET}\n" "$hosts_file" >&2
    return 1
  fi
  if ! awk -v hostname="aiex.com" '
    /^[[:space:]]*#/ || NF == 0 { print; next }
    {
      original = $0
      names = ""
      found = 0
      for (i = 2; i <= NF; i++) {
        if ($i ~ /^#/) break
        if ($i == hostname) {
          found = 1
          continue
        }
        names = names (names == "" ? "" : " ") $i
      }
      if (!found) {
        print original
      } else if (names != "") {
        print $1, names
      }
    }
  ' "$hosts_file" > "$hosts_tmp"; then
    rm -f "$hosts_tmp"
    printf "${RED}Não foi possível atualizar o alias em %s.${RESET}\n" "$hosts_file" >&2
    return 1
  fi
  printf '%s aiex.com # AlEx Grid local Frontend\n' "$host_ip" >> "$hosts_tmp"
  chmod --reference="$hosts_file" "$hosts_tmp"
  chown --reference="$hosts_file" "$hosts_tmp"
  mv "$hosts_tmp" "$hosts_file"

  printf "${GREEN}Alias local configurado: aiex.com → %s${RESET}\n" "$host_ip"
  printf "Backup anterior: %s\n" "$backup_file"
  printf "Frontend: http://aiex.com:3000/\n"
  printf "${YELLOW}Para outros dispositivos da rede, configure também o DNS do roteador para aiex.com → %s (ou um mapeamento hosts em cada dispositivo).${RESET}\n" "$host_ip"
}

run_from_menu() {
  if "$@"; then
    printf "${GREEN}Operação concluída.${RESET}\n"
  else
    local exit_code=$?
    printf "${RED}A operação falhou (código %s). Consulte as mensagens acima.${RESET}\n" "$exit_code"
  fi
  read -r -p "Pressione Enter para voltar ao menu..." _ || true
}

install_menu() {
  local choice
  while true; do
    print_banner
    echo "Instalar componente:"
    echo "  a) Data-Node"
    echo "  b) Back-Node"
    echo "  c) Frontend"
    echo "  d) Full-Node (instalação automática)"
    echo "  0) Voltar"
    read -r -p "Escolha: " choice || return 0
    case "$choice" in
      a|A) run_from_menu run_target_action install data-node ;;
      b|B) run_from_menu run_target_action install back-node ;;
      c|C) run_from_menu run_target_action install frontend ;;
      d|D) run_from_menu run_target_action install full-node ;;
      0) return 0 ;;
      *) printf "${RED}Opção inválida.${RESET}\n"; sleep 1 ;;
    esac
  done
}

vm_menu() {
  local choice
  while true; do
    print_banner
    echo "Sessão da VM/host atual (as VMs são provisionadas no hypervisor/provedor):"
    echo "  1) Verificar pré-requisitos"
    echo "  2) Instalar um nó ou o fluxo distribuído (Data → Back → Frontend)"
    echo "  3) Preparar imagens Docker de um nó ou de todos"
    echo "  4) Iniciar um nó ou o fluxo distribuído"
    echo "  5) Parar um nó ou o fluxo distribuído"
    echo "  6) Consultar status"
    echo "  7) Reconstruir somente um nó"
    echo "  8) Consultar logs recentes de falhas iFood"
    echo "  0) Voltar"
    read -r -p "Escolha: " choice || return 0
    case "$choice" in
      1) run_from_menu check_host ;;
      2)
        read -r -p "Nó (data-node/back-node/frontend/all): " choice || return 0
        run_from_menu run_vm_action install "$choice"
        ;;
      3)
        read -r -p "Nó (data-node/back-node/full-node/all): " choice || return 0
        run_from_menu prepare_images "$choice"
        ;;
      4)
        read -r -p "Nó (data-node/back-node/full-node/frontend/all): " choice || return 0
        run_from_menu run_vm_action start "$choice"
        ;;
      5)
        read -r -p "Nó (data-node/back-node/full-node/frontend/all): " choice || return 0
        run_from_menu run_vm_action stop "$choice"
        ;;
      6)
        read -r -p "Nó (data-node/back-node/full-node/frontend/all): " choice || return 0
        run_from_menu run_vm_action status "$choice"
        ;;
      7)
        read -r -p "Nó (data-node/back-node/full-node/frontend): " choice || return 0
        run_from_menu run_vm_action rebuild "$choice"
        ;;
      8)
        read -r -p "Nó (back-node/full-node): " choice || return 0
        run_from_menu run_vm_action logs "$choice"
        ;;
      0) return 0 ;;
      *) printf "${RED}Opção inválida.${RESET}\n"; sleep 1 ;;
    esac
  done
}

full_node_menu() {
  local choice
  while true; do
    print_banner
    echo "Full-Node - runtime atual em Docker Compose; CPU/CUDA é selecionado automaticamente:"
    echo "  1) Instalar/reconfigurar stack completa"
    echo "  2) Iniciar"
    echo "  3) Parar"
    echo "  4) Ver status"
    echo "  5) Diagnosticar hardware"
    echo "  6) Preparar imagens Docker"
    echo "  0) Voltar"
    read -r -p "Escolha: " choice || return 0
    case "$choice" in
      1) run_from_menu run_target_action install full-node ;;
      2) run_from_menu run_target_action start full-node ;;
      3) run_from_menu run_target_action stop full-node ;;
      4) run_from_menu run_target_action status full-node ;;
      5) run_from_menu "$ROOT_DIR/full-node/bin/hardware-detector" ;;
      6) run_from_menu prepare_images_for_target full-node ;;
      0) return 0 ;;
      *) printf "${RED}Opção inválida.${RESET}\n"; sleep 1 ;;
    esac
  done
}

operations_menu() {
  local node_choice
  local action_choice
  local target
  while true; do
    print_banner
    echo "Escolha o nó para operar:"
    echo "  1) Data-Node"
    echo "  2) Back-Node"
    echo "  3) Full-Node"
    echo "  4) Frontend"
    echo "  0) Voltar"
    read -r -p "Nó: " node_choice || return 0
    case "$node_choice" in
      1) target=data-node ;;
      2) target=back-node ;;
      3) target=full-node ;;
      4) target=frontend ;;
      0) return 0 ;;
      *) printf "${RED}Opção inválida.${RESET}\n"; sleep 1; continue ;;
    esac
    echo "Ação para ${target}: 1) Iniciar  2) Parar  3) Status  4) Reconstruir  5) Logs iFood  0) Voltar"
    read -r -p "Ação: " action_choice || return 0
    case "$action_choice" in
      1) run_from_menu run_target_action start "$target" ;;
      2) run_from_menu run_target_action stop "$target" ;;
      3) run_from_menu run_target_action status "$target" ;;
      4) run_from_menu run_target_action rebuild "$target" ;;
      5) run_from_menu run_target_action logs "$target" ;;
      0) ;;
      *) printf "${RED}Opção inválida.${RESET}\n"; sleep 1 ;;
    esac
  done
}

interactive_menu() {
  local choice
  while true; do
    print_banner
    echo "  1) Verificar pré-requisitos do host/VM (não provisiona VMs)"
    echo "  2) Preparar imagens Docker de todos os nós"
    echo "  3) Sessão de VM/host (instalar, preparar, iniciar, parar e status)"
    echo "  4) Instalar um componente"
    echo "  5) Full-Node (instalação e operações)"
    echo "  6) Iniciar, parar ou consultar um nó"
    echo "  0) Sair"
    read -r -p "Escolha uma opção: " choice || return 0
    case "$choice" in
      1) run_from_menu check_host ;;
      2) run_from_menu prepare_images all ;;
      3) vm_menu ;;
      4) install_menu ;;
      5) full_node_menu ;;
      6) operations_menu ;;
      0) return 0 ;;
      *) printf "${RED}Opção inválida.${RESET}\n"; sleep 1 ;;
    esac
  done
}

COMMAND="${1:-}"
TARGET="${2:-}"

case "$COMMAND" in
  ""|menu)
    if [[ ! -t 0 ]]; then
      show_usage
      exit 2
    fi
    interactive_menu
    ;;
  vm)
    if [[ ! -t 0 ]]; then
      printf "${RED}O menu de sessão VM requer um terminal interativo.${RESET}\n" >&2
      exit 2
    fi
    vm_menu
    ;;
  host)
    configure_aiex_host
    ;;
  -h|--help|help)
    show_usage
    ;;
  doctor)
    check_host
    ;;
  images)
    if [[ -z "$TARGET" ]]; then
      printf "${RED}Informe um alvo: data-node, back-node, full-node ou all.${RESET}\n" >&2
      show_usage
      exit 2
    fi
    prepare_images "$TARGET"
    ;;
  install|start|stop|status|rebuild|logs)
    if [[ -z "$TARGET" ]]; then
      printf "${RED}Informe o alvo do comando '%s'.${RESET}\n" "$COMMAND" >&2
      show_usage
      exit 2
    fi
    run_vm_action "$COMMAND" "$TARGET"
    ;;
  *)
    printf "${RED}Erro: comando desconhecido '%s'.${RESET}\n" "$COMMAND" >&2
    show_usage
    exit 2
    ;;
esac
