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
LB_BOOTSTRAP_INCLUDE="gnupg" lb config \
  --mode ubuntu \
  --distribution noble \
  --architecture "$LB_ARCH" \
  --archive-areas "main restricted universe multiverse" \
  --bootappend-live "boot=live components quiet" \
  --syslinux-theme live-build \
  --initramfs live-boot \
  --initsystem systemd \
  --binary-images iso \
  --iso-volume "NEXUS-SERVER-OS"

# Provide real (dereferenced) isolinux bootloaders so live-build's chroot
# copy step does not fail on dangling symlinks from the host package.
mkdir -p config/bootloaders/isolinux
if [ -d /usr/share/live/build/bootloaders/isolinux ]; then
  cp -aL /usr/share/live/build/bootloaders/isolinux/. config/bootloaders/isolinux/ 2>/dev/null || true
fi
for f in isolinux.bin vesamenu.c32; do
  if [ ! -f "config/bootloaders/isolinux/$f" ]; then
    src="$(find /usr -type f -name "$f" 2>/dev/null | head -1)"
    if [ -n "$src" ]; then cp -L "$src" "config/bootloaders/isolinux/$f"; fi
  fi
done
# Keep live-build's live-boot template (live.cfg.in) so the binary stage
# can generate live.cfg; initramfs is live-boot so kernel lands in binary/live.
# Drop splash.svg.in to avoid requiring rsvg/librsvg2-bin at build time.
rm -f config/bootloaders/isolinux/splash.svg.in

# Work around runners lacking /usr/bin/rsvg (librsvg2-bin old binary name).
if [ -f /usr/lib/live/build/lb_binary_syslinux ]; then
  sed -i 's|if \[ ! -e /usr/bin/rsvg \]|if [ ! -e /usr/bin/rsvg ] \&\& false|' /usr/lib/live/build/lb_binary_syslinux
fi

# Package lists (pinned via versions.lock when available)
mkdir -p config/package-lists
cp "$ROOT/os/packages/common.list.chroot" config/package-lists/ 2>/dev/null || true
cp "$ROOT/os/packages/server.list.chroot" config/package-lists/ 2>/dev/null || true
if [ -f "$ROOT/os/packages/versions.lock" ]; then
  cp "$ROOT/os/packages/versions.lock" config/package-lists/ 2>/dev/null || true
fi

# Work around Ubuntu noble lacking gfxboot-theme-ubuntu:
# Build a dummy .deb package and install it via a chroot hook so live-build's
# Check_package sees it as installed and the empty bootlogo.tar.gz exists.
TMPD="$(mktemp -d)"
mkdir -p config/includes.chroot/tmp
mkdir -p "$TMPD/gt/DEBIAN" "$TMPD/gt/usr/share/gfxboot-theme-ubuntu"
cat > "$TMPD/gt/DEBIAN/control" <<EOF
Package: gfxboot-theme-ubuntu
Version: 1.0
Section: misc
Priority: optional
Architecture: all
Maintainer: NEXUS <dev@nexus>
Description: Dummy gfxboot theme (noble workaround)
EOF
# Provide an empty-but-valid gfxboot bootlogo cpio so the binary stage's cpio unpack succeeds.
( cd "$TMPD" && printf '' | cpio -o -H newc > "$TMPD/bootlogo" 2>/dev/null; mkdir -p "$TMPD/gt/usr/share/gfxboot-theme-ubuntu"; tar czf "$TMPD/gt/usr/share/gfxboot-theme-ubuntu/bootlogo.tar.gz" -C "$TMPD" bootlogo )
dpkg-deb --build "$TMPD/gt" "config/includes.chroot/tmp/gfxboot-theme-ubuntu_1.0_all.deb" >/dev/null
rm -rf "$TMPD"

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
mkdir -p config/hooks
cat > config/hooks/98-dummy-packages.chroot <<'HOOK'
#!/bin/bash
set -e
dpkg -i /tmp/gfxboot-theme-ubuntu_*.deb || true
rm -f /tmp/gfxboot-theme-ubuntu_*.deb
HOOK
chmod +x config/hooks/98-dummy-packages.chroot
if [ -d "$ROOT/build/iso/hooks" ]; then
  cp "$ROOT/build/iso/hooks/"* config/hooks/ 2>/dev/null || true
fi

lb build

ISO=$(ls *.iso 2>/dev/null | head -1)
if [ -n "$ISO" ]; then
  mv "$ISO" "$OUT/nexus-server-os-${VERSION}-${LB_ARCH}.iso"
  echo "Built: $OUT/nexus-server-os-${VERSION}-${LB_ARCH}.iso"
fi