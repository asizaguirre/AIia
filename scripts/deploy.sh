#!/usr/bin/env bash
# ==============================================================================
# deploy.sh — Gerenciador de Deploy e Publicação do AlEx Grid
#
# USO RÁPIDO:
#   ./scripts/deploy.sh            → abre o menu interativo
#   ./scripts/deploy.sh start      → inicia tudo nesta máquina
#   ./scripts/deploy.sh stop       → para tudo
#   ./scripts/deploy.sh status     → mostra o que está rodando
#   ./scripts/deploy.sh tunnel     → expõe o sistema localmente via ngrok
#
# TOPOLOGIA DISPONÍVEL:
#   • Separado (data + back + front)  → distribui a carga entre os nodes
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

_admin_agent_port() {
  printf '%s\n' "${ADMIN_AGENT_PORT:-8765}"
}

_admin_agent_pid_file() {
  printf '/tmp/alex-grid-admin-agent-%s.pid\n' "$(id -u)"
}

_admin_agent_start() {
  _require_cmd node
  _require_cmd curl
  local port pid_file pid
  port="$(_admin_agent_port)"
  pid_file="$(_admin_agent_pid_file)"

  if [[ -f "$pid_file" ]]; then
    read -r pid < "$pid_file" || true
    if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then
      if curl -fsS --max-time 1 "http://127.0.0.1:${port}/health" | grep -q '"status":"UP"'; then
        ok "Executor administrativo local ativo em http://127.0.0.1:${port}."
        return 0
      fi
      die "O PID salvo do executor está ativo, mas não responde no endpoint de saúde."
    fi
    rm -f "$pid_file"
  fi

  if curl -fsS --max-time 1 "http://127.0.0.1:${port}/health" | grep -q '"status":"UP"'; then
    die "A porta ${port} já responde como executor, mas não pertence ao PID registrado."
  fi

  info "Iniciando executor administrativo local na porta ${port}..."
  nohup node "${ROOT_DIR}/scripts/admin-agent.mjs" \
    >"/tmp/alex-grid-admin-agent-$(id -u).log" 2>&1 </dev/null &
  pid=$!
  printf '%s\n' "$pid" > "$pid_file"
  for _ in {1..10}; do
    if curl -fsS --max-time 1 "http://127.0.0.1:${port}/health" | grep -q '"status":"UP"'; then
      ok "Executor administrativo local ativo em http://127.0.0.1:${port} (PID ${pid})."
      return 0
    fi
    if ! kill -0 "$pid" 2>/dev/null; then
      rm -f "$pid_file"
      die "O executor administrativo encerrou ao iniciar. Veja /tmp/alex-grid-admin-agent-$(id -u).log."
    fi
    sleep 1
  done
  rm -f "$pid_file"
  die "O executor administrativo não respondeu em http://127.0.0.1:${port}. Veja /tmp/alex-grid-admin-agent-$(id -u).log."
}

_admin_agent_stop() {
  local pid_file pid process_args
  pid_file="$(_admin_agent_pid_file)"
  [[ -f "$pid_file" ]] || { warn "Executor administrativo não iniciado por este gerenciador."; return 0; }
  read -r pid < "$pid_file" || true
  if [[ ! "$pid" =~ ^[0-9]+$ ]] || ! kill -0 "$pid" 2>/dev/null; then
    rm -f "$pid_file"
    warn "Removido PID antigo do executor administrativo."
    return 0
  fi
  process_args="$(ps -p "$pid" -o args= 2>/dev/null || true)"
  [[ "$process_args" == *"scripts/admin-agent.mjs"* ]] \
    || die "O PID ${pid} não corresponde ao executor; não será encerrado."
  kill "$pid" || die "Não foi possível parar o executor administrativo (PID ${pid})."
  for _ in {1..5}; do
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  if kill -0 "$pid" 2>/dev/null; then
    die "O executor administrativo (PID ${pid}) não encerrou."
  fi
  rm -f "$pid_file"
  ok "Executor administrativo parado."
}

_admin_agent_status() {
  local port
  port="$(_admin_agent_port)"
  if curl -fsS --max-time 2 "http://127.0.0.1:${port}/health" | grep -q '"status":"UP"'; then
    ok "Executor administrativo local ativo em http://127.0.0.1:${port}."
  else
    warn "Executor administrativo local parado. Inicie com: ./scripts/deploy.sh admin-agent start"
  fi
}

