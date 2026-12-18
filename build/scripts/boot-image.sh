#!/usr/bin/env bash
set -euo pipefail

ARCH="${1:-arm64}"
IMG="${2:-}"
if [ -z "$IMG" ] || [ ! -f "$IMG" ]; then
  echo "usage: boot-image.sh <arm64|x86_64> <image>" >&2
  exit 2
fi
LOG="${IMG}.boot.log"
rm -f "$LOG"
TIMEOUT="${NEXUS_BOOT_TIMEOUT:-300}"

case "$ARCH" in
  arm64)
    FW=""
    for f in /usr/share/qemu-efi-aarch64/QEMU_EFI.fd /usr/share/AAVMF/AAVMF_CODE.fd; do
      [ -f "$f" ] && FW="$f" && break
    done
    if [ -z "$FW" ]; then echo "ARM64 firmware not found" >&2; exit 1; fi
    timeout "$TIMEOUT" qemu-system-aarch64 \
      -machine virt -cpu cortex-a72 -m 2048 -smp 2 \
      -bios "$FW" -drive "file=$IMG,format=raw,if=virtio" \
      -nographic -serial "file:$LOG" -no-reboot || true
    ;;
  x86_64)
    FW=""
    for f in /usr/share/OVMF/OVMF_CODE_4M.fd /usr/share/OVMF/OVMF_CODE.fd /usr/share/ovmf/OVMF.fd; do
      [ -f "$f" ] && FW="$f" && break
    done
    if [ -z "$FW" ]; then echo "UEFI firmware not found" >&2; exit 1; fi
    timeout "$TIMEOUT" qemu-system-x86_64 \
      -m 2048 -smp 2 -bios "$FW" -drive "file=$IMG,format=raw,if=virtio" \
      -nographic -serial "file:$LOG" -no-reboot || true
    ;;
  *)
    echo "unsupported arch: $ARCH" >&2; exit 2
    ;;
esac

echo "Boot log: $LOG"
if grep -Eiq 'login:|systemd\[1\]:|Ubuntu|NEXUS' "$LOG"; then
  echo "Image boot verification: PASS"
  exit 0
fi
echo "Image boot verification: FAIL" >&2
exit 1
