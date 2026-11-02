#!/usr/bin/env bash
# AlEx Grid - Key Rotation Script
# Supports Ed25519 (data-conf, back-conf), tenant_credentials.key (AES-256), JWT_SECRET

set -euo pipefail

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
BOLD='\033[1m'
RESET='\033[0m'

# Configuration
ROOT_DIR="/home/alam/workspace/AIia-main"
DATA_NODE_DIR="${ROOT_DIR}/data-node"
BACK_NODE_DIR="${ROOT_DIR}/back-node"
KEY_ROTATION_DIR="${ROOT_DIR}/.key-rotation"
DEFAULT_TRANSITION_DAYS=7
DEFAULT_KEY_SIZE=32

# Ensure key rotation directory exists
mkdir -p "${KEY_ROTATION_DIR}"

# Logging functions
info() { echo -e "${BLUE}[INFO]${RESET} $*"; }
warn() { echo -e "${YELLOW}[WARN]${RESET} $*"; }
error() { echo -e "${RED}[ERROR]${RESET} $*"; }
success() { echo -e "${GREEN}[SUCCESS]${RESET} $*"; }

# Usage
usage() {
  cat <<EOF
${BOLD}AlEx Grid - Key Rotation Tool${RESET}

Usage: $(basename "$0") <command> [options]

${BOLD}Commands:${RESET}
  list                              List all keys with age and transition status
  rotate-data-node                  Rotate Data-Node Ed25519 keys (data-conf signing)
  rotate-back-node                  Rotate Back-Node Ed25519 keys (back-conf signing)
  rotate-tenant-credentials         Rotate tenant_credentials.key (AES-256 for delivery credentials)
  rotate-jwt-secret                 Rotate JWT_SECRET (authentication tokens)
  rotate-all                        Rotate all keys at once
  rollback <rotation_id>            Rollback a specific rotation by ID
  cleanup                           Remove expired old keys after transition period
  notify-tenants                    Send rotation notification to all tenants via webhook

${BOLD}Options:${RESET}
  --transition-days <days>          Transition period in days (default: ${DEFAULT_TRANSITION_DAYS})
  --dry-run                         Show what would be done without making changes
  --force                           Skip confirmation prompts
  --tenant-webhook-url <url>        Webhook URL for tenant notifications
  --help                            Show this help

${BOLD}Examples:${RESET}
  $(basename "$0") list
  $(basename "$0") rotate-data-node --transition-days 14
  $(basename "$0") rotate-all --dry-run
  $(basename "$0") rollback rot_20240115_120000
  $(basename "$0") cleanup --transition-days 7

EOF
  exit 1
}

# Parse arguments - first argument is the command
COMMAND="${1:-}"
TRANSITION_DAYS="${DEFAULT_TRANSITION_DAYS}"
DRY_RUN=false
FORCE=false
TENANT_WEBHOOK_URL=""
ROLLBACK_ID=""

shift || true

while [[ $# -gt 0 ]]; do
  case $1 in
    --transition-days)
      TRANSITION_DAYS="$2"
      shift 2
      ;;
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    --force)
      FORCE=true
      shift
      ;;
    --tenant-webhook-url)
      TENANT_WEBHOOK_URL="$2"
      shift 2
      ;;
    --help|-h)
      usage
      ;;
    *)
      if [[ -z "${ROLLBACK_ID}" && "${COMMAND}" == "rollback" ]]; then
        ROLLBACK_ID="$1"
        shift
      else
        error "Unknown argument: $1"
        usage
      fi
      ;;
  esac
done

if [[ -z "${COMMAND}" ]]; then
  usage
fi

TRANSITION_SECONDS=$((TRANSITION_DAYS * 86400))
NOW=$(date +%s)
TIMESTAMP=$(date -u +"%Y%m%d_%H%M%S")
ROTATION_ID="rot_${TIMESTAMP}"

# Helper: Create backup manifest
create_manifest() {
  local rotation_id="$1"
  local key_type="$2"
  local original_path="$3"
  local backup_path="$4"
  local old_key_hash="$5"
  local new_key_hash="$6"

  local manifest_file="${KEY_ROTATION_DIR}/${rotation_id}.manifest.json"

  cat > "${manifest_file}" <<MANIFEST
{
  "rotation_id": "${rotation_id}",
  "key_type": "${key_type}",
  "timestamp": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")",
  "original_path": "${original_path}",
  "backup_path": "${backup_path}",
  "old_key_hash": "${old_key_hash}",
  "new_key_hash": "${new_key_hash}",
  "transition_days": ${TRANSITION_DAYS},
  "transition_end": "$(date -u -d "+${TRANSITION_DAYS} days" +"%Y-%m-%dT%H:%M:%SZ")",
  "status": "active"
}
MANIFEST

  echo "${manifest_file}"
}