# Aguarda a API do back-node ficar saudável
_wait_api() {
  local dir="$1"  # diretório que contém .env
  local port
  port="$(awk -F= '$1=="API_PORT"{print $2}' "$dir/.env" 2>/dev/null || echo 8081)"
  port="${port:-8081}"
  info "Aguardando API em http://127.0.0.1:${port}/actuator/health ..."
  local i
  for i in $(seq 1 60); do
    if (cd "$dir" && docker compose ps --status running --services backend_api 2>/dev/null) \
        | grep -Fxq "backend_api" \
        && curl -sf --max-time 2 "http://127.0.0.1:${port}/actuator/health" >/dev/null 2>&1; then
      ok "API saudável na porta ${port}."
      return 0
    fi
    sleep 2
  done
  err "O serviço backend_api deste Compose não ficou saudável em 120 s (uma API de outro container não conta como sucesso)."
  info "Estado: cd ${dir} && docker compose ps --all backend_api"
  info "Logs:   cd ${dir} && docker compose logs --tail=50 backend_api"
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

_frontend_port() {
  local port="${DEPLOY_FRONTEND_PORT:-}"
  if [[ -z "$port" ]]; then
    port="$(_env_get "${ROOT_DIR}/frontend-package/.env" FRONTEND_PORT)"
  fi
  printf '%s\n' "${port:-8080}"
}

_frontend_url_host() {
  local host="${FRONTEND_BIND_IP:-}"
  if [[ -z "$host" ]]; then
    host="$(_env_get "${ROOT_DIR}/frontend-package/.env" FRONTEND_BIND_IP)"
  fi
  host="${host:-127.0.0.1}"
  [[ "$host" != "0.0.0.0" && "$host" != "::" ]] || host="127.0.0.1"
  printf '%s\n' "$host"
}

# ─── OPERAÇÕES DE NÓ ───────────────────────────────────────────────────────────

_node_start() {
  local node="$1"
  local dir="${ROOT_DIR}/${node}"
  [[ -f "${dir}/.env" ]] || die "Nó '${node}' não está configurado. Execute a instalação primeiro."
  info "Iniciando ${node}..."
  if ! (cd "$dir" && bash start.sh); then
    err "Falha ao iniciar ${node}; a API saudável de outro nó não será considerada sucesso."
    (cd "$dir" && docker compose ps --all backend_api) || true
    return 1
  fi
  case "$node" in
    back-node) _wait_api "$dir" || return 1 ;;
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
    back-node) _wait_api "$dir" ;;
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
  local package_dir="${ROOT_DIR}/frontend-package"
  local port="$(_frontend_port)"
  local url_host="$(_frontend_url_host)"
  local pid_file="${dir}/.deploy-vite.pid"
  if [[ -f "${package_dir}/docker-compose.yml" && -s "${package_dir}/dist/index.html" ]]; then
    _require_docker
    _require_cmd curl
    info "Iniciando frontend portátil com Docker Compose..."
    (cd "$package_dir" && docker compose up -d --wait --wait-timeout 90)
    curl -fsS --max-time 5 "http://${url_host}:${port}/health" >/dev/null \
      || die "Frontend Compose iniciou, mas o health-check HTTP falhou."
    ok "Frontend Nginx saudável em http://${url_host}:${port}"
    return 0
  fi
  [[ -d "${dir}/node_modules" ]] || die "Frontend não instalado. Execute: cd frontend && npm install"
  if [[ -f "$pid_file" ]]; then
    local pid; read -r pid < "$pid_file" || true
    if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then
      if curl --fail --silent --max-time 1 "http://${url_host}:${port}/" >/dev/null; then
        warn "Frontend já está rodando (PID $pid) em http://localhost:${port}"
        return 0
      fi
      local process_args
      process_args="$(ps -p "$pid" -o args= 2>/dev/null || true)"
      if [[ "$process_args" == *"node ./node_modules/vite/bin/vite.js"* ]]; then
        warn "Parando o Vite antigo para reiniciá-lo na porta ${port}..."
        kill "$pid" 2>/dev/null || die "Não foi possível parar o Vite antigo (PID ${pid})."
        for _ in $(seq 1 5); do
          kill -0 "$pid" 2>/dev/null || break
          sleep 1
        done
        kill -0 "$pid" 2>/dev/null && die "O Vite antigo (PID ${pid}) não encerrou."
      fi
    fi
    rm -f "$pid_file"
  fi
  _require_cmd curl
  info "Iniciando frontend na porta ${port}..."
  (cd "$dir" && node ./node_modules/vite/bin/vite.js --host "$url_host" --port "$port") >"${dir}/.deploy-vite.log" 2>&1 &
  local pid=$!
  echo "$pid" > "$pid_file"
  local attempt=0
  while (( attempt < 15 )); do
    if curl --fail --silent --max-time 1 "http://${url_host}:${port}/" >/dev/null; then
      ok "Frontend rodando em http://localhost:${port} (PID ${pid})"
      return
    fi
    if ! kill -0 "$pid" 2>/dev/null; then
      rm -f "$pid_file"
      die "Frontend falhou ao iniciar. Veja: ${dir}/.deploy-vite.log"
    fi
    sleep 1
    attempt=$((attempt + 1))
  done
  rm -f "$pid_file"
  die "Frontend não respondeu em http://localhost:${port}. Veja: ${dir}/.deploy-vite.log"
}

