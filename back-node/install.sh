#!/usr/bin/env bash
# ==============================================================================
# install.sh — Instalador Autônomo e Runtime do BACK-NODE (AlEx Grid)
#
# Papel do Nó: API REST / WebSocket + Motor de IA/RAG + Multi-Tenancy Seguro
#
# Requisitos Mínimos:
#   - Linux x86_64 ou aarch64
#   - 4 GB RAM + 2 vCPUs
#   - Docker Engine + Docker Compose plugin
#   - Python 3 com módulo cryptography
#   - Arquivo 'data-conf.enc' emitido pelo Data-Node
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
printf "${BOLD}║          ALEX GRID — INSTALADOR AUTÔNOMO DO BACK-NODE               ║${RESET}\n"
printf "${BOLD}║      API Multi-Tenant + Validador de Segurança e Emissão de Chaves    ║${RESET}\n"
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
  log_info "Instalando biblioteca de criptografia avançada para Python..."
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
  die "O daemon do Docker não está rodando ou seu usuário não tem permissão no socket docker."
fi

# ─────────────────── 2. ESTRUTURA DE DIRETÓRIOS E CHAVES ──────────────────────
log_info "Inicializando diretórios de segurança do Back-Node..."
mkdir -p "$NODE_DIR/bin" "$NODE_DIR/keys" "$NODE_DIR/config" "$NODE_DIR/nginx"
chmod 700 "$NODE_DIR/keys" "$NODE_DIR/config"
chmod +x "$NODE_DIR/bin/back-node-tool"

# Gera par de chaves Ed25519 do próprio Back-Node caso não exista
if [[ ! -f "$NODE_DIR/keys/back_node_ed25519.key" ]]; then
  log_info "Gerando par de chaves assimétricas Ed25519 do Back-Node..."
  python3 -c "
from cryptography.hazmat.primitives.asymmetric import ed25519
from cryptography.hazmat.primitives import serialization
from pathlib import Path

kdir = Path('$NODE_DIR/keys')
priv = ed25519.Ed25519PrivateKey.generate()
priv_pem = priv.private_bytes(
    encoding=serialization.Encoding.PEM,
    format=serialization.PrivateFormat.PKCS8,
    encryption_algorithm=serialization.NoEncryption()
)
pub_pem = priv.public_key().public_bytes(
    encoding=serialization.Encoding.PEM,
    format=serialization.PublicFormat.SubjectPublicKeyInfo
)
(kdir / 'back_node_ed25519.key').write_bytes(priv_pem)
(kdir / 'back_node_ed25519.key').chmod(0o600)
(kdir / 'back_node_ed25519.pub').write_bytes(pub_pem)
"
  log_ok "Chaves assimétricas Ed25519 geradas com sucesso."
else
  log_ok "Chaves Ed25519 do Back-Node já existentes."
fi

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

# ─────────────────── 3. IMPORTAÇÃO DO DATA-CONF ──────────────────────────────
log_info "Etapa de Conexão com o Data-Node..."

DATA_CONF_PATH="${1:-}"
if [[ -z "$DATA_CONF_PATH" ]]; then
  if [[ -f "$NODE_DIR/cluster.data-conf" ]]; then
    DATA_CONF_PATH="$NODE_DIR/cluster.data-conf"
  elif [[ -f "$NODE_DIR/data-conf.enc" ]]; then
    DATA_CONF_PATH="$NODE_DIR/data-conf.enc"
  elif [[ -f "$NODE_DIR/../data-node/cluster.data-conf" ]]; then
    DATA_CONF_PATH="$NODE_DIR/../data-node/cluster.data-conf"
  elif [[ -f "$NODE_DIR/../data-node/data-conf.enc" ]]; then
    DATA_CONF_PATH="$NODE_DIR/../data-node/data-conf.enc"
  fi
fi

if [[ -z "$DATA_CONF_PATH" ]] || [[ ! -f "$DATA_CONF_PATH" ]]; then
  echo ""
  printf "  ${YELLOW}Nenhum arquivo cluster.data-conf foi detectado automaticamente.${RESET}\n"
  read -r -p "  Informe o caminho do arquivo 'cluster.data-conf': " USER_INPUT_PATH
  if [[ -n "$USER_INPUT_PATH" ]] && [[ -f "$USER_INPUT_PATH" ]]; then
    DATA_CONF_PATH="$USER_INPUT_PATH"
  else
    die "O Back-Node exige um data-conf válido do Data-Node. Nenhum serviço foi iniciado."
  fi
fi

