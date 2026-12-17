#!/usr/bin/env bash
# Build NEXUS SERVER OS ISO for a given architecture.
# Usage: build-iso.sh [x86_64|arm64]
set -euo pipefail

export SOURCE_DATE_EPOCH="${SOURCE_DATE_EPOCH:-$(date +%s)}"

ARCH="${1:-x86_64}"
case "$ARCH" in
  x86_64) LB_ARCH="amd64" ;;
  arm64)  LB_ARCH="arm64" ;;
  *) echo "Unsupported arch: $ARCH" >&2; exit 1 ;;
esac

VERSION="${NEXUS_VERSION:-0.1.0}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$ROOT/build/work/iso-$LB_ARCH"
OUT="$ROOT/build/out"
mkdir -p "$WORK" "$OUT"

command -v lb >/dev/null 2>&1 || { echo "live-build (lb) not found. Install live-build." >&2; exit 1; }

cd "$WORK"
rm -rf config
lb config \
  --mode ubuntu \
  --distribution noble \
  --architecture "$LB_ARCH" \
  --archive-areas "main restricted universe multiverse" \
  --bootappend-live "boot=live components quiet" \
  --syslinux-theme ubuntu \
  --iso-volume "NEXUS-SERVER-OS"

# Package lists (pinned via versions.lock when available)
mkdir -p config/package-lists
cp "$ROOT/os/packages/common.list.chroot" config/package-lists/ 2>/dev/null || true
cp "$ROOT/os/packages/server.list.chroot" config/package-lists/ 2>/dev/null || true
if [ -f "$ROOT/os/packages/versions.lock" ]; then
  cp "$ROOT/os/packages/versions.lock" config/package-lists/ 2>/dev/null || true
fi

# Build web dashboard
if [ -d "$ROOT/web" ]; then
  (cd "$ROOT/web" && npm ci && npm run build)
  mkdir -p config/includes.chroot/var/www/nexus
  cp -a "$ROOT/web/dist/." config/includes.chroot/var/www/nexus/
fi

# Bundle API
if [ -d "$ROOT/api" ]; then
  mkdir -p config/includes.chroot/opt/nexus/api
  cp -a "$ROOT/api/src" config/includes.chroot/opt/nexus/api/
  cp "$ROOT/api/package.json" config/includes.chroot/opt/nexus/api/
fi

# Overlay
if [ -d "$ROOT/os/overlay" ]; then
  mkdir -p config/includes.chroot
  cp -a "$ROOT/os/overlay/." config/includes.chroot/
fi

# Hooks
if [ -d "$ROOT/build/iso/hooks" ]; then
  mkdir -p config/hooks/normal
  cp "$ROOT/build/iso/hooks/"* config/hooks/normal/ 2>/dev/null || true
fi

# Ubuntu noble lacks gfxboot-theme-ubuntu; provide an empty bootlogo tarball so
# live-build's ubuntu-mode Check_package skips the unavailable package.
mkdir -p config/includes.chroot/usr/share/gfxboot-theme-ubuntu
tar czf config/includes.chroot/usr/share/gfxboot-theme-ubuntu/bootlogo.tar.gz -T /dev/null

lb build

ISO=$(ls *.iso 2>/dev/null | head -1)
if [ -n "$ISO" ]; then
  mv "$ISO" "$OUT/nexus-server-os-${VERSION}-${LB_ARCH}.iso"
  echo "Built: $OUT/nexus-server-os-${VERSION}-${LB_ARCH}.iso"
fi
