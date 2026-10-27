#!/usr/bin/env bash
# ==============================================================================
# deploy.sh — Gerenciador de Deploy e Publicação do AlEx Grid
#
# USO RÁPIDO:
#   ./scripts/deploy.sh            → abre o menu interativo
#   ./scripts/deploy.sh start      → inicia tudo nesta máquina
#   ./scripts/deploy.sh stop       → para tudo
#   ./scripts/deploy.sh status     → mostra o que está rodando
#   ./scripts/deploy.sh tunnel     → expõe publicamente via ngrok
#   ./scripts/deploy.sh aws        → prepara deploy gratuito na AWS (EC2)
#
# TOPOLOGIAS DISPONÍVEIS:
#   • Tudo em 1 máquina (full-node)   → mais simples, requer ≥8 GB RAM
#   • Separado (data + back + front)  → distribui a carga, padrão para VMs separadas
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

# ─── Cores ─────────────────────────────────────────────────────────────────────
if [[ -t 1 ]]; then
  G='\033[0;32m'; Y='\033[1;33m'; R='\033[0;31m'; B='\033[0;36m'
  BOLD='\033[1m'; DIM='\033[2m'; RESET='\033[0m'
else
  G=''; Y=''; R=''; B=''; BOLD=''; DIM=''; RESET=''
fi

ok()   { printf "  ${G}✔${RESET}  %s\n" "$*"; }
info() { printf "  ${B}→${RESET}  %s\n" "$*"; }
warn() { printf "  ${Y}⚠${RESET}  %s\n" "$*"; }
err()  { printf "  ${R}✖${RESET}  %s\n" "$*" >&2; }
die()  { err "$*"; exit 1; }

header() {
  echo ""
  printf "${BOLD}${B}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}\n"
  printf "${BOLD}${B}   ✦  AlEx Grid  —  %s${RESET}\n" "$1"
  printf "${BOLD}${B}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}\n"
  echo ""
}

# ─── Helpers ───────────────────────────────────────────────────────────────────

_require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "Dependência ausente: '$1'. Instale-a e tente novamente."
}

_require_docker() {
  _require_cmd docker
  docker info >/dev/null 2>&1 || die "Docker não está rodando. Inicie o daemon (sudo systemctl start docker) e tente novamente."
  docker compose version >/dev/null 2>&1 || die "Docker Compose plugin não instalado. Instale com: sudo apt install docker-compose-plugin"
}

# Aguarda a API do back-node (ou full-node) ficar saudável
_wait_api() {
  local dir="$1"  # diretório que contém .env
  local port
  port="$(awk -F= '$1=="API_PORT"{print $2}' "$dir/.env" 2>/dev/null || echo 8080)"
  port="${port:-8080}"
  info "Aguardando API em http://127.0.0.1:${port}/actuator/health ..."
  local i
  for i in $(seq 1 60); do
    if curl -sf --max-time 2 "http://127.0.0.1:${port}/actuator/health" >/dev/null 2>&1; then
      ok "API saudável na porta ${port}."
      return 0
    fi
    sleep 2
  done
  err "API não ficou saudável em 120 s."
  info "Logs: cd ${dir} && docker compose logs --tail=50 backend_api"
  return 1
}

# Lê uma variável do .env
_env_get() {
  local file="$1" key="$2"
  awk -F= -v k="$key" '$1==k{print substr($0,length(k)+2)}' "$file" | tail -1
}

# Define/substitui uma variável no .env
_env_set() {
  local file="$1" key="$2" value="$3"
  if grep -q "^${key}=" "$file" 2>/dev/null; then
    sed -i "s|^${key}=.*|${key}=${value}|" "$file"
  else
    printf '%s=%s\n' "$key" "$value" >> "$file"
  fi
}

# ─── OPERAÇÕES DE NÓ ───────────────────────────────────────────────────────────

_node_start() {
  local node="$1"
  local dir="${ROOT_DIR}/${node}"
  [[ -f "${dir}/.env" ]] || die "Nó '${node}' não está configurado. Execute a instalação primeiro."
  info "Iniciando ${node}..."
  (cd "$dir" && bash start.sh)
  case "$node" in
    back-node|full-node) _wait_api "$dir" || return 1 ;;
  esac
}

_node_stop() {
  local node="$1"
  local dir="${ROOT_DIR}/${node}"
  info "Parando ${node}..."
  (cd "$dir" && bash stop.sh 2>/dev/null) || true
}

_node_install() {
  local node="$1"
  local dir="${ROOT_DIR}/${node}"
  info "Instalando ${node}..."
  (cd "$dir" && bash install.sh)
  case "$node" in
    back-node|full-node) _wait_api "$dir" ;;
  esac
}