if [[ -n "$DATA_CONF_PATH" ]] && [[ -f "$DATA_CONF_PATH" ]]; then
  log_info "Importando configuração autenticada de: $DATA_CONF_PATH"
  TRUSTED_FINGERPRINT="${DATA_NODE_TRUSTED_FINGERPRINT:-}"
  if [[ -z "$TRUSTED_FINGERPRINT" ]]; then
    read -r -p "  Fingerprint SHA-256 do Data-Node (16 caracteres, obtido por canal independente): " TRUSTED_FINGERPRINT
  fi
  TRUSTED_FINGERPRINT="${TRUSTED_FINGERPRINT//:/}"
  TRUSTED_FINGERPRINT="${TRUSTED_FINGERPRINT// /}"
  [[ "$TRUSTED_FINGERPRINT" =~ ^[[:xdigit:]]{16}$ ]] \
    || die "Fingerprint confiável inválido; informe exatamente 16 caracteres hexadecimais."
  "$NODE_DIR/bin/back-node-tool" import-data-conf "$DATA_CONF_PATH" \
    --trusted-fingerprint "$TRUSTED_FINGERPRINT" --env-out "$NODE_DIR/.env"
  log_ok "Parâmetros do Data-Node importados e validados com sucesso."
fi

# Garante presença de segredos de aplicação no .env
if ! grep -q '^POSTGRES_URL=jdbc:postgresql://' "$NODE_DIR/.env"; then
  die "O data-conf não produziu uma conexão PostgreSQL válida. Verifique a importação."
fi
if ! grep -q '^JWT_SECRET=' "$NODE_DIR/.env"; then
  echo "JWT_SECRET=$(openssl rand -hex 32)" >> "$NODE_DIR/.env"
fi

ensure_env_setting() {
  local key="$1"
  local prompt="$2"
  local value
  local existing
  existing="$(awk -F= -v key="$key" '$1 == key { sub(/^[^=]*=/, ""); value = $0 } END { print value }' "$NODE_DIR/.env")"
  if [[ -n "$existing" ]] \
      && ! [[ "$key" == "ADMIN_EMAILS" && "$existing" == "admin@alexai.com,alam@alexai.com" ]]; then
    return
  fi
  read -r -p "  ${prompt}: " value || die "Entrada encerrada antes de informar ${key}."
  [[ -n "$value" ]] || die "${key} é obrigatório para inicializar a autenticação."
  printf '%s=%s\n' "$key" "$value" >> "$NODE_DIR/.env"
}

ensure_env_setting ADMIN_EMAILS "E-mails de administradores (separados por vírgula)"
ensure_env_setting GOOGLE_CLIENT_ID "Google OAuth Client ID"

# Função para verificar se é IP privado (RFC1918)
is_private_ip() {
  local ip="$1"
  [[ "$ip" =~ ^10\. ]] && return 0
  [[ "$ip" =~ ^192\.168\. ]] && return 0
  [[ "$ip" =~ ^172\.(1[6-9]|2[0-9]|3[0-1])\. ]] && return 0
  [[ "$ip" == "127.0.0.1" ]] && return 0
  return 1
}

