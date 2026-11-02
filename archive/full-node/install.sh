#!/usr/bin/env bash
# ==============================================================================
# install.sh — Instalador Autônomo do FULL-NODE (AlEx Grid)
#
# Papel do Nó: Full-Node Unificado (data-node + back-node na mesma máquina)
#              Compatível com Servidores Físicos (Bare Metal) e Máquinas Virtuais (VMs)
#
# Capacidades:
#   - Autodetecção completa de Hardware (CPU, RAM, Discos, SIMD)
#   - Detecção de GPUs NVIDIA e suporte CUDA / Compute Capability
#   - Ativação dinâmica de aceleração CUDA ou fallback gracioso para CPU
#   - Integração interna automática do data-conf (sem intervenção manual)
#   - Capacidade de exportar data-conf e back-conf para nós remotos
# ==============================================================================
set -euo pipefail
trap 'status=$?; printf "ERRO: instalação interrompida na linha %s (código %s).\n" "$LINENO" "$status" >&2' ERR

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
printf "${BOLD}║          ALEX GRID — INSTALADOR AUTÔNOMO DO FULL-NODE               ║${RESET}\n"
printf "${BOLD}║    Data-Node + Back-Node + Detecção CUDA/CPU + Multi-Tenancy         ║${RESET}\n"
printf "${BOLD}╚══════════════════════════════════════════════════════════════════════╝${RESET}\n"
echo ""

# ─────────────────── 1. VERIFICAÇÃO DE DEPENDÊNCIAS DO SISTEMA ────────────────
log_info "Verificando dependências essenciais do sistema operacional..."

need_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    log_warn "Dependência '$1' não encontrada. Instalando..."
    if command -v apt-get >/dev/null 2>&1; then
      sudo apt-get update -qq && sudo apt-get install -y -qq "$2"
    elif command -v dnf >/dev/null 2>&1; then
      sudo dnf install -y -q "$2"
    elif command -v pacman >/dev/null 2>&1; then
      sudo pacman -Sy --noconfirm "$2"
    else
      die "Não foi possível instalar '$1'. Instale manualmente."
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

# Verifica módulo cryptography no Python
if ! python3 -c "import cryptography" >/dev/null 2>&1; then
  log_info "Instalando módulo cryptography para Python..."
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
  die "O daemon do Docker não está rodando ou seu usuário não possui permissão no socket docker."
fi

# ─────────────────── 2. DETECÇÃO COMPLETA DE HARDWARE & CUDA ──────────────────
log_info "Executando análise profunda de Hardware e aceleração..."
chmod +x "$NODE_DIR/bin/hardware-detector" "$NODE_DIR/bin/full-node-tool"
"$NODE_DIR/bin/hardware-detector"

# Extrai decisão do relatório JSON
HW_JSON=$("$NODE_DIR/bin/hardware-detector" --json)
ACCEL_MODE=$(echo "$HW_JSON" | python3 -c "import sys, json; print(json.load(sys.stdin)['profile']['mode'])")
DOCKER_GPU_OK=$(echo "$HW_JSON" | python3 -c "import sys, json; print(json.load(sys.stdin)['gpu']['docker_gpu_enabled'])")
ES_HEAP=$(echo "$HW_JSON" | python3 -c "import sys, json; print(json.load(sys.stdin)['profile']['es_java_opts'])")
CPU_THREADS=$(echo "$HW_JSON" | python3 -c "import sys, json; print(json.load(sys.stdin)['profile']['threads_recommended'])")

# Ajuste do kernel para o Elasticsearch
CURRENT_MAP_COUNT=$(sysctl -n vm.max_map_count 2>/dev/null || echo 0)
if [[ "${CURRENT_MAP_COUNT}" -lt 262144 ]]; then
  log_info "Otimizando vm.max_map_count do kernel para 262144..."
  sudo sysctl -w vm.max_map_count=262144 >/dev/null 2>&1 || true
  echo "vm.max_map_count=262144" | sudo tee -a /etc/sysctl.d/99-elasticsearch.conf >/dev/null 2>&1 || true
  log_ok "Kernel otimizado para o Elasticsearch."
fi

# ─────────────────── 3. INICIALIZAÇÃO E HANDOFF INTERNO ───────────────────────
log_info "Configurando integração unificada entre Data-Node e Back-Node..."
mkdir -p "$NODE_DIR/keys" "$NODE_DIR/config"
chmod 700 "$NODE_DIR/keys" "$NODE_DIR/config"