_node_status() {
  local node="$1"
  local dir="${ROOT_DIR}/${node}"
  printf "\n${BOLD}  ── %s ──${RESET}\n" "$node"
  if [[ ! -f "${dir}/.env" ]]; then
    warn "Não instalado."
    return
  fi
  (cd "$dir" && docker compose ps --format "table {{.Name}}\t{{.Status}}\t{{.Ports}}" 2>/dev/null) || warn "Nenhum container encontrado."
}

_frontend_start() {
  local dir="${ROOT_DIR}/frontend"
  local port="${DEPLOY_FRONTEND_PORT:-3000}"
  local pid_file="${dir}/.deploy-vite.pid"
  [[ -d "${dir}/node_modules" ]] || die "Frontend não instalado. Execute: cd frontend && npm install"
  if [[ -f "$pid_file" ]]; then
    local pid; read -r pid < "$pid_file" || true
    if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then
      warn "Frontend já está rodando (PID $pid) em http://localhost:${port}"
      return 0
    fi
    rm -f "$pid_file"
  fi
  info "Iniciando frontend na porta ${port}..."
  (cd "$dir" && node ./node_modules/vite/bin/vite.js --host 0.0.0.0 --port "$port") >"${dir}/.deploy-vite.log" 2>&1 &
  local pid=$!
  echo "$pid" > "$pid_file"
  sleep 2
  kill -0 "$pid" 2>/dev/null || die "Frontend falhou ao iniciar. Veja: ${dir}/.deploy-vite.log"
  ok "Frontend rodando em http://localhost:${port} (PID ${pid})"
}

_frontend_stop() {
  local pid_file="${ROOT_DIR}/frontend/.deploy-vite.pid"
  [[ -f "$pid_file" ]] || { warn "Frontend não foi iniciado por este gerenciador."; return; }
  local pid; read -r pid < "$pid_file" || true
  [[ "$pid" =~ ^[0-9]+$ ]] && kill "$pid" 2>/dev/null || true
  rm -f "$pid_file"
  ok "Frontend parado."
}

# ─── MODOS DE DEPLOY ───────────────────────────────────────────────────────────

cmd_start_all() {
  header "Iniciando Tudo"
  _require_docker
  _node_start data-node
  _node_start back-node
  _frontend_start
  echo ""
  ok "Sistema completo rodando."
  _show_urls
}

cmd_stop_all() {
  header "Parando Tudo"
  _frontend_stop
  _node_stop back-node
  _node_stop data-node
  ok "Todos os serviços parados."
}

cmd_status() {
  header "Status dos Serviços"
  _node_status data-node
  _node_status back-node
  echo ""
  printf "${BOLD}  ── frontend ──${RESET}\n"
  local pid_file="${ROOT_DIR}/frontend/.deploy-vite.pid"
  if [[ -f "$pid_file" ]]; then
    local pid; read -r pid < "$pid_file" || true
    if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then
      ok "Vite em execução (PID $pid) — http://localhost:${DEPLOY_FRONTEND_PORT:-3000}"
    else
      warn "PID salvo ($pid) não está mais ativo."
    fi
  else
    warn "Frontend parado."
  fi
  echo ""
  _show_urls
}

cmd_install() {
  local target="${1:-}"
  header "Instalação"
  _require_docker
  if [[ -z "$target" ]]; then
    echo "  O que você quer instalar?"
    echo ""
    echo "  1) Tudo nesta máquina (recomendado para início rápido)"
    echo "  2) Full-Node (banco + API + IA em stack única, requer ≥8 GB RAM)"
    echo "  3) Só o Data-Node  (banco de dados + busca)"
    echo "  4) Só o Back-Node  (API + IA, requer Data-Node já rodando)"
    echo "  5) Só o Frontend   (painel web)"
    echo "  0) Voltar"
    echo ""
    read -r -p "  Escolha: " target_num
    case "$target_num" in
      1) target=all ;;
      2) target=full-node ;;
      3) target=data-node ;;
      4) target=back-node ;;
      5) target=frontend ;;
      0) return 0 ;;
      *) die "Opção inválida." ;;
    esac
  fi
  case "$target" in
    all)
      _node_install data-node
      _node_install back-node
      (cd "${ROOT_DIR}/frontend" && npm install)
      ok "Instalação completa concluída. Execute: ./scripts/deploy.sh start"
      ;;
    full-node)
      _node_install full-node
      (cd "${ROOT_DIR}/frontend" && npm install)
      ok "Full-Node instalado."
      ;;
    data-node|back-node|full-node)
      _node_install "$target"
      ;;
    frontend)
      (cd "${ROOT_DIR}/frontend" && npm install)
      ok "Dependências do frontend instaladas."
      ;;
    *)
      die "Alvo desconhecido: ${target}. Use: all, data-node, back-node, full-node, frontend"
      ;;
  esac
}