# Helper: Compute key hash (SHA256)
key_hash() {
  local file="$1"
  if [[ -f "${file}" ]]; then
    sha256sum "${file}" | cut -d' ' -f1
  else
    echo "none"
  fi
}

# Helper: Generate Ed25519 key pair
generate_ed25519() {
  local private_key_file="$1"
  local public_key_file="$2"

  if command -v openssl &> /dev/null; then
    # Use OpenSSL to generate Ed25519
    openssl genpkey -algorithm Ed25519 -out "${private_key_file}"
    openssl pkey -in "${private_key_file}" -pubout -out "${public_key_file}"
  elif command -v ssh-keygen &> /dev/null; then
    # Fallback to ssh-keygen
    ssh-keygen -t ed25519 -f "${private_key_file}" -N "" -C "alex-grid-${ROTATION_ID}"
    # Convert to PKCS8 format for consistency
    openssl pkcs8 -topk8 -inform PEM -in "${private_key_file}" -outform PEM -nocrypt -out "${private_key_file}.pkcs8"
    mv "${private_key_file}.pkcs8" "${private_key_file}"
  else
    error "Neither openssl nor ssh-keygen found. Cannot generate Ed25519 keys."
    exit 1
  fi

  chmod 600 "${private_key_file}"
  chmod 644 "${public_key_file}"
}

# Helper: Generate AES-256 key
generate_aes256() {
  local key_file="$1"
  if command -v openssl &> /dev/null; then
    openssl rand -base64 32 > "${key_file}"
  else
    # Fallback using /dev/urandom
    head -c 32 /dev/urandom | base64 > "${key_file}"
  fi
  chmod 600 "${key_file}"
}

# Helper: Generate JWT secret
generate_jwt_secret() {
  local secret_file="$1"
  if command -v openssl &> /dev/null; then
    openssl rand -base64 64 > "${secret_file}"
  else
    head -c 64 /dev/urandom | base64 > "${secret_file}"
  fi
  chmod 600 "${secret_file}"
}

# Helper: Update .env file with new JWT_SECRET
update_env_jwt() {
  local env_file="$1"
  local new_secret="$2"

  if [[ ! -f "${env_file}" ]]; then
    error "Env file not found: ${env_file}"
    return 1
  fi

  if grep -q "^JWT_SECRET=" "${env_file}"; then
    # Replace existing
    sed -i "s|^JWT_SECRET=.*|JWT_SECRET=\"${new_secret}\"|" "${env_file}"
  else
    # Append new
    echo "JWT_SECRET=\"${new_secret}\"" >> "${env_file}"
  fi
}

# Helper: Notify tenants via webhook
notify_tenants_webhook() {
  local rotation_id="$1"
  local key_type="$2"
  local webhook_url="$3"

  if [[ -z "${webhook_url}" ]]; then
    warn "No webhook URL provided, skipping tenant notification"
    return 0
  fi

  local payload=$(cat <<PAYLOAD
{
  "event": "key_rotation",
  "rotation_id": "${rotation_id}",
  "key_type": "${key_type}",
  "timestamp": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")",
  "transition_days": ${TRANSITION_DAYS},
  "transition_end": "$(date -u -d "+${TRANSITION_DAYS} days" +"%Y-%m-%dT%H:%M:%SZ")",
  "action_required": "Update your integration to use new keys before transition ends"
}
PAYLOAD
  )

  if command -v curl &> /dev/null; then
    curl -s -X POST "${webhook_url}" \
      -H "Content-Type: application/json" \
      -d "${payload}" \
      -w "\nHTTP %{http_code}\n" \
      --max-time 10 || warn "Failed to notify tenants via webhook"
  else
    warn "curl not available, skipping webhook notification"
  fi
}