if ! grep -q '^PUBLIC_API_ENDPOINT=.' "$NODE_DIR/.env"; then
  read -r -p "  URL pública do Back-Node (ex.: https://api.seudominio.com ou http://localhost:3001): " PUBLIC_API_ENDPOINT \
    || die "Entrada encerrada antes de informar PUBLIC_API_ENDPOINT."
  # Permite HTTPS (qualquer domínio) ou HTTP em localhost/IPs privados (RFC1918)
  if [[ "$PUBLIC_API_ENDPOINT" == https://* ]]; then
    : # OK - HTTPS em qualquer domínio
  elif [[ "$PUBLIC_API_ENDPOINT" == http://* ]]; then
    # Extrai o host da URL
    host="${PUBLIC_API_ENDPOINT#http://}"
    host="${host%%:*}"  # Remove porta se houver
    host="${host%%/*}"  # Remove path se houver
    if is_private_ip "$host"; then
      : # OK - HTTP em IP privado/localhost
    else
      die "Use HTTPS para endpoints públicos, ou HTTP apenas em localhost/IPs privados (192.168.x.x, 10.x.x.x, 172.16-31.x.x)."
    fi
  else
    die "URL deve começar com http:// ou https://"
  fi
  printf 'PUBLIC_API_ENDPOINT=%s\n' "$PUBLIC_API_ENDPOINT" >> "$NODE_DIR/.env"
fi
PUBLIC_API_ENDPOINT="$(grep '^PUBLIC_API_ENDPOINT=' "$NODE_DIR/.env" | tail -n 1 | cut -d= -f2-)"
# Revalida
if [[ "$PUBLIC_API_ENDPOINT" == https://* ]]; then
  : # OK
elif [[ "$PUBLIC_API_ENDPOINT" == http://* ]]; then
  host="${PUBLIC_API_ENDPOINT#http://}"
  host="${host%%:*}"
  host="${host%%/*}"
  if ! is_private_ip "$host"; then
    die "PUBLIC_API_ENDPOINT precisa usar HTTPS ou HTTP em localhost/IPs privados (RFC1918)."
  fi
else
  die "PUBLIC_API_ENDPOINT inválido: deve começar com http:// ou https://"
fi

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

# Carrega .env para validação
# shellcheck source=/dev/null
source "$NODE_DIR/.env"

# Validação de exposição de rede — falha se BIND_IP=0.0.0.0 sem flag explícita
if [[ "${API_BIND_IP:-127.0.0.1}" == "0.0.0.0" ]] && [[ "${ALLOW_PUBLIC_BIND:-}" != "true" ]]; then
  log_error "API_BIND_IP=0.0.0.0 expõe a API em todas as interfaces."
  log_error "Isso é PERIGOSO para produção. Use ALLOW_PUBLIC_BIND=true para confirmar intencionalmente."
  log_error "Exemplo: ALLOW_PUBLIC_BIND=true ./install.sh"
  die "Instalação abortada. Corrija API_BIND_IP no .env ou use a flag explícita."
fi
if [[ "${GATEWAY_BIND_IP:-127.0.0.1}" == "0.0.0.0" ]] && [[ "${ALLOW_PUBLIC_BIND:-}" != "true" ]]; then
  log_error "GATEWAY_BIND_IP=0.0.0.0 expõe o Gateway em todas as interfaces."
  log_error "Isso é PERIGOSO para produção. Use ALLOW_PUBLIC_BIND=true para confirmar intencionalmente."
  die "Instalação abortada. Corrija GATEWAY_BIND_IP no .env ou use a flag explícita."
fi
if [[ "${API_BIND_IP:-127.0.0.1}" == "0.0.0.0" ]] || [[ "${GATEWAY_BIND_IP:-127.0.0.1}" == "0.0.0.0" ]]; then
  log_warn "AVISO: BIND_IP=0.0.0.0 detectado. Serviços expostos publicamente."
  log_warn "Certifique-se de que firewall/security groups restringem o acesso."
fi

# ─────────────────── 4. INICIALIZAÇÃO DO RUNTIME ─────────────────────────────
log_info "Iniciando serviços do Back-Node (API Gateway + LLM Ollama)..."
if [[ -f "$NODE_DIR/.env" ]]; then
  # Verifica e corrige o .env antes de subir (hostname Docker vs IP de rede)
  log_info "Executando verificação de integridade do .env..."
  bash "$NODE_DIR/bin/check-env" || log_warn "check-env reportou problemas; verifique o .env manualmente."

  # Verifica conflitos de porta no host antes de subir os containers
  log_info "Verificando conflitos de porta no host..."
  bash "$NODE_DIR/bin/check-host-ports" \
    "${API_PORT:-8081}:API" \
    "${GATEWAY_PORT:-3001}:Gateway" \
    "${OLLAMA_PORT:-11434}:Ollama" \
    "${N8N_PORT:-5678}:n8n" \
    || die "Conflito de porta detectado. Libere as portas listadas e tente novamente."

  "$NODE_DIR/start.sh"
  log_ok "Containers subiram com sucesso."
else
  log_warn "Containers não foram inicializados porque o .env ainda não foi configurado."
fi

# ─────────────────── 5. CONCLUSÃO E INSTRUÇÕES ────────────────────────────────
echo ""
printf "${GREEN}${BOLD}══════════════════════════════════════════════════════════════════════${RESET}\n"
printf "${GREEN}${BOLD}       ✔ INSTALAÇÃO DO BACK-NODE CONCLUÍDA COM SUCESSO!                ${RESET}\n"
printf "${GREEN}${BOLD}══════════════════════════════════════════════════════════════════════${RESET}\n"
echo ""
echo "  📌 Configure o frontend para usar PUBLIC_API_ENDPOINT e consulte back-node/README.md."
echo "     O proprietário registra o negócio pela interface; administradores aprovam pela API."
echo "     Após a aprovação, o proprietário informa novamente o PIN para baixar o back-conf."
echo ""