cmd_rebuild() {
  local target="${1:-back-node}"
  header "Reconstruindo ${target}"
  _require_docker
  case "$target" in
    back-node|full-node)
      local dir="${ROOT_DIR}/${target}"
      info "Reconstruindo imagem backend_api..."
      (cd "$dir" && docker compose build backend_api)
      (cd "$dir" && docker compose up -d --no-deps --force-recreate backend_api)
      _wait_api "$dir"
      ;;
    frontend)
      (cd "${ROOT_DIR}/frontend" && npm run build)
      ok "Build de produção gerado em frontend/dist/"
      ;;
    *)
      die "Use: rebuild back-node | frontend | full-node"
      ;;
  esac
}

_show_urls() {
  local back_env="${ROOT_DIR}/back-node/.env"
  local full_env="${ROOT_DIR}/full-node/.env"
  local env_file=""
  [[ -f "$back_env" ]] && env_file="$back_env"
  [[ -f "$full_env" ]] && env_file="$full_env"

  local public_url=""
  [[ -n "$env_file" ]] && public_url="$(_env_get "$env_file" PUBLIC_API_ENDPOINT)"

  printf "${DIM}  ─────────────────────────────────────────${RESET}\n"
  printf "  ${BOLD}Frontend:${RESET}  http://localhost:${DEPLOY_FRONTEND_PORT:-3000}\n"
  printf "  ${BOLD}API:${RESET}       http://localhost:3001\n"
  if [[ -n "$public_url" && "$public_url" != "http://localhost"* ]]; then
    printf "  ${BOLD}URL Pública:${RESET} %s\n" "$public_url"
  fi
  printf "${DIM}  ─────────────────────────────────────────${RESET}\n"
  echo ""
}

# ─── PUBLICAÇÃO VIA NGROK ─────────────────────────────────────────────────────

cmd_tunnel() {
  header "Publicação via ngrok"

  # Verifica pré-requisitos
  if ! command -v ngrok >/dev/null 2>&1; then
    echo ""
    warn "ngrok não está instalado."
    echo ""
    echo "  Para instalar:"
    echo ""
    echo "  1) Crie uma conta gratuita em https://dashboard.ngrok.com/signup"
    echo "  2) Instale o ngrok:"
    echo "       curl -sSL https://ngrok-agent.s3.amazonaws.com/ngrok.asc | sudo tee /etc/apt/trusted.gpg.d/ngrok.asc >/dev/null"
    echo "       echo 'deb https://ngrok-agent.s3.amazonaws.com buster main' | sudo tee /etc/apt/sources.list.d/ngrok.list"
    echo "       sudo apt update && sudo apt install ngrok"
    echo "  3) Autentique: ngrok config add-authtoken <SEU_TOKEN>"
    echo "  4) Execute novamente: ./scripts/deploy.sh tunnel"
    echo ""
    return 1
  fi

  echo "  Este comando expõe a API e o frontend do AlEx Grid com URLs HTTPS públicas."
  echo "  Útil para testes com clientes externos, Google OAuth e apps mobile."
  echo ""
  echo "  Opções de túnel:"
  echo "  1) API (back-node porta 3001) + Frontend (porta 3000) — URLs aleatórias"
  echo "  2) API (back-node porta 3001) + Frontend (porta 3000) — domínio fixo (requer plano pago)"
  echo "  3) Só a API"
  echo "  4) Só o Frontend"
  echo "  0) Voltar"
  echo ""
  read -r -p "  Escolha: " tunnel_choice

  local api_port=3001
  local fe_port="${DEPLOY_FRONTEND_PORT:-3000}"

  case "$tunnel_choice" in
    1|2)
      local ngrok_domain=""
      if [[ "$tunnel_choice" == "2" ]]; then
        read -r -p "  Domínio fixo ngrok (ex: meuapp.ngrok-free.app): " ngrok_domain
      fi

      info "Iniciando ngrok para API (porta ${api_port})..."

      # Inicia ngrok em background para a API
      if [[ -n "$ngrok_domain" ]]; then
        ngrok http --domain="${ngrok_domain}" "${api_port}" --log=stdout &
      else
        ngrok http "${api_port}" --log=stdout &
      fi
      local ngrok_pid=$!
      sleep 3

      # Obtém a URL pública da API
      local api_url=""
      for _ in $(seq 1 10); do
        api_url="$(curl -sf http://localhost:4040/api/tunnels 2>/dev/null \
          | python3 -c "import sys,json; tunnels=json.load(sys.stdin)['tunnels']; print(next((t['public_url'] for t in tunnels if t['proto']=='https'),''))" 2>/dev/null || echo "")"
        [[ -n "$api_url" ]] && break
        sleep 1
      done

      if [[ -z "$api_url" ]]; then
        kill "$ngrok_pid" 2>/dev/null || true
        die "Não foi possível obter a URL pública do ngrok. Verifique o token de autenticação."
      fi

      ok "API pública: ${api_url}"

      # Atualiza .env com a nova URL pública
      local env_file="${ROOT_DIR}/back-node/.env"
      [[ -f "$env_file" ]] || env_file="${ROOT_DIR}/full-node/.env"
      if [[ -f "$env_file" ]]; then
        _env_set "$env_file" PUBLIC_API_ENDPOINT "$api_url"
        ok "PUBLIC_API_ENDPOINT atualizado em $(basename "$(dirname "$env_file")")/.env"
        info "Reconstruindo backend_api para aplicar nova URL..."
        local node_dir="$(dirname "$env_file")"
        local node_name="$(basename "$node_dir")"
        (cd "$node_dir" && docker compose up -d --no-deps --force-recreate backend_api) 2>/dev/null || true
      fi

      echo ""
      echo "  ┌─────────────────────────────────────────────────────────────────┐"
      printf "  │  ${BOLD}API pública:${RESET}  %-47s│\n" "$api_url"
      echo "  │                                                                 │"
      printf "  │  ${BOLD}Frontend local:${RESET}  http://localhost:%-32s│\n" "${fe_port}"
      echo "  │                                                                 │"
      echo "  │  Para expor o frontend também, inicie outro terminal com:       │"
      printf "  │  ${DIM}ngrok http %s${RESET}%-43s│\n" "$fe_port" ""
      echo "  └─────────────────────────────────────────────────────────────────┘"
      echo ""
      warn "Deixe este terminal aberto enquanto o túnel estiver ativo."
      warn "Para usar Google OAuth com a URL pública, adicione ${api_url} como"
      warn "origem autorizada no Google Cloud Console → APIs → Credenciais."
      echo ""
      wait "$ngrok_pid" || true
      ;;

    3)
      info "Iniciando ngrok para API (porta ${api_port})..."
      ngrok http "${api_port}"
      ;;

    4)
      info "Iniciando ngrok para Frontend (porta ${fe_port})..."
      ngrok http "${fe_port}"
      ;;

    0) return 0 ;;
    *) die "Opção inválida." ;;
  esac
}