# COMMAND: List all keys
cmd_list() {
  info "=== AlEx Grid Key Status ==="
  echo

  # Data-Node Ed25519
  info "=== DATA-NODE ED25519 (data-conf signing) ==="
  local dn_priv="${DATA_NODE_DIR}/keys/data_conf_private.pem"
  local dn_pub="${DATA_NODE_DIR}/keys/data_conf_public.pem"
  if [[ -f "${dn_priv}" ]]; then
    local mtime=$(stat -c%Y "${dn_priv}" 2>/dev/null || stat -f%m "${dn_priv}" 2>/dev/null)
    local age_days=$(( (NOW - mtime) / 86400 ))
    local hash=$(key_hash "${dn_priv}")
    printf "  ${BOLD}Private${RESET}       %s  Idade: %dd  Hash: %s\n" "${dn_priv}" "${age_days}" "${hash:0:16}..."
    printf "  ${BOLD}Public${RESET}        %s\n" "${dn_pub}"
  else
    warn "  Data-Node keys not found"
  fi
  echo

  # Back-Node Ed25519
  info "=== BACK-NODE ED25519 (back-conf signing) ==="
  local bn_priv="${BACK_NODE_DIR}/keys/back_conf_private.pem"
  local bn_pub="${BACK_NODE_DIR}/keys/back_conf_public.pem"
  if [[ -f "${bn_priv}" ]]; then
    local mtime=$(stat -c%Y "${bn_priv}" 2>/dev/null || stat -f%m "${bn_priv}" 2>/dev/null)
    local age_days=$(( (NOW - mtime) / 86400 ))
    local hash=$(key_hash "${bn_priv}")
    printf "  ${BOLD}Private${RESET}       %s  Idade: %dd  Hash: %s\n" "${bn_priv}" "${age_days}" "${hash:0:16}..."
    printf "  ${BOLD}Public${RESET}        %s\n" "${bn_pub}"
  else
    warn "  Back-Node keys not found"
  fi
  echo

  # Tenant Credentials Key
  info "=== TENANT CREDENTIALS KEY (AES-256 for delivery) ==="
  local tc_key="${BACK_NODE_DIR}/keys/tenant_credentials.key"
  if [[ -f "${tc_key}" ]]; then
    local mtime=$(stat -c%Y "${tc_key}" 2>/dev/null || stat -f%m "${tc_key}" 2>/dev/null)
    local age_days=$(( (NOW - mtime) / 86400 ))
    local hash=$(key_hash "${tc_key}")
    printf "  ${BOLD}Key${RESET}           %s  Idade: %dd  Hash: %s\n" "${tc_key}" "${age_days}" "${hash:0:16}..."
  else
    warn "  Tenant credentials key not found"
  fi
  echo

  # JWT Secret
  info "=== JWT SECRET ==="
  local env_file=""
  for f in "${ROOT_DIR}/back-node/.env" "${ROOT_DIR}/data-node/.env"; do
    if [[ -f "${f}" ]]; then
      env_file="${f}"
      break
    fi
  done

  if [[ -n "${env_file}" && -f "${env_file}" ]]; then
    local jwt_secret=$(grep "^JWT_SECRET=" "${env_file}" | cut -d'=' -f2- | tr -d '"')
    if [[ -n "${jwt_secret}" ]]; then
      local mtime=$(stat -c%Y "${env_file}" 2>/dev/null || stat -f%m "${env_file}" 2>/dev/null)
      local age_days=$(( (NOW - mtime) / 86400 ))
      local expires_in=$(( (mtime + TRANSITION_SECONDS - NOW) / 86400 ))
      printf "  ${BOLD}JWT_SECRET${RESET}       %s  Idade: %dd  Transição: %dd  (tamanho: %d chars)\n" "${env_file}" "${age_days}" "${expires_in}" "${#jwt_secret}"
    else
      warn "  JWT_SECRET: NÃO DEFINIDO em ${env_file}"
    fi
  else
    warn "  JWT_SECRET: Arquivo .env não encontrado"
  fi
  echo

  # Rotation backups
  info "=== BACKUPS DE ROTAÇÃO ==="
  if [[ -d "${KEY_ROTATION_DIR}" ]]; then
    local count=0
    for manifest in "${KEY_ROTATION_DIR}"/*.manifest.json; do
      [[ -f "${manifest}" ]] || continue
      count=$((count + 1))
      local rot_id=$(jq -r '.rotation_id' "${manifest}" 2>/dev/null || echo "unknown")
      local key_type=$(jq -r '.key_type' "${manifest}" 2>/dev/null || echo "unknown")
      local timestamp=$(jq -r '.timestamp' "${manifest}" 2>/dev/null || echo "unknown")
      local orig=$(jq -r '.original_path' "${manifest}" 2>/dev/null || echo "unknown")
      printf "  ${BOLD}%s${RESET}  %s  %s  %s\n" "${rot_id}" "${key_type}" "${timestamp}" "${orig}"
    done
    if [[ ${count} -eq 0 ]]; then
      info "  Nenhum backup de rotação encontrado"
    else
      info "  Total: ${count} backup(s)"
    fi
  else
    info "  Diretório de rotação não existe ainda"
  fi
}

# COMMAND: Rotate Data-Node Ed25519 keys
cmd_rotate_data_node() {
  info "Iniciando rotação das chaves Data-Node Ed25519..."
  local priv_key="${DATA_NODE_DIR}/keys/data_conf_private.pem"
  local pub_key="${DATA_NODE_DIR}/keys/data_conf_public.pem"

  if [[ ! -f "${priv_key}" ]]; then
    error "Data-Node private key not found: ${priv_key}"
    exit 1
  fi

  local old_priv_hash=$(key_hash "${priv_key}")
  local old_pub_hash=$(key_hash "${pub_key}")

  if [[ "${DRY_RUN}" == "true" ]]; then
    info "[DRY RUN] Would backup: ${priv_key} -> ${KEY_ROTATION_DIR}/${ROTATION_ID}_data_conf_private.pem.bak"
    info "[DRY RUN] Would backup: ${pub_key} -> ${KEY_ROTATION_DIR}/${ROTATION_ID}_data_conf_public.pem.bak"
    info "[DRY RUN] Would generate new Ed25519 key pair"
    info "[DRY RUN] Would create manifest: ${KEY_ROTATION_DIR}/${ROTATION_ID}.manifest.json"
    return 0
  fi

  # Backup old keys
  cp "${priv_key}" "${KEY_ROTATION_DIR}/${ROTATION_ID}_data_conf_private.pem.bak"
  cp "${pub_key}" "${KEY_ROTATION_DIR}/${ROTATION_ID}_data_conf_public.pem.bak"

  # Generate new keys
  generate_ed25519 "${priv_key}" "${pub_key}"

  local new_priv_hash=$(key_hash "${priv_key}")
  local new_pub_hash=$(key_hash "${pub_key}")

  # Create manifest
  create_manifest "${ROTATION_ID}" "data_conf_ed25519" "${priv_key}" "${KEY_ROTATION_DIR}/${ROTATION_ID}_data_conf_private.pem.bak" "${old_priv_hash}" "${new_priv_hash}"

  success "Data-Node Ed25519 keys rotated successfully"
  info "Old private key hash: ${old_priv_hash}"
  info "New private key hash: ${new_priv_hash}"
  info "Transition period: ${TRANSITION_DAYS} days (until $(date -u -d "+${TRANSITION_DAYS} days" +"%Y-%m-%d"))"
  info "Backup stored in: ${KEY_ROTATION_DIR}/${ROTATION_ID}_data_conf_private.pem.bak"

  # Notify tenants if webhook provided
  if [[ -n "${TENANT_WEBHOOK_URL}" ]]; then
    notify_tenants_webhook "${ROTATION_ID}" "data_conf_ed25519" "${TENANT_WEBHOOK_URL}"
  fi
}

# COMMAND: Rotate Back-Node Ed25519 keys
cmd_rotate_back_node() {
  info "Iniciando rotação das chaves Back-Node Ed25519..."
  local priv_key="${BACK_NODE_DIR}/keys/back_conf_private.pem"
  local pub_key="${BACK_NODE_DIR}/keys/back_conf_public.pem"

  if [[ ! -f "${priv_key}" ]]; then
    error "Back-Node private key not found: ${priv_key}"
    exit 1
  fi

  local old_priv_hash=$(key_hash "${priv_key}")
  local old_pub_hash=$(key_hash "${pub_key}")

  if [[ "${DRY_RUN}" == "true" ]]; then
    info "[DRY RUN] Would backup: ${priv_key} -> ${KEY_ROTATION_DIR}/${ROTATION_ID}_back_conf_private.pem.bak"
    info "[DRY RUN] Would backup: ${pub_key} -> ${KEY_ROTATION_DIR}/${ROTATION_ID}_back_conf_public.pem.bak"
    info "[DRY RUN] Would generate new Ed25519 key pair"
    info "[DRY RUN] Would create manifest: ${KEY_ROTATION_DIR}/${ROTATION_ID}.manifest.json"
    return 0
  fi

  # Backup old keys
  cp "${priv_key}" "${KEY_ROTATION_DIR}/${ROTATION_ID}_back_conf_private.pem.bak"
  cp "${pub_key}" "${KEY_ROTATION_DIR}/${ROTATION_ID}_back_conf_public.pem.bak"

  # Generate new keys
  generate_ed25519 "${priv_key}" "${pub_key}"

  local new_priv_hash=$(key_hash "${priv_key}")
  local new_pub_hash=$(key_hash "${pub_key}")

  # Create manifest
  create_manifest "${ROTATION_ID}" "back_conf_ed25519" "${priv_key}" "${KEY_ROTATION_DIR}/${ROTATION_ID}_back_conf_private.pem.bak" "${old_priv_hash}" "${new_priv_hash}"

  success "Back-Node Ed25519 keys rotated successfully"
  info "Old private key hash: ${old_priv_hash}"
  info "New private key hash: ${new_priv_hash}"
  info "Transition period: ${TRANSITION_DAYS} days (until $(date -u -d "+${TRANSITION_DAYS} days" +"%Y-%m-%d"))"
  info "Backup stored in: ${KEY_ROTATION_DIR}/${ROTATION_ID}_back_conf_private.pem.bak"

  if [[ -n "${TENANT_WEBHOOK_URL}" ]]; then
    notify_tenants_webhook "${ROTATION_ID}" "back_conf_ed25519" "${TENANT_WEBHOOK_URL}"
  fi
}

# COMMAND: Rotate tenant_credentials.key (AES-256)
cmd_rotate_tenant_credentials() {
  info "Iniciando rotação da chave tenant_credentials (AES-256)..."
  local key_file="${BACK_NODE_DIR}/keys/tenant_credentials.key"

  if [[ ! -f "${key_file}" ]]; then
    error "Tenant credentials key not found: ${key_file}"
    exit 1
  fi

  local old_hash=$(key_hash "${key_file}")

  if [[ "${DRY_RUN}" == "true" ]]; then
    info "[DRY RUN] Would backup: ${key_file} -> ${KEY_ROTATION_DIR}/${ROTATION_ID}_tenant_credentials.key.bak"
    info "[DRY RUN] Would generate new AES-256 key"
    info "[DRY RUN] Would create manifest: ${KEY_ROTATION_DIR}/${ROTATION_ID}.manifest.json"
    info "[DRY RUN] NOTE: All encrypted delivery credentials will need re-encryption with new key"
    return 0
  fi

  # Backup old key
  cp "${key_file}" "${KEY_ROTATION_DIR}/${ROTATION_ID}_tenant_credentials.key.bak"

  # Generate new key
  generate_aes256 "${key_file}"

  local new_hash=$(key_hash "${key_file}")

  # Create manifest
  create_manifest "${ROTATION_ID}" "tenant_credentials_aes256" "${key_file}" "${KEY_ROTATION_DIR}/${ROTATION_ID}_tenant_credentials.key.bak" "${old_hash}" "${new_hash}"

  warn "IMPORTANT: All encrypted delivery credentials must be re-encrypted with the new key!"
  warn "Run the credential migration script after rotation completes."

  success "Tenant credentials key rotated successfully"
  info "Old key hash: ${old_hash}"
  info "New key hash: ${new_hash}"
  info "Transition period: ${TRANSITION_DAYS} days (until $(date -u -d "+${TRANSITION_DAYS} days" +"%Y-%m-%d"))"
  info "Backup stored in: ${KEY_ROTATION_DIR}/${ROTATION_ID}_tenant_credentials.key.bak"

  if [[ -n "${TENANT_WEBHOOK_URL}" ]]; then
    notify_tenants_webhook "${ROTATION_ID}" "tenant_credentials_aes256" "${TENANT_WEBHOOK_URL}"
  fi
}

# COMMAND: Rotate JWT_SECRET
cmd_rotate_jwt_secret() {
  info "Iniciando rotação do JWT_SECRET..."
  local env_file=""
  for f in "${ROOT_DIR}/back-node/.env" "${ROOT_DIR}/data-node/.env"; do
    if [[ -f "${f}" ]]; then
      env_file="${f}"
      break
    fi
  done

  if [[ -z "${env_file}" ]]; then
    error "No .env file found in back-node/ or data-node/"
    exit 1
  fi

  local old_secret=$(grep "^JWT_SECRET=" "${env_file}" | cut -d'=' -f2- | tr -d '"')
  local old_hash=$(echo -n "${old_secret}" | sha256sum | cut -d' ' -f1)

  if [[ "${DRY_RUN}" == "true" ]]; then
    info "[DRY RUN] Would backup: ${env_file} -> ${KEY_ROTATION_DIR}/${ROTATION_ID}.env.bak"
    info "[DRY RUN] Would generate new JWT_SECRET"
    info "[DRY RUN] Would update ${env_file}"
    info "[DRY RUN] Would create manifest: ${KEY_ROTATION_DIR}/${ROTATION_ID}.manifest.json"
    return 0
  fi

  # Backup env file
  cp "${env_file}" "${KEY_ROTATION_DIR}/${ROTATION_ID}.env.bak"

  # Generate new secret
  local new_secret
  if command -v openssl &> /dev/null; then
    new_secret=$(openssl rand -base64 64)
  else
    new_secret=$(head -c 64 /dev/urandom | base64)
  fi

  # Update .env
  update_env_jwt "${env_file}" "${new_secret}"

  local new_hash=$(echo -n "${new_secret}" | sha256sum | cut -d' ' -f1)

  # Create manifest
  create_manifest "${ROTATION_ID}" "jwt_secret" "${env_file}" "${KEY_ROTATION_DIR}/${ROTATION_ID}.env.bak" "${old_hash}" "${new_hash}"

  warn "IMPORTANT: All existing JWT tokens will become invalid after transition period!"
  warn "Users will need to re-authenticate."

  success "JWT_SECRET rotated successfully"
  info "Old secret hash: ${old_hash}"
  info "New secret hash: ${new_hash}"
  info "Transition period: ${TRANSITION_DAYS} days (until $(date -u -d "+${TRANSITION_DAYS} days" +"%Y-%m-%d"))"
  info "Backup stored in: ${KEY_ROTATION_DIR}/${ROTATION_ID}.env.bak"

  if [[ -n "${TENANT_WEBHOOK_URL}" ]]; then
    notify_tenants_webhook "${ROTATION_ID}" "jwt_secret" "${TENANT_WEBHOOK_URL}"
  fi
}

# COMMAND: Rotate all keys
cmd_rotate_all() {
  info "Iniciando rotação de TODAS as chaves..."
  echo

  cmd_rotate_data_node
  echo
  cmd_rotate_back_node
  echo
  cmd_rotate_tenant_credentials
  echo
  cmd_rotate_jwt_secret
  echo

  success "Todas as chaves foram rotacionadas com sucesso!"
  info "Rotation ID: ${ROTATION_ID}"
  info "Transition period: ${TRANSITION_DAYS} days"
}

# COMMAND: Rollback a rotation
cmd_rollback() {
  if [[ -z "${ROLLBACK_ID}" ]]; then
    error "Rotation ID required for rollback. Usage: $(basename "$0") rollback <rotation_id>"
    exit 1
  fi

  local manifest="${KEY_ROTATION_DIR}/${ROLLBACK_ID}.manifest.json"

  if [[ ! -f "${manifest}" ]]; then
    error "Rotation manifest not found: ${manifest}"
    exit 1
  fi

  local key_type=$(jq -r '.key_type' "${manifest}")
  local original_path=$(jq -r '.original_path' "${manifest}")
  local backup_path=$(jq -r '.backup_path' "${manifest}")
  local old_hash=$(jq -r '.old_key_hash' "${manifest}")

  warn "Rolling back rotation: ${ROLLBACK_ID}"
  warn "Key type: ${key_type}"
  warn "Original path: ${original_path}"
  warn "Backup path: ${backup_path}"

  if [[ "${DRY_RUN}" == "true" ]]; then
    info "[DRY RUN] Would restore: ${backup_path} -> ${original_path}"
    info "[DRY RUN] Would update manifest status to 'rolled_back'"
    return 0
  fi

  if [[ ! -f "${backup_path}" ]]; then
    error "Backup file not found: ${backup_path}"
    exit 1
  fi

  # Restore backup
  cp "${backup_path}" "${original_path}"

  # Verify restoration
  local restored_hash=$(key_hash "${original_path}")
  if [[ "${restored_hash}" != "${old_hash}" ]]; then
    error "Hash mismatch after rollback! Expected: ${old_hash}, Got: ${restored_hash}"
    exit 1
  fi

  # Update manifest status
  local temp_manifest=$(mktemp)
  jq '.status = "rolled_back"' "${manifest}" > "${temp_manifest}"
  mv "${temp_manifest}" "${manifest}"

  success "Rollback completed successfully"
  info "Key restored and verified (hash: ${restored_hash})"
}

# COMMAND: Cleanup expired keys
cmd_cleanup() {
  info "Limpando chaves expiradas (transition period ended)..."

  if [[ ! -d "${KEY_ROTATION_DIR}" ]]; then
    info "Rotation directory does not exist, nothing to clean"
    return 0
  fi

  local cleaned=0
  for manifest in "${KEY_ROTATION_DIR}"/*.manifest.json; do
    [[ -f "${manifest}" ]] || continue

    local status=$(jq -r '.status' "${manifest}" 2>/dev/null || echo "unknown")
    if [[ "${status}" != "active" ]]; then
      continue
    fi

    local transition_end=$(jq -r '.transition_end' "${manifest}" 2>/dev/null)
    if [[ -z "${transition_end}" || "${transition_end}" == "null" ]]; then
      continue
    fi

    local end_epoch=$(date -d "${transition_end}" +%s 2>/dev/null || date -j -f "%Y-%m-%dT%H:%M:%SZ" "${transition_end}" +%s 2>/dev/null)
    if [[ -z "${end_epoch}" ]]; then
      continue
    fi

    if [[ ${NOW} -gt ${end_epoch} ]]; then
      local rot_id=$(jq -r '.rotation_id' "${manifest}")
      local backup_path=$(jq -r '.backup_path' "${manifest}")

      if [[ "${DRY_RUN}" == "true" ]]; then
        info "[DRY RUN] Would remove expired backup: ${backup_path}"
        info "[DRY RUN] Would update manifest ${rot_id} status to 'cleaned'"
        continue
      fi

      # Remove backup file
      if [[ -f "${backup_path}" ]]; then
        rm -f "${backup_path}"
        info "Removed expired backup: ${backup_path}"
      fi

      # Update manifest
      local temp_manifest=$(mktemp)
      jq '.status = "cleaned"' "${manifest}" > "${temp_manifest}"
      mv "${temp_manifest}" "${manifest}"

      cleaned=$((cleaned + 1))
    fi
  done

  if [[ ${cleaned} -eq 0 ]]; then
    info "Nenhuma chave expirada para limpar"
  else
    success "Limpeza concluída: ${cleaned} backup(s) expirado(s) removido(s)"
  fi
}

# COMMAND: Notify tenants
cmd_notify_tenants() {
  if [[ -z "${TENANT_WEBHOOK_URL}" ]]; then
    error "Tenant webhook URL required. Use --tenant-webhook-url <url>"
    exit 1
  fi

  info "Enviando notificação de rotação para todos os tenants..."

  # Notify for each active rotation
  for manifest in "${KEY_ROTATION_DIR}"/*.manifest.json; do
    [[ -f "${manifest}" ]] || continue

    local status=$(jq -r '.status' "${manifest}" 2>/dev/null || echo "unknown")
    if [[ "${status}" != "active" ]]; then
      continue
    fi

    local rot_id=$(jq -r '.rotation_id' "${manifest}")
    local key_type=$(jq -r '.key_type' "${manifest}")

    notify_tenants_webhook "${rot_id}" "${key_type}" "${TENANT_WEBHOOK_URL}"
  done

  success "Notificações enviadas"
}

# Main execution
case "${COMMAND}" in
  list)
    cmd_list
    ;;
  rotate-data-node)
    cmd_rotate_data_node
    ;;
  rotate-back-node)
    cmd_rotate_back_node
    ;;
  rotate-tenant-credentials)
    cmd_rotate_tenant_credentials
    ;;
  rotate-jwt-secret)
    cmd_rotate_jwt_secret
    ;;
  rotate-all)
    cmd_rotate_all
    ;;
  rollback)
    cmd_rollback
    ;;
  cleanup)
    cmd_cleanup
    ;;
  notify-tenants)
    cmd_notify_tenants
    ;;
  *)
    error "Unknown command: ${COMMAND}"
    usage
    ;;
esac