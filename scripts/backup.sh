#!/usr/bin/env bash
# ==============================================================================
# backup.sh — Backup Automatizado do AlEx Grid (PostgreSQL + Elasticsearch)
#
# USO:
#   ./scripts/backup.sh                    → backup completo (PostgreSQL + ES)
#   ./scripts/backup.sh --postgres-only    → apenas PostgreSQL
#   ./scripts/backup.sh --es-only          → apenas Elasticsearch
#   ./scripts/backup.sh --list             → lista backups disponíveis
#   ./scripts/backup.sh --cleanup          → remove backups antigos (> 30 dias)
#
# VARIÁVEIS DE AMBIENTE (opcional, usa .env se omitido):
#   BACKUP_DIR           Diretório de destino (padrão: ./backups)
#   POSTGRES_HOST        Host do PostgreSQL (padrão: do .env)
#   POSTGRES_PORT        Porta do PostgreSQL (padrão: do .env)
#   POSTGRES_DB          Database (padrão: do .env)
#   POSTGRES_USER        Usuário (padrão: do .env)
#   POSTGRES_PASSWORD    Senha (padrão: do .env)
#   ES_URL               URL do Elasticsearch (padrão: do .env)
#   ES_USERNAME          Usuário ES (padrão: do .env)
#   ES_PASSWORD          Senha ES (padrão: do .env)
#   RETENTION_DAYS       Dias de retenção (padrão: 30)
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

# Configuração padrão
BACKUP_DIR="${BACKUP_DIR:-${ROOT_DIR}/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_PREFIX="alexgrid_${TIMESTAMP}"

# Cores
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

usage() {
  cat <<EOF
Uso: $0 [OPÇÕES]

Opções:
  --postgres-only      Backup apenas do PostgreSQL
  --es-only            Backup apenas do Elasticsearch
  --keys-only          Backup apenas das chaves criptográficas
  --jwt-secret-only    Backup apenas do JWT_SECRET
  --list               Lista backups disponíveis
  --cleanup            Remove backups antigos (> ${RETENTION_DAYS} dias)
  --help               Mostra esta ajuda

Variáveis de ambiente:
  BACKUP_DIR           Diretório de backup (padrão: ${BACKUP_DIR})
  RETENTION_DAYS       Dias de retenção (padrão: ${RETENTION_DAYS})
  BACKUP_AGE_RECIPIENT Recipient age para criptografia (opcional)
EOF
}

# Carrega variáveis do .env do Data-Node
load_env() {
  local env_file=""
  if [[ -f "${ROOT_DIR}/data-node/.env" ]]; then
    env_file="${ROOT_DIR}/data-node/.env"
  elif [[ -f "${ROOT_DIR}/back-node/.env" ]]; then
    env_file="${ROOT_DIR}/back-node/.env"
  fi

  if [[ -n "${env_file}" && -f "${env_file}" ]]; then
    info "Carregando variáveis de ${env_file}"
    # shellcheck disable=SC1090
    source "${env_file}"
  fi

  # Defaults se não definidos
  POSTGRES_HOST="${POSTGRES_HOST:-127.0.0.1}"
  POSTGRES_PORT="${POSTGRES_PORT:-5432}"
  POSTGRES_DB="${POSTGRES_DB:-app_db}"
  POSTGRES_USER="${POSTGRES_USER:-app_user}"
  POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-}"
  ES_URL="${ES_URL:-http://127.0.0.1:9200}"
  ES_USERNAME="${ES_USERNAME:-elastic}"
  ES_PASSWORD="${ES_PASSWORD:-}"
}

