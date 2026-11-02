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

DATA_BIND_IP=127.0.0.1
EOF
  chmod 600 "$ENV_FILE"
  log_ok "Segredos fortes gerados em .env (modo restrito 0600)."
else
  log_ok "Arquivo de ambiente .env já existe. Reaproveitando credenciais."
fi

set -a; source "$ENV_FILE"; set +a

# Validação de exposição de rede — falha se BIND_IP=0.0.0.0 sem flag explícita
if [[ "${DATA_BIND_IP:-127.0.0.1}" == "0.0.0.0" ]] && [[ "${ALLOW_PUBLIC_BIND:-}" != "true" ]]; then
  log_error "DATA_BIND_IP=0.0.0.0 expõe PostgreSQL e Elasticsearch em todas as interfaces."
  log_error "Isso é PERIGOSO para produção. Use ALLOW_PUBLIC_BIND=true para confirmar intencionalmente."
  log_error "Exemplo: ALLOW_PUBLIC_BIND=true ./install.sh"
  die "Instalação abortada. Corrija DATA_BIND_IP no .env ou use a flag explícita."
fi
if [[ "${DATA_BIND_IP:-127.0.0.1}" == "0.0.0.0" ]]; then
  log_warn "AVISO: DATA_BIND_IP=0.0.0.0 detectado. Serviços expostos publicamente."
  log_warn "Certifique-se de que firewall/security groups restringem o acesso."
fi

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
DATA_SIGN_KEY="$NODE_DIR/keys/data_node_ed25519.key"
DATA_PUB_KEY="$NODE_DIR/keys/data_node_ed25519.pub"
REUSE_EXISTING_CONF=0

if [[ -e "$DATA_SIGN_KEY" || -L "$DATA_SIGN_KEY" ]]; then
  [[ -f "$DATA_SIGN_KEY" && ! -L "$DATA_SIGN_KEY" ]] \
    || die "A chave de assinatura existente não é um arquivo regular seguro: $DATA_SIGN_KEY"
  chmod 600 "$DATA_SIGN_KEY"
  log_warn "Chave de assinatura Ed25519 existente detectada; ela será preservada."
  if [[ -t 0 ]]; then
    echo "  1) Reutilizar a chave existente (recomendado para manter a identidade do nó)"
    echo "  2) Cancelar a instalação"
    read -r -p "  Escolha [1/2]: " KEY_CHOICE || die "Entrada encerrada; instalação cancelada."
    [[ "$KEY_CHOICE" == "1" ]] || die "Instalação cancelada; as chaves existentes foram preservadas."
  else
    log_warn "Execução sem terminal: reutilizando a chave de assinatura existente."
  fi
fi

for CONF_FILE in "$NODE_DIR/cluster.data-conf" "$NODE_DIR/data-conf.enc"; do
  if [[ -e "$CONF_FILE" || -L "$CONF_FILE" ]]; then
    [[ -f "$CONF_FILE" && ! -L "$CONF_FILE" ]] \
      || die "Envelope existente não é um arquivo regular seguro: $CONF_FILE"
  fi
done

if [[ -f "$NODE_DIR/cluster.data-conf" || -f "$NODE_DIR/data-conf.enc" ]]; then
  log_warn "Envelope(s) data-conf existente(s) detectado(s)."
  if [[ -t 0 ]]; then
    echo "  1) Manter os envelopes existentes (recomendado)"
    echo "  2) Gerar novos envelopes e substituir os arquivos locais"
    echo "  3) Cancelar a instalação"
    read -r -p "  Escolha [1/2/3]: " CONF_CHOICE || die "Entrada encerrada; instalação cancelada."
    case "$CONF_CHOICE" in
      1) REUSE_EXISTING_CONF=1 ;;
      2) ;;
      *) die "Instalação cancelada; os envelopes existentes foram preservados." ;;
    esac
  else
    log_warn "Execução sem terminal: mantendo os envelopes existentes."
    REUSE_EXISTING_CONF=1
  fi
fi

if [[ "$REUSE_EXISTING_CONF" -eq 0 && -z "$PASSPHRASE" ]]; then
  echo ""
  printf "  ${BOLD}Defina uma Passphrase Mestra para cifrar o data-conf.${RESET}\n"
  printf "  ${BLUE}Ela será necessária no Back-Node para liberar o acesso:${RESET}\n"
  read -s -p "  🔑 Digite a Passphrase: " PASSPHRASE; echo ""
  read -s -p "  🔑 Confirme a Passphrase: " CONFIRM_PASS; echo ""
  if [[ "$PASSPHRASE" != "$CONFIRM_PASS" ]]; then
    die "As senhas digitadas não conferem. Abortando exportação."
  fi
fi

if [[ "$REUSE_EXISTING_CONF" -eq 0 ]]; then
  chmod +x "$NODE_DIR/bin/data-conf-tool"
  "$NODE_DIR/bin/data-conf-tool" export -p "$PASSPHRASE" -o "$NODE_DIR/cluster.data-conf"
  cp -f "$NODE_DIR/cluster.data-conf" "$NODE_DIR/data-conf.enc"
  log_ok "Chave AES-256 derivada da passphrase via PBKDF2; não é armazenada em texto puro."
else
  log_ok "Envelope(s) existente(s) preservado(s); nenhuma credencial foi regenerada."
fi

echo ""
printf "${GREEN}${BOLD}✔ INSTALAÇÃO DO DATA-NODE CONCLUÍDA COM SUCESSO!${RESET}\n"
if [[ -f "$NODE_DIR/cluster.data-conf" ]]; then
  echo "  1. O arquivo '${BOLD}$NODE_DIR/cluster.data-conf${RESET}' está pronto para ser transferido."
elif [[ -f "$NODE_DIR/data-conf.enc" ]]; then
  echo "  1. O arquivo '${BOLD}$NODE_DIR/data-conf.enc${RESET}' está pronto para ser transferido."
fi
echo "  2. No seu Back-Node, execute: ${BLUE}import-data-conf data-conf.enc${RESET}"
echo "  3. Digite a mesma Passphrase Mestra para conectar automaticamente a API ao banco e RAG."
echo ""
