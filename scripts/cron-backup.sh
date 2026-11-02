#!/usr/bin/env bash
# ==============================================================================
# cron-backup.sh — Wrapper para execução via cron do backup/drill
#
# ADICIONAR AO CRONTAB:
#   # Backup diário às 03:00
#   0 3 * * * /opt/alexgrid/scripts/cron-backup.sh backup >> /var/log/alexgrid-backup.log 2>&1
#
#   # Drill semanal aos domingos às 04:00
#   0 4 * * 0 /opt/alexgrid/scripts/cron-backup.sh drill >> /var/log/alexgrid-drill.log 2>&1
#
#   # Limpeza mensal (dia 1 às 05:00)
#   0 5 1 * * /opt/alexgrid/scripts/cron-backup.sh cleanup >> /var/log/alexgrid-cleanup.log 2>&1
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

# Carrega .env
if [[ -f "${ROOT_DIR}/data-node/.env" ]]; then
  # shellcheck disable=SC1090
  source "${ROOT_DIR}/data-node/.env"
elif [[ -f "${ROOT_DIR}/back-node/.env" ]]; then
  # shellcheck disable=SC1090
  source "${ROOT_DIR}/back-node/.env"
fi

export BACKUP_DIR="${BACKUP_DIR:-${ROOT_DIR}/backups}"
export RETENTION_DAYS="${RETENTION_DAYS:-30}"

case "${1:-backup}" in
  backup)
    echo "[$(date -Iseconds)] Iniciando backup automático..."
    "${SCRIPT_DIR}/backup.sh"
    ;;
  drill)
    echo "[$(date -Iseconds)] Iniciando drill de restore..."
    "${SCRIPT_DIR}/restore.sh" --drill
    ;;
  cleanup)
    echo "[$(date -Iseconds)] Iniciando limpeza de backups antigos..."
    "${SCRIPT_DIR}/backup.sh" --cleanup
    ;;
  *)
    echo "Uso: $0 {backup|drill|cleanup}"
    exit 1
    ;;
esac

echo "[$(date -Iseconds)] Concluído."