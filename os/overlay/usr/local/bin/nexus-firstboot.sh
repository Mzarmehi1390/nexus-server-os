#!/bin/bash
# NEXUS first-boot setup. Logs steps to console so boot verification can
# diagnose failures. Non-critical steps never abort the setup.
set -u
LOG=/var/log/nexus/firstboot.log
mkdir -p /var/log/nexus 2>/dev/null || true
: > "$LOG" 2>/dev/null || true

say() {
  echo "$*" | tee -a "$LOG" >/dev/null 2>&1 || true
  echo "$*"
}

run_optional() {
  local desc="$1"; shift
  if ! "$@" >>"$LOG" 2>&1; then
    say "NEXUS-FIRSTBOOT WARN: ${desc} failed"
  fi
}

say "NEXUS-FIRSTBOOT start"

# Service users (least privilege)
if ! id -u nexus-agent >/dev/null 2>&1; then
  useradd --system --home /opt/nexus/agent --shell /usr/sbin/nologin nexus-agent >>"$LOG" 2>&1 || say "NEXUS-FIRSTBOOT WARN: useradd nexus-agent failed"
fi
if ! id -u nexus >/dev/null 2>&1; then
  useradd --system --home /var/lib/nexus --shell /usr/sbin/nologin nexus >>"$LOG" 2>&1 || say "NEXUS-FIRSTBOOT WARN: useradd nexus failed"
fi
mkdir -p /var/lib/nexus /var/log/nexus /var/backups/nexus /srv /var/www/certbot /etc/nexus/tls
chown -R nexus:nexus /var/lib/nexus /var/backups/nexus /var/log/nexus /srv /var/www/certbot 2>/dev/null || true
chmod 0440 /etc/sudoers.d/nexus /etc/sudoers.d/nexus-agent 2>/dev/null || true

# Secrets (required for API, agent and database).
if ! /usr/local/bin/nexus-secrets.sh >>"$LOG" 2>&1; then
  say "NEXUS-FIRSTBOOT ERROR: nexus-secrets.sh failed"
fi
if [ -f /etc/nexus/secrets.env ]; then
  # shellcheck disable=SC1091
  . /etc/nexus/secrets.env
fi
DB_PASSWORD="${DB_PASSWORD:-}"

# Critical path: database, TLS, nginx, API and agent. Nothing optional runs
# before this so slow/emulated machines come up within the boot budget.
say "NEXUS-FIRSTBOOT postgresql"
run_optional "postgresql start" systemctl enable --now postgresql
for _ in $(seq 1 30); do
  if sudo -u postgres psql -tAc "SELECT 1" >/dev/null 2>&1; then break; fi
  sleep 1
done
if [ -z "$DB_PASSWORD" ]; then
  say "NEXUS-FIRSTBOOT ERROR: DB_PASSWORD missing, skipping database setup"
else
  if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='nexus'" 2>>"$LOG" | grep -q 1; then
    run_optional "create role nexus" sudo -u postgres psql -c "CREATE ROLE nexus LOGIN PASSWORD '$DB_PASSWORD'"
  fi
  if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='nexus'" 2>>"$LOG" | grep -q 1; then
    run_optional "create database nexus" sudo -u postgres createdb -O nexus nexus
  fi
fi

# TLS cert (self-signed if missing)
say "NEXUS-FIRSTBOOT tls"
run_optional "nexus-tls.sh" /usr/local/bin/nexus-tls.sh self-signed nexus-server

# nginx site
say "NEXUS-FIRSTBOOT nginx"
ln -sf /etc/nginx/sites-available/nexus.conf /etc/nginx/sites-enabled/nexus.conf 2>/dev/null || true
rm -f /etc/nginx/sites-enabled/default 2>/dev/null || true
nginx -t >>"$LOG" 2>&1 || say "NEXUS-FIRSTBOOT WARN: nginx -t failed"
run_optional "nginx" systemctl enable --now nginx
run_optional "nginx reload" systemctl reload nginx

# Start API and agent after secrets, DB and TLS are ready.
say "NEXUS-FIRSTBOOT nexus-api and nexus-agent"
run_optional "nexus-api" systemctl enable --now nexus-api
run_optional "nexus-agent" systemctl enable --now nexus-agent

# Mark the critical setup as done so the smoke test can proceed even while
# optional services are still starting.
touch /var/lib/nexus/.firstboot-done
say "NEXUS-FIRSTBOOT done"

# Optional system services: enable and start without blocking firstboot.
say "NEXUS-FIRSTBOOT optional services"
run_optional "ssh" systemctl enable --now --no-block ssh
run_optional "docker" systemctl enable --now --no-block docker
run_optional "containerd" systemctl enable --now --no-block containerd
run_optional "cockpit.socket" systemctl enable --now --no-block cockpit.socket
run_optional "smbd" systemctl enable --now --no-block smbd
run_optional "nfs-server" systemctl enable --now --no-block nfs-server
run_optional "avahi-daemon" systemctl enable --now --no-block avahi-daemon
run_optional "nexus-update.timer" systemctl enable --now --no-block nexus-update.timer
run_optional "nexus-backup.timer" systemctl enable --now --no-block nexus-backup.timer
run_optional "nexus-tls-renew.timer" systemctl enable --now --no-block nexus-tls-renew.timer

# Firewall (best effort)
say "NEXUS-FIRSTBOOT firewall"
run_optional "ufw reset" ufw --force reset
run_optional "ufw default deny" ufw default deny incoming
run_optional "ufw default allow" ufw default allow outgoing
run_optional "ufw allow 22" ufw allow 22/tcp
run_optional "ufw allow 80" ufw allow 80/tcp
run_optional "ufw allow 443" ufw allow 443/tcp
run_optional "ufw enable" ufw --force enable

say "NEXUS-FIRSTBOOT complete"