# ─── PUBLICAÇÃO NA AWS FREE TIER ──────────────────────────────────────────────

cmd_aws() {
  header "Deploy na AWS Free Tier"

  echo "  O AlEx Grid pode rodar gratuitamente na AWS usando:"
  echo ""
  echo "    • EC2 t3.micro (750h/mês grátis por 12 meses)"
  echo "    • EBS 30 GB gp2 (armazenamento grátis por 12 meses)"
  echo "    • IP Elástico gratuito enquanto a instância estiver rodando"
  echo ""
  echo "  Limitações do tier gratuito:"
  echo "    • RAM: 1 GB — suficiente para data-node + back-node leve (sem Ollama GPU)"
  echo "    • Ollama rodará em CPU, mais lento (recomenda-se t3.small ou t3.medium para produção)"
  echo ""
  echo "  O que este comando faz:"
  echo "  1) Gera scripts prontos para copiar/colar no console AWS"
  echo "  2) Gera um user-data.sh para boot automático da instância EC2"
  echo "  3) Mostra o passo a passo completo"
  echo ""
  echo "  Opções:"
  echo "  1) Gerar scripts de deploy AWS (full-node na EC2)"
  echo "  2) Ver passo a passo para instância AWS existente"
  echo "  3) Atualizar PUBLIC_API_ENDPOINT com IP/domínio da AWS"
  echo "  0) Voltar"
  echo ""
  read -r -p "  Escolha: " aws_choice

  case "$aws_choice" in
    1) _aws_generate_scripts ;;
    2) _aws_guide ;;
    3) _aws_update_endpoint ;;
    0) return 0 ;;
    *) die "Opção inválida." ;;
  esac
}

