#!/bin/bash
# NEXUS first-boot setup
set -e
# Dedicated agent user (least privilege)
if ! id -u nexus-agent >/dev/null 2>&1; then
  useradd --system --home /opt/nexus/agent --shell /usr/sbin/nologin nexus-agent
fi
chown -R nexus-agent:nexus-agent /opt/nexus/agent /var/log/nexus 2>/dev/null || true
chmod 0440 /etc/sudoers.d/nexus-agent 2>/dev/null || true
mkdir -p /var/log/nexus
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
