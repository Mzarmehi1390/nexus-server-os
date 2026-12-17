#!/bin/bash
# NEXUS first-boot setup
set -e
mkdir -p /var/log/nexus
# Enable services
systemctl enable --now ssh
systemctl enable --now docker || true
systemctl enable --now nexus-agent
# TLS cert (self-signed if missing)
mkdir -p /etc/nexus/tls
if [ ! -f /etc/nexus/tls/server.crt ]; then
  openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
    -keyout /etc/nexus/tls/server.key -out /etc/nexus/tls/server.crt \
    -subj "/CN=nexus-server" 2>/dev/null || true
fi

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