_frontend_stop() {
  local package_dir="${ROOT_DIR}/frontend-package"
  if [[ -f "${package_dir}/docker-compose.yml" ]] \
      && (cd "$package_dir" && docker compose ps --status running --services 2>/dev/null | grep -Fxq frontend); then
    (cd "$package_dir" && docker compose stop frontend)
    ok "Frontend Nginx parado."
    return 0
  fi
  local pid_file="${ROOT_DIR}/frontend/.deploy-vite.pid"
  [[ -f "$pid_file" ]] || { warn "Frontend não foi iniciado por este gerenciador."; return; }
  local pid; read -r pid < "$pid_file" || true
  [[ "$pid" =~ ^[0-9]+$ ]] && kill "$pid" 2>/dev/null || true
  rm -f "$pid_file"
  ok "Frontend parado."
}

_frontend_status() {
  local package_dir="${ROOT_DIR}/frontend-package"
  local port="$(_frontend_port)"
  local url_host="$(_frontend_url_host)"
  if [[ -f "${package_dir}/docker-compose.yml" ]] \
      && (cd "$package_dir" && docker compose ps --status running --services 2>/dev/null | grep -Fxq frontend); then
    if curl -fsS --max-time 5 "http://${url_host}:${port}/health" >/dev/null; then
      ok "Frontend Nginx saudável — http://${url_host}:${port}"
    else
      warn "Container do frontend está ativo, mas o health-check HTTP falhou."
    fi
    return 0
  fi

  local pid_file="${ROOT_DIR}/frontend/.deploy-vite.pid"
  if [[ -f "$pid_file" ]]; then
    local pid; read -r pid < "$pid_file" || true
    if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then
      ok "Vite em execução (PID $pid) — http://${url_host}:${port}"
      return 0
    fi
    warn "PID salvo ($pid) não está mais ativo."
  else
    warn "Frontend parado."
  fi
}

# ─── MODOS DE DEPLOY ───────────────────────────────────────────────────────────

cmd_start_all() {
  header "Iniciando Tudo"
  _require_docker
  _node_start data-node
  _node_start back-node
  _frontend_start
  _admin_agent_start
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
  _frontend_status
  _admin_agent_status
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
    echo "  2) Só o Data-Node  (banco de dados + busca)"
    echo "  3) Só o Back-Node  (API + IA, requer Data-Node já rodando)"
    echo "  4) Só o Frontend   (painel web)"
    echo "  0) Voltar"
    echo ""
    read -r -p "  Escolha: " target_num
    case "$target_num" in
      1) target=all ;;
      2) target=data-node ;;
      3) target=back-node ;;
      4) target=frontend ;;
      0) return 0 ;;
      *) die "Opção inválida." ;;
    esac
  fi
  case "$target" in
    all)
      _node_install data-node
      _node_install back-node
      bash "${ROOT_DIR}/frontend-package/install.sh"
      ok "Instalação completa concluída. Execute: ./scripts/deploy.sh start"
      ;;
    data-node|back-node)
      _node_install "$target"
      ;;
    frontend)
      bash "${ROOT_DIR}/frontend-package/install.sh"
      ;;
    *)
      die "Alvo desconhecido: ${target}. Use: all, data-node, back-node, frontend"
      ;;
  esac
}

