#!/usr/bin/env bash
# Manual PostgreSQL + Uploads backup & point-in-time restore for SWK OS on AWS.
# Usage:
#   ./deploy/aws/backup-and-restore.sh backup
#   ./deploy/aws/backup-and-restore.sh restore /path/to/swkos-db-YYYY-MM-DD_HHMM.sql.gz
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"
CMD="${1:-backup}"

if [ ! -f .env ]; then
  echo "Missing $SCRIPT_DIR/.env"
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

case "$CMD" in
  backup)
    TS="$(date +%F_%H%M)"
    mkdir -p backups
    echo "==> Dumping PostgreSQL database..."
    docker compose exec -T backup sh -c '
      if [ -n "$PG_CA_CERT_FILE" ] && [ -f "$PG_CA_CERT_FILE" ]; then
        export PGSSLROOTCERT="$PG_CA_CERT_FILE"
        export PGSSLMODE=verify-full
      fi
      pg_dump "$DATABASE_URL" --no-owner --no-privileges | gzip
    ' > "backups/swkos-db-${TS}.sql.gz"
    echo "==> Archiving /data/uploads..."
    docker compose exec -T backup tar czf - -C /data uploads > "backups/swkos-uploads-${TS}.tar.gz"
    if [ -n "${BACKUP_S3_BUCKET:-}" ] && command -v aws >/dev/null 2>&1; then
      echo "==> Uploading to s3://${BACKUP_S3_BUCKET}/..."
      aws s3 cp "backups/swkos-db-${TS}.sql.gz" "s3://${BACKUP_S3_BUCKET}/db/swkos-db-${TS}.sql.gz" --storage-class STANDARD_IA
      aws s3 cp "backups/swkos-uploads-${TS}.tar.gz" "s3://${BACKUP_S3_BUCKET}/uploads/swkos-uploads-${TS}.tar.gz" --storage-class STANDARD_IA
    fi
    echo "✅ Backup complete: backups/swkos-db-${TS}.sql.gz and backups/swkos-uploads-${TS}.tar.gz"
    ;;

  restore)
    DUMP_FILE="${2:-}"
    if [ -z "$DUMP_FILE" ] || [ ! -f "$DUMP_FILE" ]; then
      echo "Usage: $0 restore <path-to-swkos-db-*.sql.gz>"
      exit 1
    fi
    echo "WARNING: Restoring $DUMP_FILE into DATABASE_URL. Stopping swkos app during restore..."
    docker compose stop swkos
    gunzip -c "$DUMP_FILE" | docker compose exec -T backup sh -c '
      if [ -n "$PG_CA_CERT_FILE" ] && [ -f "$PG_CA_CERT_FILE" ]; then
        export PGSSLROOTCERT="$PG_CA_CERT_FILE"
        export PGSSLMODE=verify-full
      fi
      psql "$DATABASE_URL" -v ON_ERROR_STOP=1
    '
    docker compose start swkos
    echo "✅ Restore complete and swkos restarted."
    ;;

  *)
    echo "Unknown command: $CMD (use 'backup' or 'restore <file.sql.gz>')"
    exit 1
    ;;
esac
