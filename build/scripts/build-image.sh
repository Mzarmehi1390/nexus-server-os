#!/usr/bin/env bash
# Build a NEXUS SERVER OS raw disk image for x86_64 or arm64.
set -euo pipefail

ARCH="${1:-x86_64}"
case "$ARCH" in
  x86_64) DEB_ARCH="amd64"; NODE_ARCH="x64"; QEMU=""; GRUB_PKGS="grub-pc-bin grub-efi-amd64-bin shim-signed";;
  arm64)  DEB_ARCH="arm64"; NODE_ARCH="arm64"; QEMU=""; GRUB_PKGS="grub-efi-arm64-bin";;
  *) echo "Unsupported arch: $ARCH" >&2; exit 1 ;;
esac

NODE_VERSION="${NODE_VERSION:-20.19.0}"
VERSION="${NEXUS_VERSION:-0.1.0}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$ROOT/build/work/img-$DEB_ARCH"
OUT="$ROOT/build/out"
IMG="$OUT/nexus-server-os-${VERSION}-${DEB_ARCH}.img"
SIZE="${NEXUS_IMG_SIZE:-6G}"

mkdir -p "$WORK" "$OUT"

for c in debootstrap qemu-img parted mkfs.vfat mkfs.ext4 curl tar xz; do
  command -v "$c" >/dev/null 2>&1 || { echo "Missing tool: $c" >&2; exit 1; }
done

if [ -n "$QEMU" ]; then
  command -v "$QEMU" >/dev/null 2>&1 || { echo "Missing $QEMU" >&2; exit 1; }
fi

rm -f "$IMG"
qemu-img create -f raw "$IMG" "$SIZE"

LOOP=$(losetup -fP --show "$IMG")
MNT="$WORK/mnt"
cleanup() {
  set +e
  for d in "$MNT/dev/pts" "$MNT/dev" "$MNT/proc" "$MNT/sys" "$MNT/boot/efi" "$MNT"; do
    mountpoint -q "$d" && umount "$d"
  done
  [ -n "${LOOP:-}" ] && losetup -d "$LOOP"
  rm -rf "$MNT"
}
trap cleanup EXIT

parted -s "$LOOP" mklabel gpt
parted -s "$LOOP" mkpart ESP fat32 1MiB 513MiB
parted -s "$LOOP" set 1 esp on
parted -s "$LOOP" mkpart primary ext4 513MiB 100%

BOOT="${LOOP}p1"; ROOTP="${LOOP}p2"
mkfs.vfat -F32 "$BOOT"
mkfs.ext4 -F "$ROOTP"

mkdir -p "$MNT"
mount "$ROOTP" "$MNT"
mkdir -p "$MNT/boot/efi"
mount "$BOOT" "$MNT/boot/efi"

MIRROR="http://archive.ubuntu.com/ubuntu"
[ "$DEB_ARCH" = "arm64" ] && MIRROR="http://ports.ubuntu.com/ubuntu-ports"
debootstrap --arch="$DEB_ARCH" --components=main,restricted,universe,multiverse noble "$MNT" "$MIRROR"

# Mount pseudo filesystems for chroot package installation.
for d in dev proc sys; do mount --bind "/$d" "$MNT/$d"; done
if [ -d /dev/pts ]; then mount --bind /dev/pts "$MNT/dev/pts"; fi
cp /etc/resolv.conf "$MNT/etc/resolv.conf"

# Package lists: common, server and desktop profiles.
PKGS=""
for list in common server desktop; do
  f="$ROOT/os/packages/$list.list.chroot"
  if [ -f "$f" ]; then
    PKGS="$PKGS $(grep -vE '^\s*(#|$)' "$f" | tr '\n' ' ')"
  fi
done
# Filter arch-specific packages that do not exist on arm64.
if [ "$ARCH" = "arm64" ]; then
  PKGS=$(echo "$PKGS" | sed -e 's/grub-pc-bin//g' -e 's/grub-efi-amd64-bin//g' -e 's/shim-signed//g')
