#!/usr/bin/env bash
# Build a NEXUS SERVER OS raw disk image for x86_64 or arm64.
# Requires: debootstrap, qemu-utils, (qemu-user-static for cross-arch), parted.
set -euo pipefail

ARCH="${1:-x86_64}"
case "$ARCH" in
  x86_64) DEB_ARCH="amd64"; QEMU="";;
  arm64)  DEB_ARCH="arm64"; QEMU="qemu-aarch64-static";;
  *) echo "Unsupported arch: $ARCH" >&2; exit 1 ;;
esac

VERSION="${NEXUS_VERSION:-0.1.0}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$ROOT/build/work/img-$DEB_ARCH"
OUT="$ROOT/build/out"
IMG="$OUT/nexus-server-os-${VERSION}-${DEB_ARCH}.img"
SIZE="${NEXUS_IMG_SIZE:-4G}"

mkdir -p "$WORK" "$OUT"

for c in debootstrap qemu-img parted; do
  command -v "$c" >/dev/null 2>&1 || { echo "Missing tool: $c" >&2; exit 1; }
done

# Cross-arch binfmt registration
if [ -n "$QEMU" ]; then
  command -v "$QEMU" >/dev/null 2>&1 || { echo "Missing $QEMU" >&2; exit 1; }
fi

# Create image
rm -f "$IMG"
qemu-img create -f raw "$IMG" "$SIZE"

# Partition (GPT, EFI + root)
LOOP=$(sudo losetup -fP --show "$IMG")
sudo parted -s "$LOOP" mklabel gpt
sudo parted -s "$LOOP" mkpart ESP fat32 1MiB 513MiB
sudo parted -s "$LOOP" set 1 esp on
sudo parted -s "$LOOP" mkpart primary ext4 513MiB 100%

BOOT="${LOOP}p1"; ROOTP="${LOOP}p2"
sudo mkfs.vfat -F32 "$BOOT"
sudo mkfs.ext4 -F "$ROOTP"

MNT="$WORK/mnt"
mkdir -p "$MNT/boot/efi"
sudo mount "$ROOTP" "$MNT"
sudo mkdir -p "$MNT/boot/efi"
sudo mount "$BOOT" "$MNT/boot/efi"

# Bootstrap
sudo debootstrap --arch="$DEB_ARCH" noble "$MNT" http://archive.ubuntu.com/ubuntu

# Overlay
if [ -d "$ROOT/os/overlay" ]; then
  sudo cp -a "$ROOT/os/overlay/." "$MNT/"
fi

# Package lists
if [ -d "$ROOT/os/packages" ]; then
  sudo cp "$ROOT/os/packages"/*.list.chroot "$MNT/tmp/" 2>/dev/null || true
fi

sudo umount "$MNT/boot/efi"
sudo umount "$MNT"
sudo losetup -d "$LOOP"

echo "Built: $IMG"
echo "Note: install bootloader (grub) in a follow-up chroot step for a bootable image."
