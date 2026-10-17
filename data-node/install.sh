#!/usr/bin/env bash
# ==============================================================================
# install.sh — Instalador Autônomo e Runtime do DATA-NODE (AlEx Grid)
#
# Papel do Nó: Fonte da Verdade (PostgreSQL + Elasticsearch + Pipeline RAG CDC)
#
# Requisitos Mínimos:
#   - Linux x86_64 ou aarch64
#   - 4 GB RAM + 2 vCPUs
#   - Docker Engine + Docker Compose plugin
#   - Python 3 com módulo cryptography
# ==============================================================================
set -euo pipefail

NODE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$NODE_DIR"

# Cores e Formatação
if [[ -t 1 ]]; then
  GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; BLUE='\033[0;36m'; BOLD='\033[1m'; RESET='\033[0m'
else
  GREEN=''; YELLOW=''; RED=''; BLUE=''; BOLD=''; RESET=''
fi

log_info()    { printf "${BLUE}ℹ [INFO]${RESET} %s\n" "$*"; }
log_ok()      { printf "  ${GREEN}✔ [OK]${RESET} %s\n" "$*"; }
log_warn()    { printf "  ${YELLOW}▲ [AVISO]${RESET} %s\n" "$*"; }
log_error()   { printf "  ${RED}✖ [ERRO]${RESET} %s\n" "$*" >&2; }
die()         { log_error "$*"; exit 1; }

echo ""
printf "${BOLD}╔══════════════════════════════════════════════════════════════════════╗${RESET}\n"
printf "${BOLD}║          ALEX GRID — INSTALADOR AUTÔNOMO DO DATA-NODE               ║${RESET}\n"
printf "${BOLD}║      Fonte da Verdade: PostgreSQL + Elasticsearch 8.x + RAG kNN      ║${RESET}\n"
printf "${BOLD}╚══════════════════════════════════════════════════════════════════════╝${RESET}\n"
echo ""

# ─────────────────── 1. VERIFICAÇÃO DE DEPENDÊNCIAS DO HOST ───────────────────
log_info "Verificando pré-requisitos do sistema..."

need_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    log_warn "Dependência '$1' não encontrada. Tentando instalar automaticamente..."
    if command -v apt-get >/dev/null 2>&1; then
      sudo apt-get update -qq && sudo apt-get install -y -qq "$2"
    elif command -v dnf >/dev/null 2>&1; then
      sudo dnf install -y -q "$2"
    elif command -v pacman >/dev/null 2>&1; then
      sudo pacman -Sy --noconfirm "$2"
    else
      die "Não foi possível instalar '$1'. Instale-o manualmente e reexecute."
    fi
    log_ok "'$1' instalado com sucesso."
  else
    log_ok "Comando '$1' presente."
  fi
}

need_cmd docker docker.io
need_cmd openssl openssl
need_cmd python3 python3
need_cmd curl curl

# Verifica suporte a Python Cryptography
if ! python3 -c "import cryptography" >/dev/null 2>&1; then
  log_info "Instalando biblioteca criptográfica de alta segurança para Python..."
  if command -v apt-get >/dev/null 2>&1; then
    sudo apt-get install -y -qq python3-cryptography 2>/dev/null || pip3 install --quiet cryptography
  else
    pip3 install --quiet cryptography 2>/dev/null || pip install --quiet cryptography
  fi
  log_ok "Módulo cryptography carregado."
else
  log_ok "Módulo cryptography ativo."
fi

# Valida Docker Daemon
if ! docker info >/dev/null 2>&1; then
  die "O daemon do Docker não está rodando ou seu usuário não possui permissão (tente: sudo usermod -aG docker \$USER)."
fi

# Ajusta limite do kernel para o Elasticsearch (vm.max_map_count)
CURRENT_MAP_COUNT=$(sysctl -n vm.max_map_count 2>/dev/null || echo 0)
if [[ "${CURRENT_MAP_COUNT}" -lt 262144 ]]; then
  log_info "Ajustando vm.max_map_count para 262144 (requisito do Elasticsearch)..."
  sudo sysctl -w vm.max_map_count=262144 >/dev/null
  echo "vm.max_map_count=262144" | sudo tee -a /etc/sysctl.d/99-elasticsearch.conf >/dev/null 2>&1 || true
  log_ok "Kernel otimizado."
fi

# ─────────────────── 2. GERAÇÃO DE SEGREDOS CRIPTOGRÁFICOS ───────────────────
log_info "Configurando ambiente e chaves internas..."

ENV_FILE="$NODE_DIR/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  PG_PASS="$(openssl rand -base64 24 | tr -d '\n/+=')"
  ES_PASS="$(openssl rand -hex 32)"
  cat > "$ENV_FILE" <<EOF
