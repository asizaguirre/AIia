#!/usr/bin/env bash
# ==============================================================================
# deploy.sh — Script Unificado de Gestão e Deploy dos Nós AlEx Grid
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BOLD='\033[1m'
RESET='\033[0m'

print_banner() {
  echo ""
  printf "${BLUE}${BOLD}══════════════════════════════════════════════════════════════════════${RESET}\n"
  printf "${BLUE}${BOLD}               🚀 AlEx Grid — Gerenciador Unificado de Deploy          ${RESET}\n"
  printf "${BLUE}${BOLD}══════════════════════════════════════════════════════════════════════${RESET}\n"
  echo ""
}

show_usage() {
  print_banner
  echo "Uso: $0 <comando> <alvo>"
  echo ""
  echo "Alvos disponíveis:"
  echo "  data-node   (Elasticsearch 8.x + PostgreSQL 16 + Logstash CDC)"
  echo "  back-node   (Spring Boot API + LLM Ollama + Gateway Nginx)"
  echo "  full-node   (Tudo em uma máquina com auto-detecção CUDA)"
  echo "  frontend    (Aplicação Desktop / Mobile / PWA)"
  echo ""
  echo "Comandos disponíveis:"
  echo "  install     Executa o instalador do nó especificado"
  echo "  start       Inicia os serviços do nó"
  echo "  stop        Interrompe os serviços do nó"
  echo "  status      Verifica o estado dos containers e serviços"
  echo ""
  echo "Exemplos:"
  echo "  $0 install data-node"
  echo "  $0 start full-node"
  echo "  $0 status back-node"
  echo ""
}

COMMAND="${1:-}"
TARGET="${2:-}"

if [[ -z "$COMMAND" ]] || [[ -z "$TARGET" ]]; then
  show_usage
  exit 1
fi

case "$TARGET" in
  data-node|back-node|full-node)
    TARGET_DIR="$ROOT_DIR/$TARGET"
    ;;
  frontend)
    TARGET_DIR="$ROOT_DIR/frontend"
    ;;
  *)
    printf "${RED}Erro: Alvo desconhecido '${TARGET}'.${RESET}\n"
    show_usage
    exit 1
    ;;
esac

cd "$TARGET_DIR"

case "$COMMAND" in
  install)
    if [[ "$TARGET" == "frontend" ]]; then
      printf "${GREEN}Instalando dependências do Frontend...${RESET}\n"
      npm install
    else
      printf "${GREEN}Executando instalação de ${TARGET}...${RESET}\n"
      ./install.sh
    fi
    ;;
  start)
    if [[ "$TARGET" == "frontend" ]]; then
      printf "${GREEN}Iniciando servidor de desenvolvimento do Frontend...${RESET}\n"
      npm run dev
    else
      printf "${GREEN}Iniciando ${TARGET}...${RESET}\n"
      ./start.sh
    fi
    ;;
  stop)
    if [[ "$TARGET" == "frontend" ]]; then
      printf "${YELLOW}Frontend estático não possui daemon de parada.${RESET}\n"
    else
      printf "${YELLOW}Parando ${TARGET}...${RESET}\n"
      ./stop.sh
    fi
    ;;
  status)
    if [[ "$TARGET" == "frontend" ]]; then
      printf "${BLUE}Verificando status do frontend...${RESET}\n"
      echo "Diretório do Frontend: $TARGET_DIR"
      echo "Build status: $([ -d dist ] && echo 'dist/ compilado' || echo 'dist/ ausente')"
    else
      ./status.sh
    fi
    ;;
  *)
    printf "${RED}Erro: Comando desconhecido '${COMMAND}'.${RESET}\n"
    show_usage
    exit 1
    ;;
esac