fi
chroot "$MNT" bash -c "apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends linux-generic initramfs-tools grub2-common grub-common $GRUB_PKGS systemd openssh-server $PKGS"

# Node.js 20 runtime (verified with SHASUMS256.txt).
NODE_TMP="$(mktemp -d)"
NODE_FILE="node-v${NODE_VERSION}-linux-${NODE_ARCH}.tar.xz"
curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt" -o "$NODE_TMP/SHASUMS256.txt"
curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/${NODE_FILE}" -o "$NODE_TMP/$NODE_FILE"
( cd "$NODE_TMP" && grep " ${NODE_FILE}\$" SHASUMS256.txt | sha256sum -c - )
tar -xJf "$NODE_TMP/$NODE_FILE" -C "$NODE_TMP"
mkdir -p "$MNT/usr/local/bin"
cp "$NODE_TMP/node-v${NODE_VERSION}-linux-${NODE_ARCH}/bin/node" "$MNT/usr/local/bin/node"
chmod 755 "$MNT/usr/local/bin/node"
rm -rf "$NODE_TMP"

# Web dashboard and Node runtime dependencies.
if [ -d "$ROOT/web" ]; then
  (cd "$ROOT/web" && npm ci --no-audit --no-fund && npm run build)
  mkdir -p "$MNT/var/www/nexus"
  cp -a "$ROOT/web/dist/." "$MNT/var/www/nexus/"
fi
if [ -d "$ROOT/api" ]; then
  (cd "$ROOT/api" && npm ci --omit=dev --no-audit --no-fund)
  mkdir -p "$MNT/opt/nexus/api"
  cp -a "$ROOT/api/src" "$ROOT/api/package.json" "$ROOT/api/package-lock.json" "$ROOT/api/node_modules" "$MNT/opt/nexus/api/"
fi
if [ -d "$ROOT/agent" ]; then
  (cd "$ROOT/agent" && npm ci --omit=dev --no-audit --no-fund)
  mkdir -p "$MNT/opt/nexus/agent"
  cp -a "$ROOT/agent/src" "$ROOT/agent/package.json" "$ROOT/agent/package-lock.json" "$ROOT/agent/node_modules" "$MNT/opt/nexus/agent/"
fi

# Overlay (does not remove copied node_modules).
if [ -d "$ROOT/os/overlay" ]; then
  cp -a "$ROOT/os/overlay/." "$MNT/"