_aws_generate_scripts() {
  local out_dir="${ROOT_DIR}/scripts/aws"
  mkdir -p "$out_dir"

  # ── user-data.sh ───────────────────────────────────────────────────────────
  cat > "${out_dir}/user-data.sh" << 'USERDATA'
#!/usr/bin/env bash
# user-data.sh — Boot automático de instância EC2 para AlEx Grid (Full-Node)
# Cole este script no campo "User data" ao criar a instância EC2.
# Compatível com: Ubuntu 22.04 LTS / Ubuntu 24.04 LTS (arm64 ou x86_64)
set -euo pipefail
exec > /var/log/alexgrid-bootstrap.log 2>&1

echo "[1/7] Atualizando pacotes..."
apt-get update -qq
apt-get install -y -qq git curl ca-certificates gnupg lsb-release python3 python3-pip openssl

echo "[2/7] Instalando Docker..."
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
chmod a+r /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
  https://download.docker.com/linux/ubuntu $(lsb_release -cs) stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update -qq
apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable docker
usermod -aG docker ubuntu

echo "[3/7] Ajustando parâmetros do kernel para Elasticsearch..."
sysctl -w vm.max_map_count=262144
echo "vm.max_map_count=262144" >> /etc/sysctl.conf

echo "[4/7] Clonando repositório AlEx Grid..."
# ⚠️  SUBSTITUA a URL abaixo pelo endereço do seu repositório
REPO_URL="https://github.com/SEU_USUARIO/AIia-main.git"
git clone --depth 1 "$REPO_URL" /opt/alexgrid
chown -R ubuntu:ubuntu /opt/alexgrid

echo "[5/7] Instalando dependências Python..."
pip3 install --quiet cryptography

echo "[6/7] Configurando serviço systemd para reinício automático..."
cat > /etc/systemd/system/alexgrid.service << 'SERVICE'
[Unit]
Description=AlEx Grid Full-Node
After=docker.service network-online.target
Requires=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/opt/alexgrid
ExecStart=/opt/alexgrid/scripts/deploy.sh start full-node
ExecStop=/opt/alexgrid/scripts/deploy.sh stop full-node
User=ubuntu
Environment=HOME=/home/ubuntu

[Install]
WantedBy=multi-user.target
SERVICE
systemctl daemon-reload
systemctl enable alexgrid

echo "[7/7] Bootstrap concluído."
echo "Próximo passo: sudo -u ubuntu bash /opt/alexgrid/full-node/install.sh"
USERDATA

  chmod +x "${out_dir}/user-data.sh"

  # ── Makefile para deploy remoto via SSH ────────────────────────────────────
  cat > "${out_dir}/Makefile" << 'MAKEFILE'
# Makefile — Deploy remoto do AlEx Grid na AWS
# Uso: make deploy HOST=ec2-xx-xx-xx-xx.compute-1.amazonaws.com KEY=~/.ssh/sua-chave.pem
#
HOST     ?= INSIRA_IP_OU_DNS_EC2
KEY      ?= ~/.ssh/alexgrid.pem
USER     ?= ubuntu
SSH      := ssh -i $(KEY) -o StrictHostKeyChecking=no $(USER)@$(HOST)
SCP      := scp -i $(KEY) -o StrictHostKeyChecking=no
REPO_DIR := /opt/alexgrid

.PHONY: ping sync install start stop status logs tunnel

ping:
	$(SSH) "echo 'Conexão OK'"

# Sincroniza código local para a EC2 (exclui node_modules, .git, dados)
sync:
	rsync -avz --progress \
	  --exclude '.git' --exclude 'node_modules' --exclude '*/dist' \
	  --exclude '*/data' --exclude '*.log' \
	  -e "ssh -i $(KEY) -o StrictHostKeyChecking=no" \
	  $(CURDIR)/../../ $(USER)@$(HOST):$(REPO_DIR)/

install: sync
	$(SSH) "cd $(REPO_DIR) && sudo bash full-node/install.sh"

start:
	$(SSH) "cd $(REPO_DIR) && bash scripts/deploy.sh start full-node"

stop:
	$(SSH) "cd $(REPO_DIR) && bash scripts/deploy.sh stop full-node"

status:
	$(SSH) "cd $(REPO_DIR) && bash scripts/deploy.sh status"

logs:
	$(SSH) "cd $(REPO_DIR)/full-node && docker compose logs --tail=100 -f backend_api"

# Abre túnel SSH para acessar localmente as portas da EC2
tunnel:
	ssh -i $(KEY) -N \
	  -L 3001:localhost:3001 \
	  -L 3000:localhost:3000 \
	  -L 5678:localhost:5678 \
	  $(USER)@$(HOST)
MAKEFILE

  # ── Guia de Security Group ─────────────────────────────────────────────────
  cat > "${out_dir}/aws-security-group.md" << 'SGDOC'
# Regras do Security Group para AlEx Grid

## Entrada (Inbound Rules)

| Tipo       | Protocolo | Porta | Fonte          | Descrição                        |
|------------|-----------|-------|----------------|----------------------------------|
| SSH        | TCP       | 22    | Seu IP / 0.0.0.0/0 | Acesso SSH (restrinja ao seu IP) |
| HTTP       | TCP       | 80    | 0.0.0.0/0      | Redirecionamento para HTTPS      |
| HTTPS      | TCP       | 443   | 0.0.0.0/0      | Frontend + API (via Nginx/Certbot) |
| Custom TCP | TCP       | 3001  | 0.0.0.0/0      | API Gateway (uso temporário/dev) |
| Custom TCP | TCP       | 3000  | 0.0.0.0/0      | Frontend dev (uso temporário)    |

## Saída (Outbound Rules)
Mantenha "All traffic → 0.0.0.0/0" (padrão AWS).

## HTTPS com domínio próprio (recomendado para produção)
1. Associe um Elastic IP à instância
2. Configure um registro A no seu DNS apontando para o Elastic IP
3. Na instância, instale Certbot:
   ```
   sudo apt install certbot python3-certbot-nginx
   sudo certbot --nginx -d api.seudominio.com
   ```
4. Atualize PUBLIC_API_ENDPOINT:
   ```
   ./scripts/deploy.sh aws   (opção 3)
   ```
SGDOC

  echo ""
  ok "Scripts AWS gerados em: scripts/aws/"
  echo ""
  echo "  Arquivos criados:"
  echo "    📄 scripts/aws/user-data.sh      → cole no campo User Data ao criar a EC2"
  echo "    📄 scripts/aws/Makefile           → deploy remoto via SSH (make deploy HOST=...)"
  echo "    📄 scripts/aws/aws-security-group.md → portas a abrir no Security Group"
  echo ""
  echo "  Passo a passo resumido:"
  echo "  ─────────────────────────────────────────────────────────────────────"
  echo "  1. No console AWS EC2 → Launch Instance:"
  echo "     • AMI: Ubuntu 22.04 LTS (64-bit x86 ou ARM)"
  echo "     • Tipo: t3.micro (Free Tier) ou t3.small (recomendado com Ollama)"
  echo "     • Armazenamento: ≥ 20 GB gp3"
  echo "     • Security Group: abra as portas 22, 3001, 3000 (ver aws-security-group.md)"
  echo "     • User data: cole o conteúdo de scripts/aws/user-data.sh"
  echo ""
  echo "  2. Após a instância iniciar (2-3 min), conecte via SSH:"
  echo "     ssh -i sua-chave.pem ubuntu@<IP_DA_EC2>"
  echo ""
  echo "  3. Edite a URL do repositório em user-data.sh e execute:"
  echo "     cd /opt/alexgrid && bash full-node/install.sh"
  echo ""
  echo "  4. Acesse: http://<IP_DA_EC2>:3001"
  echo ""
}

