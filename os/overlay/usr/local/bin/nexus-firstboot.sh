#!/bin/bash
# NEXUS first-boot setup
set -e
# Service users (least privilege)
if ! id -u nexus-agent >/dev/null 2>&1; then
  useradd --system --home /opt/nexus/agent --shell /usr/sbin/nologin nexus-agent
fi
if ! id -u nexus >/dev/null 2>&1; then
  useradd --system --home /var/lib/nexus --shell /usr/sbin/nologin nexus
fi
mkdir -p /var/lib/nexus /var/log/nexus /var/backups/nexus /srv /var/www/certbot /etc/nexus/tls
chown -R nexus:nexus /var/lib/nexus /var/backups/nexus /var/log/nexus /srv /var/www/certbot
chown -R nexus-agent:nexus-agent /opt/nexus/agent /var/log/nexus 2>/dev/null || true
chmod 0440 /etc/sudoers.d/nexus /etc/sudoers.d/nexus-agent 2>/dev/null || true

# Secrets (idempotent)
/usr/local/bin/nexus-secrets.sh
# shellcheck disable=SC1091
. /etc/nexus/secrets.env

# Database role and database
systemctl enable --now postgresql || true
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='nexus'" | grep -q 1; then
  sudo -u postgres psql -c "CREATE ROLE nexus LOGIN PASSWORD '$DB_PASSWORD'"
fi
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='nexus'" | grep -q 1; then
  sudo -u postgres createdb -O nexus nexus
fi

# Enable services
systemctl enable --now ssh
systemctl enable --now docker || true
systemctl enable --now containerd || true
systemctl enable --now cockpit.socket || true
systemctl enable --now smbd || true
systemctl enable --now nfs-server || true
systemctl enable --now avahi-daemon || true
systemctl enable --now nexus-agent
systemctl enable --now nexus-update.timer
systemctl enable --now nexus-backup.timer
systemctl enable --now nexus-tls-renew.timer

# TLS cert (self-signed if missing)
[ -f /etc/nexus/tls/server.crt ] || /usr/local/bin/nexus-tls.sh self-signed nexus-server

# nginx site
ln -sf /etc/nginx/sites-available/nexus.conf /etc/nginx/sites-enabled/nexus.conf
rm -f /etc/nginx/sites-enabled/default
nginx -t || true
systemctl enable --now nginx
systemctl reload nginx || true

# Start API after DB and secrets are ready
systemctl enable --now nexus-api

# Firewall
ufw --force reset
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
# mark done
touch /var/lib/nexus/.firstboot-done