fi
chmod +x "$MNT"/usr/local/bin/*.sh 2>/dev/null || true
chown -R root:root "$MNT/etc/sudoers.d" "$MNT/etc/systemd/system" "$MNT/usr/local/bin" 2>/dev/null || true

# First boot service, same as the ISO chroot hook.
cat > "$MNT/etc/systemd/system/nexus-firstboot.service" <<'UNIT'
[Unit]
Description=NEXUS first boot setup
ConditionPathExists=!/var/lib/nexus/.firstboot-done
After=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/bin/nexus-firstboot.sh
StandardOutput=journal+console
StandardError=journal+console
TimeoutStartSec=0
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
UNIT
chroot "$MNT" systemctl enable nexus-firstboot.service nexus-smoke-test.service || true
chmod 0440 "$MNT/etc/sudoers.d/nexus" "$MNT/etc/sudoers.d/nexus-agent" 2>/dev/null || true

# fstab
ROOT_UUID=$(blkid -s UUID -o value "$ROOTP")
BOOT_UUID=$(blkid -s UUID -o value "$BOOT")
cat <<EOF > "$MNT/etc/fstab"
UUID=$ROOT_UUID / ext4 errors=remount-ro 0 1
UUID=$BOOT_UUID /boot/efi vfat defaults 0 1
EOF

# Include disk/filesystem drivers in the initramfs for virtio/QEMU and bare metal.
mkdir -p "$MNT/etc/initramfs-tools"
printf '%s\n' virtio_blk virtio_pci virtio_mmio virtio_scsi sd_mod ext4 >> "$MNT/etc/initramfs-tools/modules"

# Serial console for headless/QEMU boot verification.
if [ "$ARCH" = "arm64" ]; then CONSOLE="console=ttyAMA0,115200"; else CONSOLE="console=ttyS0,115200"; fi
mkdir -p "$MNT/etc/default"
touch "$MNT/etc/default/grub"
if grep -q '^GRUB_CMDLINE_LINUX_DEFAULT=' "$MNT/etc/default/grub"; then
  sed -i "s|^GRUB_CMDLINE_LINUX_DEFAULT=.*|GRUB_CMDLINE_LINUX_DEFAULT=\"quiet $CONSOLE\"|" "$MNT/etc/default/grub"
else
  echo "GRUB_CMDLINE_LINUX_DEFAULT=\"quiet rootwait $CONSOLE\"" >> "$MNT/etc/default/grub"
fi
sed -i "s|^GRUB_CMDLINE_LINUX_DEFAULT=\"\(.*\)\"|GRUB_CMDLINE_LINUX_DEFAULT=\"\1 rootwait\"|" "$MNT/etc/default/grub" 2>/dev/null || true
grep -q '^GRUB_CMDLINE_LINUX=' "$MNT/etc/default/grub" || echo 'GRUB_CMDLINE_LINUX=""' >> "$MNT/etc/default/grub"
if [ "$ARCH" = "x86_64" ]; then
  grep -q '^GRUB_TERMINAL=' "$MNT/etc/default/grub" || echo 'GRUB_TERMINAL="console serial"' >> "$MNT/etc/default/grub"
  grep -q '^GRUB_SERIAL_COMMAND=' "$MNT/etc/default/grub" || echo 'GRUB_SERIAL_COMMAND="serial --unit=0 --speed=115200"' >> "$MNT/etc/default/grub"
fi

# Generate grub.cfg, then install GRUB for UEFI.
GRUBLOG="$OUT/build-debug-${ARCH}.log"
mkdir -p "$OUT" "$MNT/boot/grub"
{
  echo "== update-initramfs =="
  chroot "$MNT" update-initramfs -u -k all 2>&1 || true
  echo "== initrd =="
  ls -la "$MNT"/boot/initrd* 2>&1 || true
  echo "== update-grub =="
  chroot "$MNT" update-grub 2>&1 || true
  mkdir -p "$MNT/boot/efi/EFI"
  if [ "$ARCH" = "x86_64" ]; then
    echo "== grub-install x86_64-efi =="
    chroot "$MNT" grub-install --target=x86_64-efi --efi-directory=/boot/efi --bootloader-id=ubuntu --removable --no-nvram 2>&1 || true
    echo "== grub-install i386-pc =="
    chroot "$MNT" grub-install --target=i386-pc "$LOOP" 2>&1 || true
  else
    echo "== grub-install arm64-efi =="
    chroot "$MNT" grub-install --target=arm64-efi --efi-directory=/boot/efi --bootloader-id=ubuntu --removable --no-nvram 2>&1 || true
    if [ ! -f "$MNT/boot/efi/EFI/BOOT/BOOTAA64.EFI" ]; then
      echo "== grub-mkstandalone fallback =="
      mkdir -p "$MNT/boot/efi/EFI/BOOT"
      chroot "$MNT" grub-mkstandalone -O arm64-efi -o /boot/efi/EFI/BOOT/BOOTAA64.EFI "boot/grub/grub.cfg=/boot/grub/grub.cfg" 2>&1 || true
    fi
  fi
  echo "== ESP contents =="
  find "$MNT/boot/efi" -maxdepth 3 -ls 2>&1 || true
} | tee "$GRUBLOG"

if [ -n "${SUDO_USER:-}" ] && [ "${SUDO_USER:-}" != "root" ]; then
  chown -R "$SUDO_USER":"$(id -gn "$SUDO_USER")" "$OUT" 2>/dev/null || true
fi

echo "Built: $IMG"
