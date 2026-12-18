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
cat > "$ENV_FILE" <<EOF
JWT_SECRET=$JWT_SECRET
NEXUS_AGENT_SECRET=$AGENT_SECRET
EOF
chmod 600 "$ENV_FILE"
echo "generated secrets"