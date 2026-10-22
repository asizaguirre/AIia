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
  echo "  $0 doctor                  Verifica os requisitos do host/VM"
  echo "  $0 images <alvo|all>       Prepara imagens Docker"
  echo "  $0 <install|start|stop|status> <alvo>"
  echo ""
  echo "Alvos: data-node, back-node, full-node, frontend"
  echo ""
  echo "Exemplos:"
  echo "  $0 install data-node"
  echo "  $0 images all"
  echo "  $0 status full-node"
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
      printf "${GREEN}Iniciando servidor de desenvolvimento do Frontend...${RESET}\n"
      (cd "$directory" && npm run dev)
      ;;
    start:*)
      printf "${GREEN}Iniciando ${target}...${RESET}\n"
      (cd "$directory" && ./start.sh)
      ;;
    stop:frontend)
      printf "${YELLOW}Frontend estático não possui daemon de parada.${RESET}\n"
      ;;
    stop:*)
      printf "${YELLOW}Parando ${target}...${RESET}\n"
      (cd "$directory" && ./stop.sh)
      ;;
    status:frontend)
      printf "${BLUE}Verificando status do frontend...${RESET}\n"
      echo "Diretório do Frontend: $directory"
      echo "Build status: $([[ -d "$directory/dist" ]] && echo 'dist/ compilado' || echo 'dist/ ausente')"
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

prepare_images_for_target() {
  local target="$1"
  local directory
  local -a pull_services

  case "$target" in
    data-node)
      pull_services=(postgres elasticsearch)
      ;;
    back-node)
      pull_services=(ollama gateway)
      ;;
    full-node)
      pull_services=(postgres elasticsearch ollama)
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

full_node_menu() {
  local choice
  while true; do
    print_banner
    echo "Full-Node - CPU/CUDA é selecionado automaticamente pelo instalador:"
    echo "  1) Instalar/reconfigurar"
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
    echo "Ação para ${target}: 1) Iniciar  2) Parar  3) Status  0) Voltar"
    read -r -p "Ação: " action_choice || return 0
    case "$action_choice" in
      1) run_from_menu run_target_action start "$target" ;;
      2) run_from_menu run_target_action stop "$target" ;;
      3) run_from_menu run_target_action status "$target" ;;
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
    echo "  3) Instalar um componente"
    echo "  4) Full-Node (instalação e operações)"
    echo "  5) Iniciar, parar ou consultar um nó"
    echo "  0) Sair"
    read -r -p "Escolha uma opção: " choice || return 0
    case "$choice" in
      1) run_from_menu check_host ;;
      2) run_from_menu prepare_images all ;;
      3) install_menu ;;
      4) full_node_menu ;;
      5) operations_menu ;;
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
  install|start|stop|status)
    if [[ -z "$TARGET" ]]; then
      printf "${RED}Informe o alvo do comando '%s'.${RESET}\n" "$COMMAND" >&2
      show_usage
      exit 2
    fi
    run_target_action "$COMMAND" "$TARGET"
    ;;
  *)
    printf "${RED}Erro: comando desconhecido '%s'.${RESET}\n" "$COMMAND" >&2
    show_usage
    exit 2
    ;;
esac
