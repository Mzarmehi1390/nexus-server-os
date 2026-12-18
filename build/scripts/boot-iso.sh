#!/usr/bin/env bash
set -euo pipefail

ARCH="${1:-x86_64}"
ISO="${2:-}"
if [ -z "$ISO" ]; then
  echo "usage: boot-iso.sh <x86_64|arm64> <iso>" >&2
  exit 2
fi
LOG="${ISO}.boot.log"
rm -f "$LOG"
TIMEOUT="${NEXUS_BOOT_TIMEOUT:-240}"

case "$ARCH" in
  x86_64)
    timeout "$TIMEOUT" qemu-system-x86_64 \
      -m 2048 -smp 2 -cdrom "$ISO" -nographic \
      -serial "file:$LOG" -no-reboot || true
    ;;
  arm64)
    FW=""
    for f in /usr/share/AAVMF/AAVMF_CODE.fd /usr/share/qemu-efi-aarch64/QEMU_EFI.fd; do
      [ -f "$f" ] && FW="$f" && break
    done
    if [ -z "$FW" ]; then echo "ARM64 firmware not found" >&2; exit 1; fi
    timeout "$TIMEOUT" qemu-system-aarch64 \
      -machine virt -cpu cortex-a72 -m 2048 -smp 2 \
      -bios "$FW" -cdrom "$ISO" -nographic \
      -serial "file:$LOG" -no-reboot || true
    ;;
  *)
    echo "unsupported arch: $ARCH" >&2; exit 2
    ;;
esac

echo "Boot log: $LOG"
if grep -Eiq 'login:|systemd\[1\]:|Ubuntu|NEXUS' "$LOG"; then
  echo "ISO boot verification: PASS"
  exit 0
fi
echo "ISO boot verification: FAIL" >&2
exit 1