# Verifica dependências
check_deps() {
  local missing=()
  command -v pg_dump >/dev/null 2>&1 || missing+=("pg_dump (postgresql-client)")
  command -v curl >/dev/null 2>&1 || missing+=("curl")
  command -v jq >/dev/null 2>&1 || missing+=("jq")
  command -v gzip >/dev/null 2>&1 || missing+=("gzip")
  command -v tar >/dev/null 2>&1 || missing+=("tar")
  command -v age >/dev/null 2>&1 || missing+=("age (for JWT_SECRET encryption)")

  if [[ ${#missing[@]} -gt 0 ]]; then
    die "Dependências ausentes: ${missing[*]}. Instale com: apt-get install postgresql-client curl jq gzip tar age"
  fi
}

# Cria diretório de backup
setup_backup_dir() {
  mkdir -p "${BACKUP_DIR}"
  ok "Diretório de backup: ${BACKUP_DIR}"
}

# Backup do PostgreSQL
backup_postgres() {
  header "BACKUP POSTGRESQL"

  if [[ -z "${POSTGRES_PASSWORD}" ]]; then
    warn "POSTGRES_PASSWORD não definido. Pulando backup do PostgreSQL."
    return 0
  fi

  local backup_file="${BACKUP_DIR}/${BACKUP_PREFIX}_postgres.dump"
  local manifest_file="${BACKUP_DIR}/${BACKUP_PREFIX}_postgres.manifest.json"

  info "Conectando em ${POSTGRES_HOST}:${POSTGRES_PORT}/${POSTGRES_DB}..."

  # Backup custom format (comprimido, permite restore paralelo)
  PGPASSWORD="${POSTGRES_PASSWORD}" pg_dump \
    -h "${POSTGRES_HOST}" \
    -p "${POSTGRES_PORT}" \
    -U "${POSTGRES_USER}" \
    -d "${POSTGRES_DB}" \
    -Fc \
    -Z 9 \
    --no-owner \
    --no-privileges \
    -f "${backup_file}" 2>&1 | while IFS= read -r line; do
      if [[ "${line}" == *"ERROR"* ]] || [[ "${line}" == *"FATAL"* ]]; then
        err "pg_dump: ${line}"
        return 1
      fi
    done

  if [[ ! -f "${backup_file}" ]]; then
    err "Falha ao criar backup do PostgreSQL"
    return 1
  fi

  local size=$(du -h "${backup_file}" | cut -f1)
  ok "Backup PostgreSQL criado: ${backup_file} (${size})"

  # Cria manifest
  cat > "${manifest_file}" <<EOF
{
  "type": "postgresql",
  "timestamp": "$(date -Iseconds)",
  "database": "${POSTGRES_DB}",
  "host": "${POSTGRES_HOST}",
  "port": ${POSTGRES_PORT},
  "file": "$(basename "${backup_file}")",
  "size_bytes": $(stat -c%s "${backup_file}"),
  "checksum_sha256": "$(sha256sum "${backup_file}" | cut -d' ' -f1)",
  "format": "custom",
  "compression": "gzip-9"
}
EOF

  ok "Manifest criado: ${manifest_file}"
  echo "${backup_file}"
}

# Backup do Elasticsearch
backup_elasticsearch() {
  header "BACKUP ELASTICSEARCH"

  if [[ -z "${ES_PASSWORD}" ]]; then
    warn "ES_PASSWORD não definido. Pulando backup do Elasticsearch."
    return 0
  fi

  local backup_file="${BACKUP_DIR}/${BACKUP_PREFIX}_es_snapshot.json"
  local manifest_file="${BACKUP_DIR}/${BACKUP_PREFIX}_es_snapshot.manifest.json"

  info "Conectando em ${ES_URL}..."

  # Testa conexão
  if ! curl -sf -u "${ES_USERNAME}:${ES_PASSWORD}" "${ES_URL}/_cluster/health" >/dev/null 2>&1; then
    err "Não foi possível conectar ao Elasticsearch em ${ES_URL}"
    return 1
  fi

  # Obtém lista de índices (exceto system indices)
  local indices
  indices=$(curl -sf -u "${ES_USERNAME}:${ES_PASSWORD}" "${ES_URL}/_cat/indices?h=index&format=json" | \
    jq -r '.[] | select(.index | startswith(".") | not) | .index' | tr '\n' ',' | sed 's/,$//')

  if [[ -z "${indices}" ]]; then
    warn "Nenhum índice de usuário encontrado para backup"
    return 0
  fi

  info "Índices a serem backupeados: ${indices}"

  # Cria repositório de snapshot se não existir
  local repo_name="alexgrid_backup_repo"
  local repo_path="${BACKUP_DIR}/es_snapshots"

  mkdir -p "${repo_path}"

  # Registra repositório (idempotente)
  curl -sf -u "${ES_USERNAME}:${ES_PASSWORD}" -X PUT "${ES_URL}/_snapshot/${repo_name}" \
    -H 'Content-Type: application/json' \
    -d "{\"type\":\"fs\",\"settings\":{\"location\":\"${repo_path}\",\"compress\":true}}" >/dev/null 2>&1 || true

  # Cria snapshot
  local snapshot_name="${BACKUP_PREFIX}_es"
  info "Criando snapshot ${snapshot_name}..."

  curl -sf -u "${ES_USERNAME}:${ES_PASSWORD}" -X PUT "${ES_URL}/_snapshot/${repo_name}/${snapshot_name}?wait_for_completion=true" \
    -H 'Content-Type: application/json' \
    -d "{\"indices\":\"${indices}\",\"ignore_unavailable\":true,\"include_global_state\":false}" >/dev/null

  if [[ $? -ne 0 ]]; then
    err "Falha ao criar snapshot do Elasticsearch"
    return 1
  fi

  # Exporta snapshot para arquivo portável (para restore em outro cluster)
  info "Exportando snapshot para arquivo..."
  curl -sf -u "${ES_USERNAME}:${ES_PASSWORD}" "${ES_URL}/_snapshot/${repo_name}/${snapshot_name}/_status?pretty" > "${backup_file}"

  local size=$(du -h "${backup_file}" | cut -f1)
  ok "Snapshot Elasticsearch exportado: ${backup_file} (${size})"

  # Cria manifest
  cat > "${manifest_file}" <<EOF
{
  "type": "elasticsearch",
  "timestamp": "$(date -Iseconds)",
  "es_url": "${ES_URL}",
  "repository": "${repo_name}",
  "snapshot": "${snapshot_name}",
  "indices": [$(echo "${indices}" | sed 's/[^,]*/"&"/g')],
  "file": "$(basename "${backup_file}")",
  "size_bytes": $(stat -c%s "${backup_file}"),
  "checksum_sha256": "$(sha256sum "${backup_file}" | cut -d' ' -f1)"
}
EOF

  ok "Manifest criado: ${manifest_file}"
  echo "${backup_file}"
}

# Backup de chaves criptográficas (Ed25519, tenant_credentials.key, JWT_SECRET)
backup_keys() {
  header "BACKUP CHAVES CRIPTOGRÁFICAS"

  local keys_dir="${ROOT_DIR}"
  local backup_file="${BACKUP_DIR}/${BACKUP_PREFIX}_keys.tar.gz.age"
  local manifest_file="${BACKUP_DIR}/${BACKUP_PREFIX}_keys.manifest.json"

  # Arquivos de chave a incluir
  local key_files=(
    "data-node/keys/data_node_ed25519.key"
    "data-node/keys/data_node_ed25519.pub"
    "back-node/keys/back_node_ed25519.key"
    "back-node/keys/back_node_ed25519.pub"
    "back-node/keys/tenant_credentials.key"
  )

  # Verifica quais existem
  local existing_keys=()
  for key in "${key_files[@]}"; do
    if [[ -f "${keys_dir}/${key}" ]]; then
      existing_keys+=("${key}")
    fi
  done

  if [[ ${#existing_keys[@]} -eq 0 ]]; then
    warn "Nenhum arquivo de chave encontrado para backup"
    return 0
  fi

  info "Chaves encontradas: ${#existing_keys[@]}"

  # Cria tar.gz e criptografa com age (usa chave derivada de passphrase ou chave pública)
  local age_recipient="${BACKUP_AGE_RECIPIENT:-}"
  if [[ -z "${age_recipient}" ]]; then
    # Gera passphrase temporária se não houver recipient
    local passphrase=$(openssl rand -base64 32)
    info "Nenhum recipient age configurado. Usando passphrase temporária."
    echo "${passphrase}" > "${BACKUP_DIR}/${BACKUP_PREFIX}_keys.passphrase"
    chmod 600 "${BACKUP_DIR}/${BACKUP_PREFIX}_keys.passphrase"
    tar -czf - -C "${keys_dir}" "${existing_keys[@]}" | age -p -e -o "${backup_file}" - <<<"${passphrase}"
  else
    tar -czf - -C "${keys_dir}" "${existing_keys[@]}" | age -r "${age_recipient}" -e -o "${backup_file}"
  fi

  if [[ ! -f "${backup_file}" ]]; then
    err "Falha ao criar backup das chaves"
    return 1
  fi

  local size=$(du -h "${backup_file}" | cut -f1)
  ok "Backup de chaves criado: ${backup_file} (${size})"

  # Cria manifest
  cat > "${manifest_file}" <<EOF
{
  "type": "keys",
  "timestamp": "$(date -Iseconds)",
  "files": [$(printf '"%s",' "${existing_keys[@]}" | sed 's/,$//')],
  "file": "$(basename "${backup_file}")",
  "size_bytes": $(stat -c%s "${backup_file}"),
  "checksum_sha256": "$(sha256sum "${backup_file}" | cut -d' ' -f1)",
  "encrypted": true,
  "encryption": "age"
}
EOF

  ok "Manifest criado: ${manifest_file}"
  echo "${backup_file}"
}

# Backup do JWT_SECRET (do .env)
backup_jwt_secret() {
  header "BACKUP JWT_SECRET"

  local env_file=""
  if [[ -f "${ROOT_DIR}/back-node/.env" ]]; then
    env_file="${ROOT_DIR}/back-node/.env"
  elif [[ -f "${ROOT_DIR}/data-node/.env" ]]; then
    env_file="${ROOT_DIR}/data-node/.env"
  fi

  if [[ -z "${env_file}" ]] || ! grep -q '^JWT_SECRET=' "${env_file}"; then
    warn "JWT_SECRET não encontrado no .env"
    return 0
  fi

  local backup_file="${BACKUP_DIR}/${BACKUP_PREFIX}_jwt_secret.age"
  local manifest_file="${BACKUP_DIR}/${BACKUP_PREFIX}_jwt_secret.manifest.json"

  local jwt_secret=$(grep '^JWT_SECRET=' "${env_file}" | cut -d= -f2-)

  # Criptografa com age
  local age_recipient="${BACKUP_AGE_RECIPIENT:-}"
  if [[ -z "${age_recipient}" ]]; then
    local passphrase=$(openssl rand -base64 32)
    info "Nenhum recipient age configurado. Usando passphrase temporária."
    echo "${passphrase}" > "${BACKUP_DIR}/${BACKUP_PREFIX}_jwt_secret.passphrase"
    chmod 600 "${BACKUP_DIR}/${BACKUP_PREFIX}_jwt_secret.passphrase"
    echo -n "${jwt_secret}" | age -p -e -o "${backup_file}" - <<<"${passphrase}"
  else
    echo -n "${jwt_secret}" | age -r "${age_recipient}" -e -o "${backup_file}"
  fi

  if [[ ! -f "${backup_file}" ]]; then
    err "Falha ao criar backup do JWT_SECRET"
    return 1
  fi

  local size=$(du -h "${backup_file}" | cut -f1)
  ok "Backup JWT_SECRET criado: ${backup_file} (${size})"

  # Cria manifest
  cat > "${manifest_file}" <<EOF
{
  "type": "jwt_secret",
  "timestamp": "$(date -Iseconds)",
  "file": "$(basename "${backup_file}")",
  "size_bytes": $(stat -c%s "${backup_file}"),
  "checksum_sha256": "$(sha256sum "${backup_file}" | cut -d' ' -f1)",
  "encrypted": true,
  "encryption": "age"
}
EOF

  ok "Manifest criado: ${manifest_file}"
  echo "${backup_file}"
}

# Lista backups disponíveis
list_backups() {
  header "BACKUPS DISPONÍVEIS"

  if [[ ! -d "${BACKUP_DIR}" ]]; then
    warn "Diretório de backup não existe: ${BACKUP_DIR}"
    return 0
  fi

  local count=0
  for manifest in "${BACKUP_DIR}"/*.manifest.json; do
    [[ -f "${manifest}" ]] || continue
    count=$((count + 1))

    local type=$(jq -r '.type' "${manifest}")
    local timestamp=$(jq -r '.timestamp' "${manifest}")
    local file=$(jq -r '.file' "${manifest}")
    local size=$(jq -r '.size_bytes' "${manifest}")
    local size_human=$(numfmt --to=iec "${size}")

    printf "  ${BOLD}%s${RESET}  %s  %s  %s\n" "${type}" "${timestamp}" "${size_human}" "${file}"
  done

  if [[ ${count} -eq 0 ]]; then
    info "Nenhum backup encontrado em ${BACKUP_DIR}"
  else
    echo ""
    info "Total: ${count} backup(s)"
  fi
}

# Remove backups antigos
cleanup_old_backups() {
  header "LIMPEZA DE BACKUPS ANTIGOS"

  if [[ ! -d "${BACKUP_DIR}" ]]; then
    info "Diretório de backup não existe, nada para limpar."
    return 0
  fi

  local removed=0
  local cutoff=$(date -d "${RETENTION_DAYS} days ago" +%s 2>/dev/null || date -v-"${RETENTION_DAYS}"d +%s 2>/dev/null)

  for manifest in "${BACKUP_DIR}"/*.manifest.json; do
    [[ -f "${manifest}" ]] || continue

    local timestamp=$(jq -r '.timestamp' "${manifest}")
    local file_ts=$(date -d "${timestamp}" +%s 2>/dev/null || date -j -f "%Y-%m-%dT%H:%M:%S%z" "${timestamp}" +%s 2>/dev/null)

    if [[ ${file_ts} -lt ${cutoff} ]]; then
      local file=$(jq -r '.file' "${manifest}")
      local backup_file="${BACKUP_DIR}/${file}"

      if [[ -f "${backup_file}" ]]; then
        info "Removendo backup antigo: ${file} (${timestamp})"
        rm -f "${backup_file}"
        removed=$((removed + 1))
      fi
      rm -f "${manifest}"
    fi
  done

  # Limpa snapshots ES antigos do repositório
  local repo_path="${BACKUP_DIR}/es_snapshots"
  if [[ -d "${repo_path}" ]]; then
    find "${repo_path}" -type f -mtime +"${RETENTION_DAYS}" -delete 2>/dev/null || true
  fi

  ok "Limpeza concluída: ${removed} backup(s) antigo(s) removido(s)"
}

# Verifica integridade do backup
verify_backup() {
  local manifest_file="$1"

  if [[ ! -f "${manifest_file}" ]]; then
    err "Manifest não encontrado: ${manifest_file}"
    return 1
  fi

  local file=$(jq -r '.file' "${manifest_file}")
  local expected_checksum=$(jq -r '.checksum_sha256' "${manifest_file}")
  local backup_file="${BACKUP_DIR}/${file}"

  if [[ ! -f "${backup_file}" ]]; then
    err "Arquivo de backup não encontrado: ${backup_file}"
    return 1
  fi

  local actual_checksum=$(sha256sum "${backup_file}" | cut -d' ' -f1)

  if [[ "${actual_checksum}" != "${expected_checksum}" ]]; then
    err "Checksum inválido para ${file}"
    err "  Esperado: ${expected_checksum}"
    err "  Atual:    ${actual_checksum}"
    return 1
  fi

  ok "Verificação de integridade OK: ${file}"
  return 0
}

# Função principal
main() {
  local postgres_only=false
  local es_only=false
  local keys_only=false
  local jwt_secret_only=false
  local do_list=false
  local do_cleanup=false

  while [[ $# -gt 0 ]]; do
    case $1 in
      --postgres-only) postgres_only=true ;;
      --es-only) es_only=true ;;
      --keys-only) keys_only=true ;;
      --jwt-secret-only) jwt_secret_only=true ;;
      --list) do_list=true ;;
      --cleanup) do_cleanup=true ;;
      --help) usage; exit 0 ;;
      *) die "Opção desconhecida: $1. Use --help para ajuda." ;;
    esac
    shift
  done

  load_env
  check_deps
  setup_backup_dir

  if [[ "${do_list}" == true ]]; then
    list_backups
    exit 0
  fi

  if [[ "${do_cleanup}" == true ]]; then
    cleanup_old_backups
    exit 0
  fi

  header "BACKUP ALEX GRID - ${TIMESTAMP}"

  local backup_files=()

  # Keys-only or JWT-secret-only modes
  if [[ "${keys_only}" == true ]]; then
    if key_file=$(backup_keys); then
      backup_files+=("${key_file}")
    else
      err "Backup de chaves falhou"
      exit 1
    fi
  elif [[ "${jwt_secret_only}" == true ]]; then
    if jwt_file=$(backup_jwt_secret); then
      backup_files+=("${jwt_file}")
    else
      err "Backup JWT_SECRET falhou"
      exit 1
    fi
  else
    # Full backup: postgres + es + keys + jwt_secret
    if [[ "${es_only}" != true ]]; then
      if pg_file=$(backup_postgres); then
        backup_files+=("${pg_file}")
      else
        err "Backup PostgreSQL falhou"
        exit 1
      fi
    fi

    if [[ "${postgres_only}" != true ]]; then
      if es_file=$(backup_elasticsearch); then
        backup_files+=("${es_file}")
      else
        err "Backup Elasticsearch falhou"
        exit 1
      fi
    fi

    # Always backup keys and JWT_SECRET in full backup
    if key_file=$(backup_keys); then
      backup_files+=("${key_file}")
    else
      warn "Backup de chaves falhou (não crítico)"
    fi

    if jwt_file=$(backup_jwt_secret); then
      backup_files+=("${jwt_file}")
    else
      warn "Backup JWT_SECRET falhou (não crítico)"
    fi
  fi

  # Verifica integridade
  header "VERIFICAÇÃO DE INTEGRIDADE"
  for backup_file in "${backup_files[@]}"; do
    local manifest="${backup_file%.dump}.manifest.json"
    [[ -f "${manifest}" ]] || manifest="${backup_file%.json}.manifest.json"
    [[ -f "${manifest}" ]] || manifest="${backup_file%.age}.manifest.json"
    verify_backup "${manifest}" || exit 1
  done

  header "BACKUP CONCLUÍDO COM SUCESSO"
  info "Arquivos criados em: ${BACKUP_DIR}"
  for f in "${backup_files[@]}"; do
    info "  - $(basename "${f}")"
  done
}

main "$@"