_aws_guide() {
  echo ""
  echo "  ── Passo a passo para instância EC2 existente ──"
  echo ""
  echo "  Pré-requisitos na instância:"
  echo "    • Ubuntu 22.04+ com Docker instalado"
  echo "    • Portas 3001 e 3000 abertas no Security Group"
  echo ""
  echo "  Comandos a executar na instância:"
  echo ""
  echo "    # 1. Instalar dependências"
  echo "    sudo apt update && sudo apt install -y git python3 python3-pip openssl"
  echo "    pip3 install cryptography"
  echo ""
  echo "    # 2. Clonar o projeto"
  echo "    git clone https://github.com/SEU_USUARIO/AIia-main.git /opt/alexgrid"
  echo "    cd /opt/alexgrid"
  echo ""
  echo "    # 3. Ajustar parâmetro para Elasticsearch"
  echo "    echo 'vm.max_map_count=262144' | sudo tee -a /etc/sysctl.conf"
  echo "    sudo sysctl -w vm.max_map_count=262144"
  echo ""
  echo "    # 4. Instalar e iniciar"
  echo "    bash full-node/install.sh"
  echo ""
  echo "    # 5. Verificar"
  echo "    bash scripts/deploy.sh status"
  echo ""
  echo "  Após iniciar, acesse: http://<IP_DA_EC2>:3001"
  echo ""
}

_aws_update_endpoint() {
  echo ""
  read -r -p "  Informe o IP ou domínio público da AWS (ex: 54.123.45.67 ou api.meusite.com): " aws_host
  [[ -n "$aws_host" ]] || die "Endereço não pode ser vazio."

  local protocol="http"
  if [[ "$aws_host" == *.* ]] && ! [[ "$aws_host" =~ ^[0-9] ]]; then
    # Parece um domínio, assume HTTPS
    protocol="https"
  fi

  read -r -p "  Porta da API (padrão 3001, ou 443 se usar HTTPS): " aws_port
  aws_port="${aws_port:-3001}"

  local new_url="${protocol}://${aws_host}:${aws_port}"
  [[ "$aws_port" == "443" ]] && new_url="${protocol}://${aws_host}"

  local env_file="${ROOT_DIR}/back-node/.env"
  [[ -f "$env_file" ]] || env_file="${ROOT_DIR}/full-node/.env"
  [[ -f "$env_file" ]] || die "Arquivo .env não encontrado. Execute a instalação primeiro."

  local old_url
  old_url="$(_env_get "$env_file" PUBLIC_API_ENDPOINT)"
  _env_set "$env_file" PUBLIC_API_ENDPOINT "$new_url"
  ok "PUBLIC_API_ENDPOINT: ${old_url:-não definido} → ${new_url}"

  warn "Reinicie o backend para aplicar a mudança:"
  info "  cd $(dirname "$env_file") && docker compose up -d --no-deps --force-recreate backend_api"
  echo ""
}

# ─── DIAGNÓSTICO ───────────────────────────────────────────────────────────────

