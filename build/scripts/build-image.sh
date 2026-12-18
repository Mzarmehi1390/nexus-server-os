#!/usr/bin/env bash
# Build a NEXUS SERVER OS raw disk image for x86_64 or arm64.
set -euo pipefail

ARCH="${1:-x86_64}"
case "$ARCH" in
  x86_64) DEB_ARCH="amd64"; QEMU=""; GRUB_PKGS="grub-pc-bin grub-efi-amd64-bin shim-signed";;
  arm64)  DEB_ARCH="arm64"; QEMU="qemu-aarch64-static"; GRUB_PKGS="grub-efi-arm64-bin shim-signed";;
  *) echo "Unsupported arch: $ARCH" >&2; exit 1 ;;
esac

VERSION="${NEXUS_VERSION:-0.1.0}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$ROOT/build/work/img-$DEB_ARCH"
OUT="$ROOT/build/out"
IMG="$OUT/nexus-server-os-${VERSION}-${DEB_ARCH}.img"
SIZE="${NEXUS_IMG_SIZE:-4G}"

mkdir -p "$WORK" "$OUT"

for c in debootstrap qemu-img parted mkfs.vfat mkfs.ext4; do
  command -v "$c" >/dev/null 2>&1 || { echo "Missing tool: $c" >&2; exit 1; }
done

if [ -n "$QEMU" ]; then
  command -v "$QEMU" >/dev/null 2>&1 || { echo "Missing $QEMU" >&2; exit 1; }
fi

rm -f "$IMG"
qemu-img create -f raw "$IMG" "$SIZE"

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

sudo debootstrap --arch="$DEB_ARCH" noble "$MNT" http://archive.ubuntu.com/ubuntu

# Overlay
if [ -d "$ROOT/os/overlay" ]; then
  sudo cp -a "$ROOT/os/overlay/." "$MNT/"
fi

# Install packages in chroot
sudo chroot "$MNT" bash -c "apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y linux-generic $GRUB_PKGS systemd openssh-server" || true

# fstab
ROOT_UUID=$(sudo blkid -s UUID -o value "$ROOTP")
BOOT_UUID=$(sudo blkid -s UUID -o value "$BOOT")
cat <<EOF | sudo tee "$MNT/etc/fstab" >/dev/null
UUID=$ROOT_UUID / ext4 errors=remount-ro 0 1
UUID=$BOOT_UUID /boot/efi vfat defaults 0 1
EOF

# initramfs
sudo chroot "$MNT" update-initramfs -u -k all || true

# Install GRUB for UEFI
sudo mkdir -p "$MNT/boot/efi/EFI"
if [ "$ARCH" = "x86_64" ]; then
  sudo chroot "$MNT" grub-install --target=x86_64-efi --efi-directory=/boot/efi --bootloader-id=ubuntu --removable || true
  sudo chroot "$MNT" grub-install --target=i386-pc "$LOOP" || true
else
  sudo chroot "$MNT" grub-install --target=arm64-efi --efi-directory=/boot/efi --bootloader-id=ubuntu --removable || true
fi
sudo chroot "$MNT" update-grub || true

sudo umount "$MNT/boot/efi"
sudo umount "$MNT"
sudo losetup -d "$LOOP"

echo "Built: $IMG"