"$NODE_DIR/bin/full-node-tool" init

ensure_tenant_credentials_key() {
  local key_file="$NODE_DIR/keys/tenant_credentials.key"
  local choice

  if [[ ! -e "$key_file" && ! -L "$key_file" ]]; then
    openssl rand -out "$key_file" 32
    chmod 600 "$key_file"
    log_ok "Chave de cifragem de credenciais do tenant criada (32 bytes, modo 0600)."
    return
  fi

  [[ -f "$key_file" && ! -L "$key_file" ]] \
    || die "A chave de cifragem existente não é um arquivo regular seguro: $key_file"
  [[ "$(wc -c < "$key_file")" -eq 32 ]] \
    || die "A chave existente precisa ter exatamente 32 bytes. Não será substituída automaticamente."

  log_warn "Chave de cifragem persistente já existente em keys/tenant_credentials.key."
  if [[ -t 0 ]]; then
    echo "  1) Reutilizar a chave atual (recomendado; mantém os dados cifrados acessíveis)"
    echo "  2) Cancelar a instalação"
    read -r -p "  Escolha [1/2]: " choice || die "Entrada encerrada; instalação cancelada."
    [[ "$choice" == "1" ]] || die "Instalação cancelada; a chave existente foi preservada."
  else
    log_warn "Execução sem terminal: reutilizando a chave válida existente."
  fi
  chmod 600 "$key_file"
  log_ok "Chave persistente de cifragem reutilizada; nenhuma rotação foi feita."
}

ensure_tenant_credentials_key

# Injeta variáveis de otimização de hardware no .env
if [[ -f "$NODE_DIR/.env" ]]; then
  grep -q '^ES_JAVA_OPTS=' "$NODE_DIR/.env" \
    || printf 'ES_JAVA_OPTS="%s"\n' "$ES_HEAP" >> "$NODE_DIR/.env"
  grep -q '^OMP_NUM_THREADS=' "$NODE_DIR/.env" \
    || printf 'OMP_NUM_THREADS=%s\n' "$CPU_THREADS" >> "$NODE_DIR/.env"
fi

ensure_env_setting() {
  local key="$1"
  local prompt="$2"
  local value
  local existing
  existing="$(grep "^${key}=" "$NODE_DIR/.env" | tail -n 1 | cut -d= -f2- || true)"
  if [[ -n "$existing" ]] \
      && ! [[ "$key" == "ADMIN_EMAILS" && "$existing" == "admin@alexai.com,alam@alexai.com" ]]; then
    return
  fi
  read -r -p "  ${prompt}: " value
  [[ -n "$value" ]] || die "${key} é obrigatório para inicializar o Back-Node."
  printf '%s=%s\n' "$key" "$value" >> "$NODE_DIR/.env"
}

