#!/bin/bash
set -euo pipefail
MODE="${1:-self-signed}"
DOMAIN="${2:-}"
EMAIL="${3:-}"
CERT_DIR=/etc/nexus/tls
mkdir -p "$CERT_DIR"

case "$MODE" in
  self-signed)
    if [ ! -f "$CERT_DIR/server.crt" ]; then
      openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
        -keyout "$CERT_DIR/server.key" -out "$CERT_DIR/server.crt" \
        -subj "/CN=${DOMAIN:-nexus-server}" 2>/dev/null
    fi
    echo "self-signed ready"
    ;;
  letsencrypt)
    if [ -z "$DOMAIN" ] || [ -z "$EMAIL" ]; then
      echo "domain and email required" >&2; exit 1
    fi
    if ! command -v certbot >/dev/null 2>&1; then
      echo "certbot not installed" >&2; exit 1
    fi
    certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" --redirect || \
      { echo "certbot failed, falling back to self-signed"; exec "$0" self-signed "$DOMAIN"; }
    ln -sf "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" "$CERT_DIR/server.crt"
    ln -sf "/etc/letsencrypt/live/$DOMAIN/privkey.pem" "$CERT_DIR/server.key"
    # renewal hook
    mkdir -p /etc/letsencrypt/renewal-hooks/deploy
    cat > /etc/letsencrypt/renewal-hooks/deploy/nexus-reload.sh <<'HOOK'
#!/bin/bash
systemctl reload nginx || true
HOOK
    chmod +x /etc/letsencrypt/renewal-hooks/deploy/nexus-reload.sh
    echo "letsencrypt ready"
    ;;
  custom)
    # expects CERT_FILE and KEY_FILE env
    if [ -z "${CERT_FILE:-}" ] || [ -z "${KEY_FILE:-}" ]; then
      echo "CERT_FILE and KEY_FILE required" >&2; exit 1
    fi
    cp "$CERT_FILE" "$CERT_DIR/server.crt"
    cp "$KEY_FILE" "$CERT_DIR/server.key"
    chmod 600 "$CERT_DIR/server.key"
    echo "custom cert installed"
    ;;
  *)
    echo "unknown mode: $MODE" >&2; exit 1
    ;;
esac
systemctl reload nginx 2>/dev/null || true