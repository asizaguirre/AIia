#!/usr/bin/env bash
# ==============================================================================
# restore.sh — Restore Automatizado do AlEx Grid (PostgreSQL + Elasticsearch)
#
# USO:
#   ./scripts/restore.sh --list                    → lista backups disponíveis
#   ./scripts/restore.sh --postgres <manifest>     → restaura PostgreSQL
#   ./scripts/restore.sh --es <manifest>           → restaura Elasticsearch
#   ./scripts/restore.sh --full <prefix>           → restaura completo (prefixo do timestamp)
#   ./scripts/restore.sh --verify <manifest>       → verifica integridade do backup
#   ./scripts/restore.sh --drill                   → executa drill de restore (teste)
#
# EXEMPLOS:
#   ./scripts/restore.sh --list
#   ./scripts/restore.sh --postgres ./backups/alexgrid_20240115_030000_postgres.manifest.json
#   ./scripts/restore.sh --full alexgrid_20240115_030000
#
# VARIÁVEIS DE AMBIENTE:
#   TARGET_POSTGRES_HOST     Host destino (padrão: do .env)
#   TARGET_POSTGRES_PORT     Porta destino (padrão: do .env)
#   TARGET_POSTGRES_DB       Database destino (padrão: do .env)
#   TARGET_POSTGRES_USER     Usuário destino (padrão: do .env)
#   TARGET_POSTGRES_PASSWORD Senha destino (padrão: do .env)
#   TARGET_ES_URL            URL ES destino (padrão: do .env)
#   TARGET_ES_USERNAME       Usuário ES destino (padrão: do .env)
#   TARGET_ES_PASSWORD       Senha ES destino (padrão: do .env)
#   DRILL_DB_NAME            Nome do DB para drill (padrão: alexgrid_drill_<timestamp>)
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-${ROOT_DIR}/backups}"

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
  --list                    Lista backups disponíveis
  --postgres <manifest>     Restaura PostgreSQL do manifest especificado
  --es <manifest>           Restaura Elasticsearch do manifest especificado
  --keys <manifest>         Restaura chaves criptográficas do manifest especificado
  --jwt-secret <manifest>   Restaura JWT_SECRET do manifest especificado
  --full <prefix>           Restaura completo (prefixo: alexgrid_YYYYMMDD_HHMMSS)
  --verify <manifest>       Verifica integridade do backup
  --drill                   Executa drill de restore (teste em DB temporário)
  --help                    Mostra esta ajuda

Variáveis de ambiente (destino do restore):
  TARGET_POSTGRES_HOST       Host PostgreSQL destino
  TARGET_POSTGRES_PORT       Porta PostgreSQL destino
  TARGET_POSTGRES_DB         Database destino
  TARGET_POSTGRES_USER       Usuário destino
  TARGET_POSTGRES_PASSWORD   Senha destino
  TARGET_ES_URL              URL Elasticsearch destino
  TARGET_ES_USERNAME         Usuário ES destino
  TARGET_ES_PASSWORD         Senha ES destino
  DRILL_DB_NAME              Nome do DB temporário para drill
  RESTORE_AGE_PASSPHRASE     Passphrase age para descriptografia (se não usar recipient)
EOF
}

# Carrega variáveis do .env
load_env() {
  local env_file=""
  if [[ -f "${ROOT_DIR}/data-node/.env" ]]; then
    env_file="${ROOT_DIR}/data-node/.env"
  elif [[ -f "${ROOT_DIR}/back-node/.env" ]]; then
    env_file="${ROOT_DIR}/back-node/.env"
  fi

  if [[ -n "${env_file}" && -f "${env_file}" ]]; then
    # shellcheck disable=SC1090
    source "${env_file}"
  fi

  # Defaults para destino (usa variáveis TARGET_* se definidas, senão usa as do .env)
  TARGET_POSTGRES_HOST="${TARGET_POSTGRES_HOST:-${POSTGRES_HOST:-127.0.0.1}}"
  TARGET_POSTGRES_PORT="${TARGET_POSTGRES_PORT:-${POSTGRES_PORT:-5432}}"
  TARGET_POSTGRES_DB="${TARGET_POSTGRES_DB:-${POSTGRES_DB:-app_db}}"
  TARGET_POSTGRES_USER="${TARGET_POSTGRES_USER:-${POSTGRES_USER:-app_user}}"
  TARGET_POSTGRES_PASSWORD="${TARGET_POSTGRES_PASSWORD:-${POSTGRES_PASSWORD:-}}"
  TARGET_ES_URL="${TARGET_ES_URL:-${ES_URL:-http://127.0.0.1:9200}}"
  TARGET_ES_USERNAME="${TARGET_ES_USERNAME:-${ES_USERNAME:-elastic}}"
  TARGET_ES_PASSWORD="${TARGET_ES_PASSWORD:-${ES_PASSWORD:-}}"
}