cmd_doctor() {
  header "Diagnóstico do Sistema"
  local issues=0

  _check() {
    local label="$1" cmd="$2"
    if eval "$cmd" >/dev/null 2>&1; then
      ok "$label"
    else
      warn "$label — NÃO ENCONTRADO"
      (( issues++ )) || true
    fi
  }

  _check "Docker instalado"            "command -v docker"
  _check "Docker rodando"              "docker info"
  _check "Docker Compose plugin"       "docker compose version"
  _check "Python 3"                    "command -v python3"
  _check "Python cryptography"         "python3 -c 'import cryptography'"
  _check "OpenSSL"                     "command -v openssl"
  _check "curl"                        "command -v curl"
  _check "git"                         "command -v git"
  _check "Node.js (para frontend)"     "command -v node"
  _check "ngrok (túnel opcional)"      "command -v ngrok"

  echo ""
  local map_count
  map_count="$(sysctl -n vm.max_map_count 2>/dev/null || echo 0)"
  if (( map_count >= 262144 )); then
    ok "vm.max_map_count = ${map_count} (Elasticsearch OK)"
  else
    warn "vm.max_map_count = ${map_count} (mínimo: 262144 para Elasticsearch)"
    info "  Corrija com: sudo sysctl -w vm.max_map_count=262144"
    info "  Para persistir: echo 'vm.max_map_count=262144' | sudo tee -a /etc/sysctl.conf"
    (( issues++ )) || true
  fi

  local mem_gib
  mem_gib="$(awk '/MemTotal/{printf "%.1f", $2/1048576}' /proc/meminfo 2>/dev/null || echo "?")"
  info "RAM disponível: ${mem_gib} GiB  (mínimo recomendado: 6 GB com Ollama)"

  echo ""
  if (( issues == 0 )); then
    ok "Sistema pronto para deploy."
  else
    warn "${issues} item(ns) precisam de atenção antes do deploy."
  fi
  echo ""
}

# ─── LOGS RÁPIDOS ──────────────────────────────────────────────────────────────

cmd_logs() {
  local target="${1:-back-node}"
  local lines="${2:-80}"
  _require_docker
  local dir="${ROOT_DIR}/${target}"
  [[ -f "${dir}/.env" ]] || die "Nó '${target}' não configurado."
  info "Últimas ${lines} linhas de ${target}/backend_api:"
  (cd "$dir" && docker compose logs --tail="${lines}" -f backend_api)
}

# ─── MENU INTERATIVO ───────────────────────────────────────────────────────────

interactive_menu() {
  while true; do
    header "Menu Principal"
    echo "  ${BOLD}O que você quer fazer?${RESET}"
    echo ""
    echo "  1) 🚀  Iniciar o sistema               (sobe tudo que estiver instalado)"
    echo "  2) ⏹   Parar o sistema                 (para todos os serviços)"
    echo "  3) 📊  Ver status                       (mostra o que está rodando)"
    echo "  4) 🔧  Instalar / configurar            (primeira vez ou reconfigurar)"
    echo "  5) 🔁  Reconstruir um serviço           (após mudanças no código)"
    echo "  6) 🌐  Publicar via ngrok               (URL pública HTTPS gratuita)"
    echo "  7) ☁️   Preparar deploy na AWS           (EC2 Free Tier)"
    echo "  8) 🩺  Diagnóstico do sistema           (verifica dependências)"
    echo "  9) 📋  Ver logs da API                  (depurar erros em tempo real)"
    echo "  0) Sair"
    echo ""
    read -r -p "  Escolha: " choice
    echo ""
    case "$choice" in
      1) _run cmd_start_all ;;
      2) _run cmd_stop_all ;;
      3) _run cmd_status ;;
      4) _run cmd_install ;;
      5)
        echo "  Qual serviço reconstruir?"
        echo "  1) back-node  2) frontend  3) full-node  0) Voltar"
        read -r -p "  Escolha: " rb
        case "$rb" in
          1) _run cmd_rebuild back-node ;;
          2) _run cmd_rebuild frontend ;;
          3) _run cmd_rebuild full-node ;;
          0) continue ;;
        esac
        ;;
      6) _run cmd_tunnel ;;
      7) _run cmd_aws ;;
      8) _run cmd_doctor ;;
      9)
        echo "  Qual nó? 1) back-node  2) full-node  0) Voltar"
        read -r -p "  Escolha: " ln
        case "$ln" in
          1) cmd_logs back-node ;;
          2) cmd_logs full-node ;;
          0) continue ;;
        esac
        ;;
      0) echo "  Até logo!"; exit 0 ;;
      *) warn "Opção inválida." ;;
    esac
  done
}

_run() {
  if "$@"; then
    ok "Concluído."
  else
    local code=$?
    err "Operação falhou (código ${code}). Verifique as mensagens acima."
  fi
  echo ""
  read -r -p "  Pressione Enter para voltar ao menu..." _ || true
}

# ─── COMPATIBILIDADE COM MENU ANTIGO (vm / node_actions) ──────────────────────
# Mantém os subcomandos que o deploy.sh antigo exportava, para não quebrar
# scripts ou documentação existente.