cmd_rebuild() {
  local target="${1:-back-node}"
  header "Reconstruindo ${target}"
  _require_docker
  case "$target" in
    back-node)
      local dir="${ROOT_DIR}/${target}"
      if [[ -x "${dir}/bin/check-host-ports" ]]; then
        local api_port
        api_port="$(_env_get "${dir}/.env" API_PORT)"
        api_port="${api_port:-8081}"
        bash "${dir}/bin/check-host-ports" "${api_port}:API" || return 1
      fi
      info "Reconstruindo imagem backend_api..."
      (cd "$dir" && docker compose build backend_api)
      if ! (cd "$dir" && docker compose up -d --no-deps --force-recreate backend_api); then
        err "Não foi possível iniciar o backend_api. Verifique se a porta configurada está ocupada por outro nó/container."
        (cd "$dir" && docker compose ps --all backend_api) || true
        return 1
      fi
      _wait_api "$dir"
      ;;
    frontend)
      local frontend_dir="${ROOT_DIR}/frontend"
      local package_dir="${ROOT_DIR}/frontend-package"
      _require_cmd npm
      info "Instalando dependências e gerando build de produção..."
      (cd "$frontend_dir" && npm ci && VITE_BACK_NODE_URL=' ' VITE_DEMO_MODE=false npm run build)
      rm -rf "${package_dir}/dist"
      cp -a "${frontend_dir}/dist" "${package_dir}/dist"
      info "Reconstruindo e atualizando o container frontend..."
      (cd "$package_dir" && docker compose up -d --build --force-recreate --wait --wait-timeout 90 frontend)
      curl -fsS --max-time 10 "http://$(_frontend_url_host):$(_frontend_port)/health" >/dev/null \
        || die "Frontend foi reconstruído, mas o health-check HTTP falhou."
      ok "Frontend reconstruído e atualizado com sucesso."
      ;;
    *)
      die "Use: rebuild back-node | frontend"
      ;;
  esac
}

_ngrok_frontend_url() {
  local port="$1"
  local inspector_port tunnels public_url
  for inspector_port in {4049..4040}; do
    tunnels="$(curl -fsS --max-time 1 "http://127.0.0.1:${inspector_port}/api/tunnels" 2>/dev/null)" || continue
    public_url="$(python3 -c '
import json
import sys
from urllib.parse import urlsplit

port = int(sys.argv[1])
for tunnel in json.load(sys.stdin).get("tunnels", []):
    public_url = tunnel.get("public_url", "")
    address = tunnel.get("config", {}).get("addr", "")
    if not public_url.startswith("https://"):
        continue
    try:
        parsed = urlsplit(address if "://" in address else f"http://{address}")
        local_port = parsed.port or (443 if parsed.scheme == "https" else 80)
    except ValueError:
        continue
    if local_port == port:
        print(public_url)
        break
' "$port" <<< "$tunnels" 2>/dev/null)" || continue
    if [[ -n "$public_url" ]]; then
      printf '%s\n' "$public_url"
      return 0
    fi
  done
  return 0
}

