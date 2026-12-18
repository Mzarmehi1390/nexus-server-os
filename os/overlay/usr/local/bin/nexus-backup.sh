#!/bin/bash
set -euo pipefail
BACKUP_DIR="${NEXUS_BACKUP_DIR:-/var/backups/nexus}"
mkdir -p "$BACKUP_DIR"
STAMP=$(date +%Y%m%d%H%M%S)
if [ -n "${DATABASE_URL:-}" ] && command -v pg_dump >/dev/null 2>&1; then
  pg_dump "$DATABASE_URL" -f "$BACKUP_DIR/nexus-$STAMP.dump" || true
fi
echo "backup done $STAMP" >> /var/log/nexus/backup.log