_compat_select_and_run() {
  local action="$1"
  local target="${2:-}"
  if [[ -n "$target" ]]; then
    case "$action" in
      start) _node_start "$target" 2>/dev/null || _frontend_start ;;
      stop)  _node_stop  "$target" 2>/dev/null || _frontend_stop ;;
      status) _node_status "$target" ;;
      install) cmd_install "$target" ;;
      rebuild) cmd_rebuild "$target" ;;
      logs)    cmd_logs    "$target" ;;
    esac
  else
    die "Informe um alvo. Ex: $0 ${action} back-node"
  fi
}

# ─── ENTRY POINT ───────────────────────────────────────────────────────────────

show_help() {
  cat << HELP

${BOLD}AlEx Grid — Deploy Manager${RESET}

${BOLD}USO:${RESET}
  ./scripts/deploy.sh [COMANDO] [ALVO]

${BOLD}COMANDOS RÁPIDOS:${RESET}
  (sem argumento)        Abre o menu interativo
  start                  Inicia tudo (data-node + back-node + frontend)
  stop                   Para tudo
  status                 Mostra o que está rodando
  install [alvo]         Instala/configura um componente
  rebuild [alvo]         Reconstrói a imagem Docker do componente
  logs [alvo]            Exibe logs em tempo real
  tunnel                 Expõe o sistema via ngrok (URL HTTPS pública)
  aws                    Gera scripts e guia para deploy na AWS Free Tier
  doctor                 Verifica dependências e configurações do sistema

${BOLD}ALVOS:${RESET}
  all           Todos os nós (data-node + back-node + frontend)
  data-node     Banco de dados (PostgreSQL + Elasticsearch)
  back-node     API + Motor de IA (Ollama + n8n)
  full-node     Stack completa em um só Docker Compose
  frontend      Painel web (Vite/React)

${BOLD}EXEMPLOS:${RESET}
  ./scripts/deploy.sh                    → menu interativo
  ./scripts/deploy.sh start              → inicia tudo
  ./scripts/deploy.sh install back-node  → instala só a API
  ./scripts/deploy.sh rebuild frontend   → gera novo build do frontend
  ./scripts/deploy.sh tunnel             → abre túnel ngrok
  ./scripts/deploy.sh aws                → guia AWS + gera scripts EC2
  ./scripts/deploy.sh logs back-node     → acompanha logs da API

HELP
}

COMMAND="${1:-}"
TARGET="${2:-}"

case "$COMMAND" in
  ""|menu)
    if [[ ! -t 0 ]]; then show_help; exit 2; fi
    interactive_menu
    ;;
  -h|--help|help) show_help ;;
  start)
    if [[ -z "$TARGET" || "$TARGET" == "all" ]]; then
      cmd_start_all
    else
      _compat_select_and_run start "$TARGET"
    fi
    ;;
  stop)
    if [[ -z "$TARGET" || "$TARGET" == "all" ]]; then
      cmd_stop_all
    else
      _compat_select_and_run stop "$TARGET"
    fi
    ;;
  status)  cmd_status ;;
  install) cmd_install "$TARGET" ;;
  rebuild) cmd_rebuild "${TARGET:-back-node}" ;;
  logs)    cmd_logs "${TARGET:-back-node}" "${3:-80}" ;;
  tunnel)  cmd_tunnel ;;
  aws)     cmd_aws ;;
  doctor)  cmd_doctor ;;
  # aliases do script antigo
  vm|node_actions) interactive_menu ;;
  deploy)
    case "$TARGET" in
      distributed) cmd_start_all ;;
      full-node)   _node_start full-node ;;
      node)        cmd_install "${3:-}" ;;
      *)           cmd_install "$TARGET" ;;
    esac
    ;;
  host)
    # Mantém compatibilidade: configura alias /etc/hosts
    [[ "$EUID" -eq 0 ]] || die "Execute com sudo: sudo $0 host"
    local_ip="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '/src/{for(i=1;i<=NF;i++) if($i=="src"){print $(i+1); exit}}')"
    [[ -n "$local_ip" ]] || die "Não foi possível detectar o IP local."
    sed -i '/aiex\.com/d' /etc/hosts
    echo "${local_ip} aiex.com" >> /etc/hosts
    ok "Alias configurado: aiex.com → ${local_ip}"
    ;;
  images)
    # Compatibilidade: prepara imagens Docker
    _require_docker
    local img_target="${TARGET:-back-node}"
    [[ "$img_target" == "all" ]] && img_target_list=(data-node back-node full-node) || img_target_list=("$img_target")
    for t in "${img_target_list[@]}"; do
      dir="${ROOT_DIR}/${t}"
      [[ -f "${dir}/.env" ]] || { warn "Nó '${t}' não configurado, pulando."; continue; }
      info "Preparando imagens de ${t}..."
      (cd "$dir" && docker compose pull 2>/dev/null || true)
      (cd "$dir" && docker compose build)
    done
    ;;
  *)
    err "Comando desconhecido: '${COMMAND}'"
    show_help
    exit 2
    ;;
esac