_sync_tunnel_backend() {
  local public_url="$1"
  local origin host back_dir env_file current_origins entry updated_origins
  back_dir="${ROOT_DIR}/back-node"
  env_file="${back_dir}/.env"

  [[ -f "$env_file" ]] || die "Arquivo ausente: ${env_file}. Configure o Back-Node antes de publicar."
  [[ "$public_url" == https://* ]] || die "A URL ngrok precisa usar HTTPS."
  origin="${public_url%/}"
  host="${origin#https://}"
  [[ -n "$host" && "$host" != */* && "$host" != *@* ]] \
    || die "A URL pública do ngrok é inválida: ${public_url}"

  current_origins="$(_env_get "$env_file" CORS_ALLOWED_ORIGINS)"
  updated_origins=""
  local -a origin_entries=()
  IFS=',' read -r -a origin_entries <<< "$current_origins"
  for entry in "${origin_entries[@]}"; do
    entry="${entry#"${entry%%[![:space:]]*}"}"
    entry="${entry%"${entry##*[![:space:]]}"}"
    case "$entry" in
      https://*.ngrok-free.app|https://*.ngrok-free.dev|https://*.ngrok.app|https://*.ngrok.io)
        continue
        ;;
    esac
    [[ -z "$entry" || "$entry" == "$origin" ]] && continue
    if [[ -n "$updated_origins" ]]; then
      updated_origins+=","
    fi
    updated_origins+="$entry"
  done
  if [[ -n "$updated_origins" ]]; then
    updated_origins+=","
  fi
  updated_origins+="$origin"

  _require_docker
  _env_set "$env_file" PUBLIC_API_ENDPOINT "$origin"
  _env_set "$env_file" PUBLIC_WEBSOCKET_ENDPOINT "wss://${host}/ws/tenant"
  _env_set "$env_file" CORS_ALLOWED_ORIGINS "$updated_origins"
  (cd "$back_dir" && docker compose config -q) \
    || die "Configuração do Back-Node inválida após sincronizar os endpoints do túnel."

  info "Sincronizando endpoint HTTPS, WebSocket seguro e origem CORS ngrok..."
  if ! (cd "$back_dir" && docker compose up -d --no-deps --force-recreate backend_api); then
    die "Não foi possível aplicar os endpoints do túnel no backend_api."
  fi
  _wait_api "$back_dir" || die "A API não ficou saudável após atualizar os endpoints do túnel."
  curl -fsS --max-time 10 "${origin}/api/auth/config" >/dev/null \
    || die "A API não respondeu pela URL pública. Verifique o proxy /api do frontend."

  ok "Frontend, API e WebSocket sincronizados com o túnel atual."
  printf "  ${BOLD}Origem para o Google OAuth (Authorized JavaScript origins):${RESET} %s\n" "$origin"
  printf "  ${DIM}No cliente OAuth Web, adicione a origem acima sem caminho em Google Cloud Console → Google Auth Platform → Clients.${RESET}\n"
  printf "  ${DIM}Este app usa o callback JavaScript do Google Identity Services; não adicione URI de redirecionamento para este login.${RESET}\n"
  printf "  ${DIM}O domínio de desenvolvimento gratuito atribuído à conta é estável; domínios customizados em NGROK_DOMAIN podem exigir plano pago.${RESET}\n"
}

_show_urls() {
  local back_env="${ROOT_DIR}/back-node/.env"
  local env_file=""
  [[ -f "$back_env" ]] && env_file="$back_env"

  local public_url frontend_host frontend_port gateway_host
  local gateway_port="3001"
  frontend_host="$(_frontend_url_host)"
  frontend_port="$(_frontend_port)"
  public_url="$(_ngrok_frontend_url "$frontend_port")"
  if [[ -n "$env_file" ]]; then
    gateway_port="$(_env_get "$env_file" GATEWAY_PORT)"
    gateway_host="$(_env_get "$env_file" GATEWAY_BIND_IP)"
  fi
  gateway_port="${gateway_port:-3001}"
  gateway_host="${gateway_host:-127.0.0.1}"
  [[ "$gateway_host" != "0.0.0.0" && "$gateway_host" != "::" ]] || gateway_host="127.0.0.1"

  printf "${DIM}  ─────────────────────────────────────────${RESET}\n"
  printf "  ${BOLD}Frontend:${RESET}  http://${frontend_host}:${frontend_port}\n"
  printf "  ${BOLD}API:${RESET}       http://${gateway_host}:${gateway_port}\n"
  if [[ -n "$public_url" && "$public_url" != "http://localhost"* ]]; then
    printf "  ${BOLD}URL Pública:${RESET} %s\n" "$public_url"
  fi
  printf "${DIM}  ─────────────────────────────────────────${RESET}\n"
  echo ""
}

# ─── PUBLICAÇÃO VIA NGROK ─────────────────────────────────────────────────────

cmd_tunnel() {
  header "Publicação via ngrok (Acesso Público Seguro)"

  _require_cmd ngrok
  _require_cmd curl
  local fe_port="$(_frontend_port)"
  local frontend_url="http://127.0.0.1:${fe_port}/"
  if ! curl --fail --silent --max-time 3 "$frontend_url" >/dev/null; then
    info "Frontend não está rodando; iniciando-o em background antes de abrir o ngrok..."
    _frontend_start
    sleep 2
  fi

  local gateway_port="3001"
  [[ -f "${ROOT_DIR}/back-node/.env" ]] && gateway_port="$(_env_get "${ROOT_DIR}/back-node/.env" GATEWAY_PORT)"
  gateway_port="${gateway_port:-3001}"

  echo "  Apenas o Frontend será publicado na URL HTTPS segura do ngrok."
  echo "  O Nginx do frontend encaminha /api e /ws ao Gateway Back-Node local (:3001)."
  echo "  Banco de dados, Elasticsearch, Ollama e n8n permanecem isolados na rede local."
  echo ""

  local ngrok_domain="${NGROK_DOMAIN:-}"
  if [[ -z "$ngrok_domain" && -f "${ROOT_DIR}/frontend/.env" ]]; then
    ngrok_domain="$(_env_get "${ROOT_DIR}/frontend/.env" NGROK_DOMAIN)"
  fi

  local ngrok_args=(http --url "https://" --host-header=rewrite "${fe_port}")
  if [[ -n "$ngrok_domain" ]]; then
    info "Usando domínio ngrok configurado: ${ngrok_domain}"
    ngrok_args=(http --url "https://${ngrok_domain}" --host-header=rewrite "${fe_port}")
  fi

  local captured_url ngrok_pid=""
  captured_url="$(_ngrok_frontend_url "$fe_port")"
  if [[ -z "$captured_url" ]]; then
    info "Iniciando túnel ngrok em segundo plano..."
    nohup ngrok "${ngrok_args[@]}" > /tmp/ngrok_alex.log 2>&1 &
    ngrok_pid=$!
    for _ in {1..12}; do
      sleep 1
      captured_url="$(_ngrok_frontend_url "$fe_port")"
      [[ -n "$captured_url" ]] && break
    done
  else
    ok "Túnel ngrok já ativo; atualizando a configuração para a URL atual."
  fi

  [[ -n "$captured_url" ]] \
    || die "O ngrok iniciou, mas não atribuiu uma URL HTTPS. Verifique /tmp/ngrok_alex.log."
  curl -fsS --max-time 10 "${captured_url%/}/health" >/dev/null \
    || die "O túnel foi atribuído, mas o frontend não respondeu no health-check HTTPS."
  _sync_tunnel_backend "$captured_url"

  ok "Túnel ngrok estabelecido e validado!"
  echo ""
  printf "${BOLD}${G}  ╔════════════════════════════════════════════════════════════════════╗${RESET}\n"
  printf "${BOLD}${G}  ║               ✦  ALEX GRID — ACESSO PÚBLICO ATIVO  ✦             ║${RESET}\n"
  printf "${BOLD}${G}  ╚════════════════════════════════════════════════════════════════════╝${RESET}\n"
  printf "  ${BOLD}URL Pública HTTPS:${RESET}  ${B}%s${RESET}\n" "$captured_url"
  printf "  ${BOLD}Painel do Cardápio:${RESET} ${B}%s/#/menu/demo-burgers${RESET}\n" "$captured_url"
  if [[ -n "$ngrok_pid" ]]; then
    printf "  ${DIM}Log do ngrok disponível em: /tmp/ngrok_alex.log (PID: %s)${RESET}\n" "$ngrok_pid"
  fi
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

# ─── PREPARAÇÃO DE INFRAESTRUTURA ──────────────────────────────────────────────

cmd_prepare() {
  header "Preparação de Infraestrutura"
  _require_docker

  # Parse args for --force / -y to auto-resolve conflicts
  local force=false
  for arg in "$@"; do
    case "$arg" in
      --force|-y) force=true ;;
    esac
  done

  # Descobre todas as portas necessárias lendo os .env dos nós instalados
  local all_ports=()
  local port_services=()

  _collect_ports() {
    local node="$1"
    local dir="${ROOT_DIR}/${node}"
    [[ -f "${dir}/.env" ]] || return 0

    case "$node" in
      data-node)
        local pg_port es_port
        pg_port="$(_env_get "${dir}/.env" POSTGRES_PORT)"
        es_port="$(_env_get "${dir}/.env" ES_PORT)"
        pg_port="${pg_port:-5432}"
        es_port="${es_port:-9200}"
        all_ports+=("${pg_port}" "${es_port}")
        port_services+=("PostgreSQL:${node}" "Elasticsearch:${node}")
        ;;
      back-node)
        local api_port gateway_port ollama_port n8n_port
        api_port="$(_env_get "${dir}/.env" API_PORT)"
        gateway_port="$(_env_get "${dir}/.env" GATEWAY_PORT)"
        ollama_port="$(_env_get "${dir}/.env" OLLAMA_PORT)"
        n8n_port="$(_env_get "${dir}/.env" N8N_PORT)"
        api_port="${api_port:-8081}"
        gateway_port="${gateway_port:-3001}"
        ollama_port="${ollama_port:-11434}"
        n8n_port="${n8n_port:-5678}"
        all_ports+=("${api_port}" "${gateway_port}" "${ollama_port}" "${n8n_port}")
        port_services+=("API:${node}" "Gateway:${node}" "Ollama:${node}" "n8n:${node}")
        ;;
    esac
  }

  _collect_ports data-node
  _collect_ports back-node

  # Frontend porta
  local fe_port="$(_frontend_port)"
  all_ports+=("${fe_port}")
  port_services+=("Frontend:frontend")

  # Remove duplicatas mantendo a primeira ocorrência
  local unique_ports=()
  local unique_services=()
  local seen_ports=()
  for i in "${!all_ports[@]}"; do
    port="${all_ports[i]}"
    local is_dup=0
    for sp in "${seen_ports[@]}"; do
      [[ "$sp" == "$port" ]] && is_dup=1 && break
    done
    if [[ "$is_dup" -eq 0 ]]; then
      seen_ports+=("$port")
      unique_ports+=("$port")
      unique_services+=("${port_services[i]}")
    fi
  done

  info "Portas necessárias descobertas:"
  for i in "${!unique_ports[@]}"; do
    printf "  ${BOLD}%s${RESET} → %s\n" "${unique_ports[i]}" "${unique_services[i]}"
  done
  echo ""

  # Verifica conflitos: containers Docker + processos do host
  local conflicts=0
  local conflict_details=()

  info "Verificando conflitos de porta..."

  for i in "${!unique_ports[@]}"; do
    port="${unique_ports[i]}"
    service="${unique_services[i]}"

    # Verifica containers Docker
    local docker_conflicts
    mapfile -t docker_conflicts < <(
      docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null \
        | awk -v port="$port" 'index($0, ":" port "->") { print $1 }' \
        | grep -v "^back_node_\|^data_node_" || true
    )

    # Verifica processos do host (requer ss ou netstat)
    local host_pid=""
    if command -v ss >/dev/null 2>&1; then
      host_pid=$(timeout 2 ss -tlnp 2>/dev/null | grep ":${port} " | head -1 | sed -n 's/.*pid=\([0-9]*\).*/\1/p')
    elif command -v netstat >/dev/null 2>&1; then
      host_pid=$(timeout 2 netstat -tlnp 2>/dev/null | grep ":${port} " | head -1 | awk '{print $7}' | cut -d'/' -f1)
    fi

    if [[ "${#docker_conflicts[@]}" -gt 0 ]] || [[ -n "$host_pid" ]]; then
      conflicts=$((conflicts + 1))
      local detail="  ${R}✖${RESET} Porta ${BOLD}${port}${RESET} (${service}) em uso:"
      [[ "${#docker_conflicts[@]}" -gt 0 ]] && detail+=" containers Docker: ${docker_conflicts[*]}"
      [[ -n "$host_pid" ]] && detail+=" processo host PID: ${host_pid}"
      conflict_details+=("$detail")
      printf "%s\n" "$detail"
    else
      printf "  ${G}✔${RESET}  Porta ${BOLD}${port}${RESET} (${service}) livre\n"
    fi
  done

  echo ""

  if [[ "$conflicts" -eq 0 ]]; then
    ok "Todas as portas estão livres. Infraestrutura pronta."
    return 0
  fi

  warn "${conflicts} conflito(s) de porta detectado(s)."
  echo ""

  local confirm="n"
  if [[ "$force" == "true" ]]; then
    info "Modo --force ativo: liberando portas automaticamente..."
    confirm="s"
  else
    read -r -p "  Deseja liberar as portas automaticamente? (parar containers e matar processos) [s/N]: " confirm
  fi
  [[ "$confirm" =~ ^[Ss]$ ]] || { info "Operação cancelada pelo usuário."; return 1; }

  info "Liberando portas..."

  # Para containers Docker conflitantes (exceto os nossos)
  for i in "${!unique_ports[@]}"; do
    port="${unique_ports[i]}"
    mapfile -t docker_conflicts < <(
      docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null \
        | awk -v port="$port" 'index($0, ":" port "->") { print $1 }' \
        | grep -v "^back_node_\|^data_node_" || true
    )

    for container in "${docker_conflicts[@]}"; do
      info "Parando container ${container}..."
      docker stop "$container" >/dev/null 2>&1 || true
    done
  done

  # Mata processos do host nas portas conflitantes
  for i in "${!unique_ports[@]}"; do
    port="${unique_ports[i]}"
    local host_pid=""
    if command -v ss >/dev/null 2>&1; then
      host_pid=$(timeout 2 ss -tlnp 2>/dev/null | grep ":${port} " | head -1 | sed -n 's/.*pid=\([0-9]*\).*/\1/p')
    elif command -v netstat >/dev/null 2>&1; then
      host_pid=$(timeout 2 netstat -tlnp 2>/dev/null | grep ":${port} " | head -1 | awk '{print $7}' | cut -d'/' -f1)
    fi

    if [[ -n "$host_pid" ]] && [[ "$host_pid" =~ ^[0-9]+$ ]]; then
      info "Mortando processo PID ${host_pid} na porta ${port}..."
      kill -9 "$host_pid" 2>/dev/null || true
    fi
  done

  echo ""
  ok "Portas liberadas. Aguardando liberação completa..."
  sleep 2

  # Verifica novamente (apenas conflitos reais, ignorando nossos containers)
  local remaining=0
  for i in "${!unique_ports[@]}"; do
    port="${unique_ports[i]}"

    # Verifica containers Docker (exceto os nossos)
    local docker_conflicts
    mapfile -t docker_conflicts < <(
      docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null \
        | awk -v port="$port" 'index($0, ":" port "->") { print $1 }' \
        | grep -v "^back_node_\|^data_node_" || true
    )

    # Verifica processos do host
    local host_pid=""
    if command -v ss >/dev/null 2>&1; then
      host_pid=$(timeout 2 ss -tlnp 2>/dev/null | grep ":${port} " | head -1 | sed -n 's/.*pid=\([0-9]*\).*/\1/p')
    elif command -v netstat >/dev/null 2>&1; then
      host_pid=$(timeout 2 netstat -tlnp 2>/dev/null | grep ":${port} " | head -1 | awk '{print $7}' | cut -d'/' -f1)
    fi

    if [[ "${#docker_conflicts[@]}" -gt 0 ]] || [[ -n "$host_pid" ]]; then
      remaining=$((remaining + 1))
    fi
  done

  if [[ "$remaining" -eq 0 ]]; then
    ok "Todas as portas estão livres."
    return 0
  else
    warn "${remaining} porta(s) ainda em uso. Verifique manualmente."
    return 1
  fi
}

cmd_prepare_install() {
  local -a prepare_args=("$@")
  header "Preparação Completa + Instalação"
  cmd_prepare "${prepare_args[@]}" || return 1
  echo ""
  info "Iniciando instalação de todos os nós..."
  cmd_install all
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
    echo "  6) 🌐  Publicar Frontend no domínio ngrok gratuito (API local)"
    echo "  7) 🩺  Diagnóstico do sistema           (verifica dependências)"
    echo "  8) 📋  Ver logs da API                  (depurar erros em tempo real)"
    echo "  9) 🛠   Preparar infraestrutura         (libera portas, verifica conflitos)"
    echo "  10) 📦  Preparar + Instalar tudo        (prepara infra e instala todos os nós)"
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
        echo "  1) back-node  2) frontend  0) Voltar"
        read -r -p "  Escolha: " rb
        case "$rb" in
          1) _run cmd_rebuild back-node ;;
          2) _run cmd_rebuild frontend ;;
          0) continue ;;
        esac
        ;;
      6) _run cmd_tunnel ;;
      7) _run cmd_doctor ;;
      8)
        echo "  Qual nó? 1) back-node  0) Voltar"
        read -r -p "  Escolha: " ln
        case "$ln" in
          1) cmd_logs back-node ;;
          0) continue ;;
        esac
        ;;
      9) _run cmd_prepare ;;
      10) _run cmd_prepare_install ;;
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
    [[ "$target" != "full-node" ]] || die "full-node foi arquivado. Use data-node + back-node + frontend."
    case "$action" in
      start)
        case "$target" in
          frontend) _frontend_start ;;
          data-node|back-node) _node_start "$target" ;;
          *) die "Alvo inválido para start: ${target}" ;;
        esac
        ;;
      stop)
        if [[ "$target" == "frontend" ]]; then
          _frontend_stop
        else
          _node_stop "$target"
        fi
        ;;
      status)
        if [[ "$target" == "frontend" ]]; then
          _frontend_status
        else
          _node_status "$target"
        fi
        ;;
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
  doctor                 Verifica dependências e configurações do sistema
  prepare                Libera portas necessárias e verifica conflitos
  prepare-install        Prepara infraestrutura + instala tudo
  admin-agent start|stop|status
                         Gerencia o executor administrativo local