# Configurações do Data-Node (AlEx Grid)
POSTGRES_DB=app_db
POSTGRES_USER=app_user
POSTGRES_PASSWORD=${PG_PASS}
POSTGRES_PORT=5432

ES_PORT=9200
XPACK_SECURITY_ENABLED=true
ELASTIC_PASSWORD=${ES_PASS}
ELASTICSEARCH_USERNAME=elastic

DATA_BIND_IP=0.0.0.0
EOF
  chmod 600 "$ENV_FILE"
  log_ok "Segredos fortes gerados em .env (modo restrito 0600)."
else
  log_ok "Arquivo de ambiente .env já existe. Reaproveitando credenciais."
fi

set -a; source "$ENV_FILE"; set +a

# ─────────────────── 3. SUBIDA DO RUNTIME (POSTGRES + ES + LOGSTASH) ──────────
log_info "Inicializando containers do Data-Node no Docker..."
docker compose up -d

log_info "Aguardando serviços de dados atingirem status HEALTHY..."

# Aguarda PostgreSQL
for i in $(seq 1 30); do
  if docker exec data_node_postgres pg_isready -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" >/dev/null 2>&1; then
    log_ok "PostgreSQL 16 (Fonte da Verdade) ONLINE."
    break
  fi
  sleep 2
  if [[ $i -eq 30 ]]; then die "Tempo limite excedido aguardando PostgreSQL."; fi
done

# Aguarda Elasticsearch
for i in $(seq 1 30); do
  if curl -sf -u "elastic:${ELASTIC_PASSWORD}" "http://localhost:${ES_PORT}/_cluster/health" >/dev/null 2>&1; then
    log_ok "Elasticsearch 8.x (Motor Vetorial RAG) ONLINE."
    break
  fi
  sleep 3
  if [[ $i -eq 30 ]]; then die "Tempo limite excedido aguardando Elasticsearch."; fi
done

# ─────────────────── 4. PROVISIONAMENTO DO ÍNDICE RAG kNN ────────────────────
log_info "Criando mapeamento de vetores densos kNN no Elasticsearch..."
ES_INDEX="rag_knowledge_base"
MAPPING_FILE="$NODE_DIR/elasticsearch/mappings/rag_knowledge_base.json"

if [[ -f "$MAPPING_FILE" ]]; then
  STATUS_CODE=$(curl -s -o /dev/null -w "%{http_code}" -u "elastic:${ELASTIC_PASSWORD}" "http://localhost:${ES_PORT}/${ES_INDEX}")
  if [[ "$STATUS_CODE" -eq 404 ]]; then
    curl -s -X PUT "http://localhost:${ES_PORT}/${ES_INDEX}" \
      -u "elastic:${ELASTIC_PASSWORD}" \
      -H "Content-Type: application/json" \
      -d @"$MAPPING_FILE" >/dev/null
    log_ok "Índice vetorial '${ES_INDEX}' (768 dimensões / Cosine) provisionado."
  else
    log_ok "Índice '${ES_INDEX}' já existe no cluster."
  fi
fi

# ─────────────────── 5. GERAÇÃO AUTOMÁTICA DO DATA-CONF ─────────────────────
echo ""
log_info "Etapa Final: Geração do envelope criptográfico 'data-conf'..."
PASSPHRASE="${DATA_NODE_PASSPHRASE:-}"

if [[ -z "$PASSPHRASE" ]]; then
  echo ""
  printf "  ${BOLD}Defina uma Passphrase Mestra para cifrar o data-conf.${RESET}\n"
  printf "  ${BLUE}Ela será necessária no Back-Node para liberar o acesso:${RESET}\n"
  read -s -p "  🔑 Digite a Passphrase: " PASSPHRASE; echo ""
  read -s -p "  🔑 Confirme a Passphrase: " CONFIRM_PASS; echo ""
  if [[ "$PASSPHRASE" != "$CONFIRM_PASS" ]]; then
    die "As senhas digitadas não conferem. Abortando exportação."
  fi
fi

chmod +x "$NODE_DIR/bin/data-conf-tool"
"$NODE_DIR/bin/data-conf-tool" export -p "$PASSPHRASE" -o "$NODE_DIR/cluster.data-conf"
cp -f "$NODE_DIR/cluster.data-conf" "$NODE_DIR/data-conf.enc"

echo ""
printf "${GREEN}${BOLD}✔ INSTALAÇÃO DO DATA-NODE CONCLUÍDA COM SUCESSO!${RESET}\n"
echo "  1. O arquivo '${BOLD}$NODE_DIR/cluster.data-conf${RESET}' está pronto para ser transferido."
echo "  2. No seu Back-Node, execute: ${BLUE}import-data-conf data-conf.enc${RESET}"
echo "  3. Digite a mesma Passphrase Mestra para conectar automaticamente a API ao banco e RAG."
echo ""
