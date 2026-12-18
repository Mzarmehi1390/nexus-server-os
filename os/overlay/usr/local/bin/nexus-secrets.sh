#!/bin/bash
set -euo pipefail
SECRET_DIR=/etc/nexus
mkdir -p "$SECRET_DIR"
ENV_FILE="$SECRET_DIR/secrets.env"
if [ -f "$ENV_FILE" ]; then
  exit 0
fi
umask 077
JWT_SECRET=$(openssl rand -hex 32)
AGENT_SECRET=$(openssl rand -hex 32)
DB_PASSWORD=$(openssl rand -hex 24)
cat > "$ENV_FILE" <<EOF
JWT_SECRET=$JWT_SECRET
NEXUS_AGENT_SECRET=$AGENT_SECRET
DB_PASSWORD=$DB_PASSWORD
DATABASE_URL=postgres://nexus:$DB_PASSWORD@127.0.0.1:5432/nexus
NEXUS_BACKUP_DIR=/var/backups/nexus
EOF
chmod 600 "$ENV_FILE"
echo "generated secrets"