${BOLD}ALVOS:${RESET}
  all           Todos os nós (data-node + back-node + frontend)
  data-node     Banco de dados (PostgreSQL + Elasticsearch)
  back-node     API + Motor de IA (Ollama + n8n)
  frontend      Painel web (Nginx/Docker)

${BOLD}EXEMPLOS:${RESET}
  ./scripts/deploy.sh                    → menu interativo
  ./scripts/deploy.sh start              → inicia tudo
  ./scripts/deploy.sh install back-node  → instala só a API
  ./scripts/deploy.sh rebuild frontend   → gera novo build do frontend
  ./scripts/deploy.sh tunnel             → usa domínio dev gratuito ngrok e sincroniza HTTPS/WSS/CORS
  ./scripts/deploy.sh logs back-node     → acompanha logs da API
  ./scripts/deploy.sh prepare            → libera portas e verifica conflitos
  ./scripts/deploy.sh prepare-install    → prepara infra + instala tudo
  ./scripts/deploy.sh admin-agent start  → inicia o executor local do painel Admin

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
  doctor)  cmd_doctor ;;
  prepare) shift; cmd_prepare "$@" ;;
  prepare-install) shift; cmd_prepare_install "$@" ;;
  admin-agent)
    case "${TARGET:-status}" in
      start)  _admin_agent_start ;;
      stop)   _admin_agent_stop ;;
      status) _admin_agent_status ;;
      *) die "Use: admin-agent start | stop | status" ;;
    esac
    ;;
  # aliases do script antigo
  vm|node_actions) interactive_menu ;;
  deploy)
    case "$TARGET" in
      distributed) cmd_start_all ;;
      full-node)   die "full-node foi arquivado. Use data-node + back-node + frontend." ;;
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
    [[ "$img_target" != "full-node" ]] || die "full-node foi arquivado. Use data-node + back-node."
    [[ "$img_target" == "all" ]] && img_target_list=(data-node back-node) || img_target_list=("$img_target")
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