ensure_env_setting ADMIN_EMAILS "E-mails de administradores (separados por vírgula)"
ensure_env_setting GOOGLE_CLIENT_ID "Google OAuth Client ID"
if ! grep -q '^PUBLIC_API_ENDPOINT=.' "$NODE_DIR/.env"; then
  read -r -p "  URL pública do Full-Node (ex.: https://api.seudominio.com): " PUBLIC_API_ENDPOINT
  [[ "$PUBLIC_API_ENDPOINT" == https://* || "$PUBLIC_API_ENDPOINT" == http://localhost* ]] \
    || die "Use HTTPS para o endpoint público, ou HTTP somente em localhost."
  printf 'PUBLIC_API_ENDPOINT=%s\n' "$PUBLIC_API_ENDPOINT" >> "$NODE_DIR/.env"
fi
PUBLIC_API_ENDPOINT="$(grep '^PUBLIC_API_ENDPOINT=' "$NODE_DIR/.env" | tail -n 1 | cut -d= -f2-)"
[[ "$PUBLIC_API_ENDPOINT" == https://* || "$PUBLIC_API_ENDPOINT" == http://localhost* ]] \
  || die "PUBLIC_API_ENDPOINT precisa usar HTTPS ou HTTP em localhost."

# CORS Allowed Origins
if ! grep -q '^CORS_ALLOWED_ORIGINS=' "$NODE_DIR/.env"; then
  echo ""
  echo "  ${BOLD}Configuração CORS (Cross-Origin Resource Sharing)${RESET}"
  echo "  Origens permitidas para acessar a API (separadas por vírgula)."
  echo "  Exemplo: https://app.seudominio.com,https://admin.seudominio.com"
  echo "  Deixe vazio para desabilitar CORS (apenas same-origin)."
  read -r -p "  CORS_ALLOWED_ORIGINS: " CORS_ALLOWED_ORIGINS || true
  if [[ -n "$CORS_ALLOWED_ORIGINS" ]]; then
    printf 'CORS_ALLOWED_ORIGINS=%s\n' "$CORS_ALLOWED_ORIGINS" >> "$NODE_DIR/.env"
  fi
fi

chmod 600 "$NODE_DIR/.env"
source "$NODE_DIR/bin/load-env.sh"
load_full_node_env "$NODE_DIR/.env"

# Validação de exposição de rede — falha se BIND_IP=0.0.0.0 sem flag explícita
for var in POSTGRES_BIND_IP ES_BIND_IP API_BIND_IP GATEWAY_BIND_IP; do
  val="${!var:-127.0.0.1}"
  if [[ "$val" == "0.0.0.0" ]] && [[ "${ALLOW_PUBLIC_BIND:-}" != "true" ]]; then
    log_error "$var=0.0.0.0 expõe serviços em todas as interfaces."
    log_error "Isso é PERIGOSO para produção. Use ALLOW_PUBLIC_BIND=true para confirmar intencionalmente."
    log_error "Exemplo: ALLOW_PUBLIC_BIND=true ./install.sh"
    die "Instalação abortada. Corrija $var no .env ou use a flag explícita."
  fi
done
for var in POSTGRES_BIND_IP ES_BIND_IP API_BIND_IP GATEWAY_BIND_IP; do
  val="${!var:-127.0.0.1}"
  if [[ "$val" == "0.0.0.0" ]]; then
    log_warn "AVISO: $var=0.0.0.0 detectado. Serviços expostos publicamente."
    log_warn "Certifique-se de que firewall/security groups restringem o acesso."
  fi
done

bash "$NODE_DIR/bin/check-host-ports" \
  "${POSTGRES_PORT:-5432}:PostgreSQL" \
  "${ES_PORT:-9200}:Elasticsearch" \
  "${OLLAMA_PORT:-11434}:Ollama" \
  "${API_PORT:-8080}:API" \
  "${GATEWAY_PORT:-3001}:Gateway" \
  "${N8N_PORT:-5678}:n8n local"

# ─────────────────── 4. SUBIDA DO RUNTIME (COM OU SEM GPU) ────────────────────
echo ""
if [[ "$DOCKER_GPU_OK" == "True" ]] && [[ "$ACCEL_MODE" == "CUDA" ]]; then
  log_info "🚀 Subindo Full-Node com ACELERAÇÃO CUDA TOTAL NA GPU (docker-compose.gpu.yml)..."
  COMPOSE_ARGS=(docker compose -f docker-compose.yml -f docker-compose.gpu.yml)
else
  log_info "⚙️ Subindo Full-Node em MODO CPU DE ALTA PERFORMANCE (${CPU_THREADS} threads)..."
  COMPOSE_ARGS=(docker compose)
fi

if ! "${COMPOSE_ARGS[@]}" up -d; then
  log_error "Docker Compose não conseguiu iniciar todos os serviços."
  log_info "Status do Elasticsearch:"
  docker compose ps elasticsearch || true
  log_info "Últimas mensagens do Elasticsearch:"
  docker compose logs --no-color --tail=40 elasticsearch || true
  die "Consulte o erro acima. Após corrigir a causa, execute ./start.sh para tentar novamente."
fi

python3 "$NODE_DIR/../scripts/ollama-autoscaler.py" --project full-node --prepare

log_info "Aguardando serviços essenciais atingirem status HEALTHY..."

# Aguarda PostgreSQL
for i in $(seq 1 30); do
  if docker exec fn_postgres pg_isready -U app_user -d app_db >/dev/null 2>&1; then
    log_ok "PostgreSQL 16 (Fonte da Verdade) ONLINE."
    break
  fi
  sleep 2
  if [[ $i -eq 30 ]]; then die "Tempo limite excedido aguardando PostgreSQL."; fi
done

# Aguarda Elasticsearch
for i in $(seq 1 35); do
  if curl -sf -u "elastic:${ELASTIC_PASSWORD}" "http://localhost:${ES_PORT:-9200}/_cluster/health" >/dev/null 2>&1; then
    log_ok "Elasticsearch 8.x (Motor Vetorial RAG) ONLINE."
    break
  fi
  sleep 3
  if [[ $i -eq 35 ]]; then die "Tempo limite excedido aguardando Elasticsearch."; fi
done

# ─────────────────── 5. PROVISIONAMENTO DO ÍNDICE RAG kNN ────────────────────
log_info "Provisionando índice de vetores kNN no Elasticsearch..."
ES_INDEX="rag_knowledge_base"
MAPPING_FILE="$NODE_DIR/elasticsearch/mappings/rag_knowledge_base.json"

if [[ -f "$MAPPING_FILE" ]]; then
  STATUS_CODE=$(curl -s -o /dev/null -w "%{http_code}" -u "elastic:${ELASTIC_PASSWORD}" "http://localhost:${ES_PORT:-9200}/${ES_INDEX}")
  if [[ "$STATUS_CODE" -eq 404 ]]; then
    curl -s -X PUT "http://localhost:${ES_PORT:-9200}/${ES_INDEX}" \
      -u "elastic:${ELASTIC_PASSWORD}" \
      -H "Content-Type: application/json" \
      -d @"$MAPPING_FILE" >/dev/null
    log_ok "Índice vetorial '${ES_INDEX}' provisionado (768 dimensões / Cosine)."
  else
    log_ok "Índice vetorial '${ES_INDEX}' já existe no cluster."
  fi
fi

# ─────────────────── 6. CONCLUSÃO & DASHBOARD UNIFICADO ───────────────────────
PRIMARY_IP=$(echo "$HW_JSON" | python3 -c "import sys, json; print(json.load(sys.stdin)['network_ip'])")

echo ""
printf "${GREEN}${BOLD}══════════════════════════════════════════════════════════════════════${RESET}\n"
printf "${GREEN}${BOLD}         ✔ INSTALAÇÃO DO FULL-NODE CONCLUÍDA COM SUCESSO!             ${RESET}\n"
printf "${GREEN}${BOLD}══════════════════════════════════════════════════════════════════════${RESET}\n"
echo ""
echo "  📌 Endpoints do Sistema no Nó:"
echo "     • Frontend:            http://aiex.com:3000/ (Vite; encaminhe DNS para este host)"
echo "     • Gateway interno:     http://${PRIMARY_IP}:${GATEWAY_PORT:-3001} (API/Ollama; proteja com reverse proxy TLS)"
echo "     • API Multi-Tenant:    http://${PRIMARY_IP}:8080 (use PUBLIC_API_ENDPOINT)"
echo "     • API pública direta:  http://aiex.com:8080 (HTTP; requer DNS/firewall apontando para este host)"
echo "     • API com TLS:         https://aiex.com:8080 (requer proxy TLS na porta 8080 encaminhando à API HTTP)"
echo "     • Frontend com TLS:    https://aiex.com:5173 (proxy TLS encaminha para http://localhost:3000/)"
echo "       O Frontend deve ser instalado/iniciado com ./scripts/deploy.sh install frontend e start frontend."
echo "       HTTPS não é terminado por padrão nesses serviços; configure certificados e proxy reverso antes de expor."
echo "     • Ollama:              http://${PRIMARY_IP}:11434"
echo "     • Elasticsearch:       http://${PRIMARY_IP}:9200"
echo "     • PostgreSQL:          ${PRIMARY_IP}:5432 (app_db)"
echo ""
echo "  📌 Modo de Operação Ativado: [${ACCEL_MODE}]"
if [[ "$ACCEL_MODE" == "CUDA" ]]; then
  echo "     🚀 Inferência acelerada por GPU NVIDIA."
else
  echo "     ⚙️  Inferência em CPU com ${CPU_THREADS} threads e otimizações SIMD."
fi
echo ""
echo "  📌 Ações e Comandos Úteis:"
echo "     • Cadastro: use a interface autenticada e depois a tela administrativa Aprovações."
echo "     • O proprietário recebe o back-conf após aprovação informando o PIN cadastrado."
echo ""
echo "     • Exportar data-conf para conectar outro nó remoto:"
printf "       ${BLUE}./bin/full-node-tool export-data-conf${RESET}\n"
echo ""
echo "     • Auditar e testar conectividade com qualquer nó remoto via .conf:"
printf "       ${BLUE}./bin/full-node-tool probe-remote <arquivo.enc>${RESET}\n"
echo ""
echo "     • Status dos serviços: ./status.sh"
echo "     • Parar serviços:      ./stop.sh"
echo "     • Iniciar serviços:    ./start.sh"
echo ""
