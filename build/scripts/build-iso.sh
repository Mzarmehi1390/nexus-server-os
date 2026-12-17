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
  --syslinux-theme ubuntu \
  --iso-volume "NEXUS-SERVER-OS"

# Package lists (pinned via versions.lock when available)
mkdir -p config/package-lists
cp "$ROOT/os/packages/common.list.chroot" config/package-lists/ 2>/dev/null || true
cp "$ROOT/os/packages/server.list.chroot" config/package-lists/ 2>/dev/null || true
if [ -f "$ROOT/os/packages/versions.lock" ]; then
  cp "$ROOT/os/packages/versions.lock" config/package-lists/ 2>/dev/null || true
fi

# Work around Ubuntu noble lacking syslinux-themes-ubuntu and gfxboot-theme-ubuntu:
# Build dummy .deb packages, ship them into the chroot via includes.chroot,
# and install them with a chroot hook (avoids live-build local-repo GPG signing).
TMPD="$(mktemp -d)"
mkdir -p config/includes.chroot/tmp
# syslinux-themes-ubuntu dummy
mkdir -p "$TMPD/st/DEBIAN" "$TMPD/st/usr/share/syslinux/themes/ubuntu/isolinux-live"
cat > "$TMPD/st/DEBIAN/control" <<EOF
Package: syslinux-themes-ubuntu
Version: 1.0
Section: misc
Priority: optional
Architecture: all
Maintainer: NEXUS <dev@nexus>
Description: Dummy syslinux theme (noble workaround)
EOF
ISOLINUX_BIN="$(find /usr -name isolinux.bin 2>/dev/null | head -1)"
VESAMENU="$(find /usr -name vesamenu.c32 2>/dev/null | head -1)"
if [ -n "$ISOLINUX_BIN" ]; then cp "$ISOLINUX_BIN" "$TMPD/st/usr/share/syslinux/themes/ubuntu/isolinux-live/"; fi
if [ -n "$VESAMENU" ]; then cp "$VESAMENU" "$TMPD/st/usr/share/syslinux/themes/ubuntu/isolinux-live/"; fi
# Also copy any other available bootloader files from live-build if present
for d in /usr/share/live/build/bootloaders/isolinux /usr/share/syslinux /usr/lib/syslinux/modules/bios /usr/lib/ISOLINUX; do
  if [ -d "$d" ]; then cp -a "$d"/. "$TMPD/st/usr/share/syslinux/themes/ubuntu/isolinux-live/" 2>/dev/null || true; fi
done
# Ensure live.cfg.in exists (fallback minimal template)
if [ ! -f "$TMPD/st/usr/share/syslinux/themes/ubuntu/isolinux-live/live.cfg.in" ]; then
  cat > "$TMPD/st/usr/share/syslinux/themes/ubuntu/isolinux-live/live.cfg.in" <<'EOF'
label live
  menu label ^Live
  kernel @KERNEL@
  append @LB_BOOTAPPEND_LIVE@ initrd=@INITRD@
EOF
fi
dpkg-deb --build "$TMPD/st" "config/includes.chroot/tmp/syslinux-themes-ubuntu_1.0_all.deb" >/dev/null

# gfxboot-theme-ubuntu dummy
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
tar czf "$TMPD/gt/usr/share/gfxboot-theme-ubuntu/bootlogo.tar.gz" -T /dev/null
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
# Dummy package install hook (must run before 99-nexus)
cat > config/hooks/98-dummy-packages.chroot <<'HOOK'
#!/bin/bash
set -e
dpkg -i /tmp/syslinux-themes-ubuntu_*.deb /tmp/gfxboot-theme-ubuntu_*.deb || true
rm -f /tmp/syslinux-themes-ubuntu_*.deb /tmp/gfxboot-theme-ubuntu_*.deb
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