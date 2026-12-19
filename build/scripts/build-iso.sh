#!/usr/bin/env bash
# Build NEXUS SERVER OS ISO for a given architecture.
# Usage: build-iso.sh [x86_64|arm64]
set -euo pipefail

export SOURCE_DATE_EPOCH="${SOURCE_DATE_EPOCH:-$(date +%s)}"

ARCH="${1:-x86_64}"
case "$ARCH" in
  x86_64) LB_ARCH="amd64"; NODE_ARCH="x64" ;;
  arm64)  LB_ARCH="arm64"; NODE_ARCH="arm64" ;;
  *) echo "Unsupported arch: $ARCH" >&2; exit 1 ;;
esac

NODE_VERSION="${NODE_VERSION:-20.19.0}"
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
  --bootappend-live "boot=live components quiet console=tty0 console=ttyS0,115200" \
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
for f in isolinux.bin vesamenu.c32 menu.c32 ldlinux.c32 libcom32.c32 libutil.c32; do
  if [ ! -s "config/bootloaders/isolinux/$f" ]; then
    src=""
    for d in /usr/lib/syslinux/modules/bios /usr/lib/syslinux/bios /usr/lib/ISOLINUX /usr/share/syslinux; do
      if [ -f "$d/$f" ]; then src="$d/$f"; break; fi
    done
    if [ -z "$src" ]; then src="$(find /usr -type f -name "$f" 2>/dev/null | head -1)"; fi
    if [ -n "$src" ]; then cp -L "$src" "config/bootloaders/isolinux/$f"; fi
  fi
done
if [ ! -s config/bootloaders/isolinux/ldlinux.c32 ]; then
  echo "ERROR: ldlinux.c32 not found; ISOLINUX will fail to boot" >&2
  exit 1
fi
rm -f config/bootloaders/isolinux/splash.svg.in

# Auto-boot the ISOLINUX menu and mirror it to the serial console so headless
# QEMU boots do not wait forever for a key press.
cat > config/bootloaders/isolinux/isolinux.cfg <<'CFG'
serial 0 115200
console 0
include menu.cfg
default vesamenu.c32
prompt 0
timeout 50
CFG

# Work around runners lacking /usr/bin/rsvg (librsvg2-bin old binary name).
if [ -f /usr/lib/live/build/lb_binary_syslinux ]; then
  sed -i 's|if \[ ! -e /usr/bin/rsvg \]|if [ ! -e /usr/bin/rsvg ] \&\& false|' /usr/lib/live/build/lb_binary_syslinux
fi

# Package lists: server profile plus the XFCE desktop profile.
mkdir -p config/package-lists
for list in common server desktop; do
  if [ -f "$ROOT/os/packages/$list.list.chroot" ]; then
    cp "$ROOT/os/packages/$list.list.chroot" config/package-lists/
  fi
done
if [ -f "$ROOT/os/packages/versions.lock" ]; then
  cp "$ROOT/os/packages/versions.lock" config/package-lists/ 2>/dev/null || true
fi

# Work around Ubuntu noble lacking gfxboot-theme-ubuntu.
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
( cd "$TMPD" && printf '' | cpio -o -H newc > "$TMPD/bootlogo" 2>/dev/null; mkdir -p "$TMPD/gt/usr/share/gfxboot-theme-ubuntu"; tar czf "$TMPD/gt/usr/share/gfxboot-theme-ubuntu/bootlogo.tar.gz" -C "$TMPD" bootlogo )
dpkg-deb --build "$TMPD/gt" "config/includes.chroot/tmp/gfxboot-theme-ubuntu_1.0_all.deb" >/dev/null
rm -rf "$TMPD"

# Node.js 20 runtime (verified with SHASUMS256.txt).
NODE_TMP="$(mktemp -d)"
NODE_FILE="node-v${NODE_VERSION}-linux-${NODE_ARCH}.tar.xz"
curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt" -o "$NODE_TMP/SHASUMS256.txt"
curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/${NODE_FILE}" -o "$NODE_TMP/$NODE_FILE"
( cd "$NODE_TMP" && grep " ${NODE_FILE}\$" SHASUMS256.txt | sha256sum -c - )
tar -xJf "$NODE_TMP/$NODE_FILE" -C "$NODE_TMP"
mkdir -p config/includes.chroot/usr/local/bin
cp "$NODE_TMP/node-v${NODE_VERSION}-linux-${NODE_ARCH}/bin/node" config/includes.chroot/usr/local/bin/node
chmod 755 config/includes.chroot/usr/local/bin/node
rm -rf "$NODE_TMP"

# Build web dashboard and install runtime dependencies.
if [ -d "$ROOT/web" ]; then
  (cd "$ROOT/web" && npm ci --no-audit --no-fund && npm run build)
  mkdir -p config/includes.chroot/var/www/nexus
  cp -a "$ROOT/web/dist/." config/includes.chroot/var/www/nexus/
fi
if [ -d "$ROOT/api" ]; then
  (cd "$ROOT/api" && npm ci --omit=dev --no-audit --no-fund)
  mkdir -p config/includes.chroot/opt/nexus/api
  cp -a "$ROOT/api/src" "$ROOT/api/package.json" "$ROOT/api/package-lock.json" "$ROOT/api/node_modules" config/includes.chroot/opt/nexus/api/
fi
if [ -d "$ROOT/agent" ]; then
  (cd "$ROOT/agent" && npm ci --omit=dev --no-audit --no-fund)
  mkdir -p config/includes.chroot/opt/nexus/agent
  cp -a "$ROOT/agent/src" "$ROOT/agent/package.json" "$ROOT/agent/package-lock.json" "$ROOT/agent/node_modules" config/includes.chroot/opt/nexus/agent/
fi

# Overlay
if [ -d "$ROOT/os/overlay" ]; then
  mkdir -p config/includes.chroot
  cp -a "$ROOT/os/overlay/." config/includes.chroot/
fi
chmod +x config/includes.chroot/usr/local/bin/*.sh 2>/dev/null || true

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
  chmod +x config/hooks/* 2>/dev/null || true
fi

lb build

ISO=$(ls *.iso 2>/dev/null | head -1)
if [ -n "$ISO" ]; then
  mv "$ISO" "$OUT/nexus-server-os-${VERSION}-${LB_ARCH}.iso"
  echo "Built: $OUT/nexus-server-os-${VERSION}-${LB_ARCH}.iso"
fi