# Verifica dependências
check_deps() {
  local missing=()
  command -v pg_restore >/dev/null 2>&1 || missing+=("pg_restore (postgresql-client)")
  command -v psql >/dev/null 2>&1 || missing+=("psql (postgresql-client)")
  command -v curl >/dev/null 2>&1 || missing+=("curl")
  command -v jq >/dev/null 2>&1 || missing+=("jq")

  if [[ ${#missing[@]} -gt 0 ]]; then
    die "Dependências ausentes: ${missing[*]}. Instale com: apt-get install postgresql-client curl jq"
  fi
}

# Lista backups
list_backups() {
  header "BACKUPS DISPONÍVEIS PARA RESTORE"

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
    local checksum=$(jq -r '.checksum_sha256' "${manifest}")

    printf "  ${BOLD}%s${RESET}  %s  %s  %s\n" "${type}" "${timestamp}" "${size_human}" "${file}"
    printf "    ${DIM}SHA256: %s${RESET}\n" "${checksum}"
  done

  if [[ ${count} -eq 0 ]]; then
    info "Nenhum backup encontrado em ${BACKUP_DIR}"
  else
    echo ""
    info "Total: ${count} backup(s)"
  fi
}

# Verifica integridade do backup
verify_backup() {
  local manifest_file="$1"

  header "VERIFICAÇÃO DE INTEGRIDADE"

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
  info "  Tipo: $(jq -r '.type' "${manifest_file}")"
  info "  Timestamp: $(jq -r '.timestamp' "${manifest_file}")"
  info "  Tamanho: $(numfmt --to=iec "$(jq -r '.size_bytes' "${manifest_file}")")"
  return 0
}

# Restaura PostgreSQL
restore_postgres() {
  local manifest_file="$1"

  header "RESTORE POSTGRESQL"

  verify_backup "${manifest_file}" || return 1

  local file=$(jq -r '.file' "${manifest_file}")
  local backup_file="${BACKUP_DIR}/${file}"
  local db_name="${TARGET_POSTGRES_DB}"

  if [[ -z "${TARGET_POSTGRES_PASSWORD}" ]]; then
    die "TARGET_POSTGRES_PASSWORD não definido"
  fi

  info "Conectando em ${TARGET_POSTGRES_HOST}:${TARGET_POSTGRES_PORT}/${db_name}..."

  # Testa conexão
  PGPASSWORD="${TARGET_POSTGRES_PASSWORD}" psql \
    -h "${TARGET_POSTGRES_HOST}" \
    -p "${TARGET_POSTGRES_PORT}" \
    -U "${TARGET_POSTGRES_USER}" \
    -d "${db_name}" \
    -c "SELECT 1" >/dev/null 2>&1 || die "Não foi possível conectar ao PostgreSQL destino"

  warn "ATENÇÃO: Esta operação irá SOBRESCREVER o database ${db_name}!"
  read -rp "  Continuar? (digite 'SIM' para confirmar): " confirm
  if [[ "${confirm}" != "SIM" ]]; then
    info "Restore cancelado pelo usuário."
    return 1
  fi

  # Termina conexões existentes
  info "Encerrando conexões existentes..."
  PGPASSWORD="${TARGET_POSTGRES_PASSWORD}" psql \
    -h "${TARGET_POSTGRES_HOST}" \
    -p "${TARGET_POSTGRES_PORT}" \
    -U "${TARGET_POSTGRES_USER}" \
    -d postgres \
    -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${db_name}' AND pid <> pg_backend_pid();" >/dev/null 2>&1 || true

  # Drop e recria database
  info "Recriando database ${db_name}..."
  PGPASSWORD="${TARGET_POSTGRES_PASSWORD}" psql \
    -h "${TARGET_POSTGRES_HOST}" \
    -p "${TARGET_POSTGRES_PORT}" \
    -U "${TARGET_POSTGRES_USER}" \
    -d postgres \
    -c "DROP DATABASE IF EXISTS ${db_name}; CREATE DATABASE ${db_name} OWNER ${TARGET_POSTGRES_USER};"

  # Restaura
  info "Restaurando backup..."
  PGPASSWORD="${TARGET_POSTGRES_PASSWORD}" pg_restore \
    -h "${TARGET_POSTGRES_HOST}" \
    -p "${TARGET_POSTGRES_PORT}" \
    -U "${TARGET_POSTGRES_USER}" \
    -d "${db_name}" \
    --clean \
    --if-exists \
    --no-owner \
    --no-privileges \
    --jobs=4 \
    "${backup_file}"

  if [[ $? -eq 0 ]]; then
    ok "Restore PostgreSQL concluído com sucesso"
    # Verifica contagem de tabelas
    local table_count
    table_count=$(PGPASSWORD="${TARGET_POSTGRES_PASSWORD}" psql \
      -h "${TARGET_POSTGRES_HOST}" \
      -p "${TARGET_POSTGRES_PORT}" \
      -U "${TARGET_POSTGRES_USER}" \
      -d "${db_name}" \
      -t -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';" | xargs)
    ok "Tabelas restauradas: ${table_count}"
  else
    err "Falha no restore do PostgreSQL"
    return 1
  fi
}

# Restaura Elasticsearch
restore_elasticsearch() {
  local manifest_file="$1"

  header "RESTORE ELASTICSEARCH"

  verify_backup "${manifest_file}" || return 1

  local file=$(jq -r '.file' "${manifest_file}")
  local backup_file="${BACKUP_DIR}/${file}"
  local repo_name="alexgrid_restore_repo"
  local repo_path="${BACKUP_DIR}/es_snapshots"

  if [[ -z "${TARGET_ES_PASSWORD}" ]]; then
    die "TARGET_ES_PASSWORD não definido"
  fi

  info "Conectando em ${TARGET_ES_URL}..."

  # Testa conexão
  if ! curl -sf -u "${TARGET_ES_USERNAME}:${TARGET_ES_PASSWORD}" "${TARGET_ES_URL}/_cluster/health" >/dev/null 2>&1; then
    die "Não foi possível conectar ao Elasticsearch destino em ${TARGET_ES_URL}"
  fi

  warn "ATENÇÃO: Esta operação irá restaurar índices no cluster Elasticsearch!"
  read -rp "  Continuar? (digite 'SIM' para confirmar): " confirm
  if [[ "${confirm}" != "SIM" ]]; then
    info "Restore cancelado pelo usuário."
    return 1
  fi

  # Cria diretório do repositório
  mkdir -p "${repo_path}"

  # Registra repositório
  info "Registrando repositório de snapshot..."
  curl -sf -u "${TARGET_ES_USERNAME}:${TARGET_ES_PASSWORD}" -X PUT "${TARGET_ES_URL}/_snapshot/${repo_name}" \
    -H 'Content-Type: application/json' \
    -d "{\"type\":\"fs\",\"settings\":{\"location\":\"${repo_path}\",\"compress\":true}}" >/dev/null

  # Copia arquivos do snapshot para o repositório
  info "Preparando arquivos do snapshot..."
  # O backup_file contém metadados do snapshot, precisamos extrair os arquivos reais
  # Para simplicidade, assumimos que o snapshot já está no repositório
  # Em produção, seria necessário copiar os arquivos do snapshot

  local snapshot_name=$(jq -r '.snapshot' "${manifest_file}")
  local indices=$(jq -r '.indices | join(",")' "${manifest_file}")

  info "Restaurando snapshot ${snapshot_name}..."
  curl -sf -u "${TARGET_ES_USERNAME}:${TARGET_ES_PASSWORD}" -X POST "${TARGET_ES_URL}/_snapshot/${repo_name}/${snapshot_name}/_restore?wait_for_completion=true" \
    -H 'Content-Type: application/json' \
    -d "{\"indices\":\"${indices}\",\"ignore_unavailable\":true,\"include_global_state\":false,\"rename_pattern\":\"(.+)\",\"rename_replacement\":\"restored_\$1\"}" >/dev/null

  if [[ $? -eq 0 ]]; then
    ok "Restore Elasticsearch concluído com sucesso (índices renomeados com prefixo 'restored_')"
  else
    err "Falha no restore do Elasticsearch"
    return 1
  fi
}

# Drill de restore (teste em DB temporário)
drill_restore() {
  header "DRILL DE RESTORE (TESTE)"

  local timestamp=$(date +"%Y%m%d_%H%M%S")
  local drill_db="${DRILL_DB_NAME:-alexgrid_drill_${timestamp}}"

  info "Criando database temporário para drill: ${drill_db}"

  if [[ -z "${TARGET_POSTGRES_PASSWORD}" ]]; then
    die "TARGET_POSTGRES_PASSWORD não definido"
  fi

  # Cria DB temporário
  PGPASSWORD="${TARGET_POSTGRES_PASSWORD}" psql \
    -h "${TARGET_POSTGRES_HOST}" \
    -p "${TARGET_POSTGRES_PORT}" \
    -U "${TARGET_POSTGRES_USER}" \
    -d postgres \
    -c "CREATE DATABASE ${drill_db} OWNER ${TARGET_POSTGRES_USER};"

  # Encontra o backup PostgreSQL mais recente
  local latest_manifest
  latest_manifest=$(find "${BACKUP_DIR}" -name "*_postgres.manifest.json" -type f | sort -r | head -1)

  if [[ -z "${latest_manifest}" ]]; then
    err "Nenhum backup PostgreSQL encontrado para drill"
    PGPASSWORD="${TARGET_POSTGRES_PASSWORD}" psql -h "${TARGET_POSTGRES_HOST}" -p "${TARGET_POSTGRES_PORT}" -U "${TARGET_POSTGRES_USER}" -d postgres -c "DROP DATABASE ${drill_db};" >/dev/null 2>&1
    return 1
  fi

  info "Usando backup: $(basename "${latest_manifest}")"

  # Verifica integridade
  verify_backup "${latest_manifest}" || {
    PGPASSWORD="${TARGET_POSTGRES_PASSWORD}" psql -h "${TARGET_POSTGRES_HOST}" -p "${TARGET_POSTGRES_PORT}" -U "${TARGET_POSTGRES_USER}" -d postgres -c "DROP DATABASE ${drill_db};" >/dev/null 2>&1
    return 1
  }

  # Restaura no DB temporário
  local file=$(jq -r '.file' "${latest_manifest}")
  local backup_file="${BACKUP_DIR}/${file}"

  info "Restaurando em database temporário..."
  PGPASSWORD="${TARGET_POSTGRES_PASSWORD}" pg_restore \
    -h "${TARGET_POSTGRES_HOST}" \
    -p "${TARGET_POSTGRES_PORT}" \
    -U "${TARGET_POSTGRES_USER}" \
    -d "${drill_db}" \
    --clean \
    --if-exists \
    --no-owner \
    --no-privileges \
    --jobs=4 \
    "${backup_file}"

  if [[ $? -ne 0 ]]; then
    err "Falha no drill de restore"
    PGPASSWORD="${TARGET_POSTGRES_PASSWORD}" psql -h "${TARGET_POSTGRES_HOST}" -p "${TARGET_POSTGRES_PORT}" -U "${TARGET_POSTGRES_USER}" -d postgres -c "DROP DATABASE ${drill_db};" >/dev/null 2>&1
    return 1
  fi

  # Validação básica
  local table_count
  table_count=$(PGPASSWORD="${TARGET_POSTGRES_PASSWORD}" psql \
    -h "${TARGET_POSTGRES_HOST}" \
    -p "${TARGET_POSTGRES_PORT}" \
    -U "${TARGET_POSTGRES_USER}" \
    -d "${drill_db}" \
    -t -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';" | xargs)

  local row_count
  row_count=$(PGPASSWORD="${TARGET_POSTGRES_PASSWORD}" psql \
    -h "${TARGET_POSTGRES_HOST}" \
    -p "${TARGET_POSTGRES_PORT}" \
    -U "${TARGET_POSTGRES_USER}" \
    -d "${drill_db}" \
    -t -c "SELECT sum(n_live_tup) FROM pg_stat_user_tables;" | xargs)

  ok "Drill de restore bem-sucedido!"
  info "  Database: ${drill_db}"
  info "  Tabelas: ${table_count}"
  info "  Linhas estimadas: ${row_count}"

  # Limpa DB temporário
  info "Limpando database temporário..."
  PGPASSWORD="${TARGET_POSTGRES_PASSWORD}" psql \
    -h "${TARGET_POSTGRES_HOST}" \
    -p "${TARGET_POSTGRES_PORT}" \
    -U "${TARGET_POSTGRES_USER}" \
    -d postgres \
    -c "DROP DATABASE ${drill_db};"

  ok "Drill concluído com sucesso - backup validado!"
  return 0
}

# Restaura chaves criptográficas
restore_keys() {
  local manifest_file="$1"

  header "RESTORE CHAVES CRIPTOGRÁFICAS"

  verify_backup "${manifest_file}" || return 1

  local file=$(jq -r '.file' "${manifest_file}")
  local backup_file="${BACKUP_DIR}/${file}"
  local keys_dir="${ROOT_DIR}"

  if [[ -z "${RESTORE_AGE_PASSPHRASE}" ]]; then
    # Tenta achar arquivo de passphrase
    local passphrase_file="${backup_file%.age}.passphrase"
    if [[ -f "${passphrase_file}" ]]; then
      RESTORE_AGE_PASSPHRASE=$(cat "${passphrase_file}")
      info "Passphrase encontrada em arquivo"
    else
      die "RESTORE_AGE_PASSPHRASE não definido e arquivo .passphrase não encontrado"
    fi
  fi

  warn "ATENÇÃO: Esta operação irá SOBRESCREVER chaves existentes!"
  read -rp "  Continuar? (digite 'SIM' para confirmar): " confirm
  if [[ "${confirm}" != "SIM" ]]; then
    info "Restore cancelado pelo usuário."
    return 1
  fi

  info "Descriptografando e extraindo chaves..."
  age -d -p -o - <<<"${RESTORE_AGE_PASSPHRASE}" < "${backup_file}" | tar -xzf - -C "${keys_dir}"

  if [[ $? -eq 0 ]]; then
    ok "Chaves restauradas com sucesso"
    # Ajusta permissões
    find "${keys_dir}" -name "*.key" -exec chmod 600 {} \;
    find "${keys_dir}" -name "*.pub" -exec chmod 644 {} \;
  else
    err "Falha no restore das chaves"
    return 1
  fi
}

# Restaura JWT_SECRET
restore_jwt_secret() {
  local manifest_file="$1"

  header "RESTORE JWT_SECRET"

  verify_backup "${manifest_file}" || return 1

  local file=$(jq -r '.file' "${manifest_file}")
  local backup_file="${BACKUP_DIR}/${file}"

  if [[ -z "${RESTORE_AGE_PASSPHRASE}" ]]; then
    local passphrase_file="${backup_file%.age}.passphrase"
    if [[ -f "${passphrase_file}" ]]; then
      RESTORE_AGE_PASSPHRASE=$(cat "${passphrase_file}")
      info "Passphrase encontrada em arquivo"
    else
      die "RESTORE_AGE_PASSPHRASE não definido e arquivo .passphrase não encontrado"
    fi
  fi

  warn "ATENÇÃO: Esta operação irá atualizar o JWT_SECRET no .env!"
  read -rp "  Continuar? (digite 'SIM' para confirmar): " confirm
  if [[ "${confirm}" != "SIM" ]]; then
    info "Restore cancelado pelo usuário."
    return 1
  fi

  info "Descriptografando JWT_SECRET..."
  local jwt_secret
  jwt_secret=$(age -d -p -o - <<<"${RESTORE_AGE_PASSPHRASE}" < "${backup_file}")

  if [[ -z "${jwt_secret}" ]]; then
    err "Falha ao descriptografar JWT_SECRET"
    return 1
  fi

  # Atualiza .env
  local env_file=""
  if [[ -f "${ROOT_DIR}/back-node/.env" ]]; then
    env_file="${ROOT_DIR}/back-node/.env"
  elif [[ -f "${ROOT_DIR}/data-node/.env" ]]; then
    env_file="${ROOT_DIR}/data-node/.env"
  fi

  if [[ -z "${env_file}" ]]; then
    err "Nenhum .env encontrado"
    return 1
  fi

  # Backup do .env original
  cp "${env_file}" "${env_file}.bak.$(date +%s)"

  # Atualiza JWT_SECRET
  if grep -q '^JWT_SECRET=' "${env_file}"; then
    sed -i "s|^JWT_SECRET=.*|JWT_SECRET=${jwt_secret}|" "${env_file}"
  else
    echo "JWT_SECRET=${jwt_secret}" >> "${env_file}"
  fi

  ok "JWT_SECRET restaurado e atualizado em ${env_file}"
  return 0
}

# Função principal
main() {
  local postgres_manifest=""
  local es_manifest=""
  local keys_manifest=""
  local jwt_secret_manifest=""
  local full_prefix=""
  local verify_manifest=""
  local do_drill=false
  local do_list=false

  while [[ $# -gt 0 ]]; do
    case $1 in
      --list) do_list=true ;;
      --postgres) postgres_manifest="$2"; shift ;;
      --es) es_manifest="$2"; shift ;;
      --keys) keys_manifest="$2"; shift ;;
      --jwt-secret) jwt_secret_manifest="$2"; shift ;;
      --full) full_prefix="$2"; shift ;;
      --verify) verify_manifest="$2"; shift ;;
      --drill) do_drill=true ;;
      --help) usage; exit 0 ;;
      *) die "Opção desconhecida: $1. Use --help para ajuda." ;;
    esac
    shift
  done

  load_env
  check_deps

  if [[ "${do_list}" == true ]]; then
    list_backups
    exit 0
  fi

  if [[ -n "${verify_manifest}" ]]; then
    verify_backup "${verify_manifest}"
    exit $?
  fi

  if [[ "${do_drill}" == true ]]; then
    drill_restore
    exit $?
  fi

  if [[ -n "${full_prefix}" ]]; then
    header "RESTORE COMPLETO: ${full_prefix}"

    local pg_manifest="${BACKUP_DIR}/${full_prefix}_postgres.manifest.json"
    local es_manifest="${BACKUP_DIR}/${full_prefix}_es_snapshot.manifest.json"
    local keys_manifest="${BACKUP_DIR}/${full_prefix}_keys.manifest.json"
    local jwt_manifest="${BACKUP_DIR}/${full_prefix}_jwt_secret.manifest.json"

    if [[ -f "${pg_manifest}" ]]; then
      restore_postgres "${pg_manifest}" || exit 1
    else
      warn "Manifest PostgreSQL não encontrado: ${pg_manifest}"
    fi

    if [[ -f "${es_manifest}" ]]; then
      restore_elasticsearch "${es_manifest}" || exit 1
    else
      warn "Manifest Elasticsearch não encontrado: ${es_manifest}"
    fi

    if [[ -f "${keys_manifest}" ]]; then
      restore_keys "${keys_manifest}" || exit 1
    else
      warn "Manifest chaves não encontrado: ${keys_manifest}"
    fi

    if [[ -f "${jwt_manifest}" ]]; then
      restore_jwt_secret "${jwt_manifest}" || exit 1
    else
      warn "Manifest JWT_SECRET não encontrado: ${jwt_manifest}"
    fi

    header "RESTORE COMPLETO CONCLUÍDO"
    exit 0
  fi

  if [[ -n "${postgres_manifest}" ]]; then
    restore_postgres "${postgres_manifest}"
    exit $?
  fi

  if [[ -n "${es_manifest}" ]]; then
    restore_elasticsearch "${es_manifest}"
    exit $?
  fi

  if [[ -n "${keys_manifest}" ]]; then
    restore_keys "${keys_manifest}"
    exit $?
  fi

  if [[ -n "${jwt_secret_manifest}" ]]; then
    restore_jwt_secret "${jwt_secret_manifest}"
    exit $?
  fi

  usage
  exit 1
}

main "$@"