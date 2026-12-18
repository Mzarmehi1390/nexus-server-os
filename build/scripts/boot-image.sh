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
VARS_TMP=""

cleanup() { if [ -n "$VARS_TMP" ]; then rm -f "$VARS_TMP"; fi; }
trap cleanup EXIT

case "$ARCH" in
  arm64)
    command -v qemu-system-aarch64 >/dev/null || { echo "qemu-system-aarch64 not found" >&2; exit 1; }
    QEMU=(qemu-system-aarch64 -machine virt -cpu cortex-a72 -m 2048 -smp 2)
    CODE=""
    for f in /usr/share/qemu-efi-aarch64/QEMU_EFI.fd /usr/share/AAVMF/AAVMF_CODE.no-secboot.fd /usr/share/AAVMF/AAVMF_CODE.fd; do
      if [ -f "$f" ]; then CODE="$f"; break; fi
    done
    if [ -z "$CODE" ]; then
      echo "ARM64 firmware not found. Available files:" >&2
      ls -la /usr/share/AAVMF /usr/share/qemu-efi-aarch64 2>/dev/null >&2 || true
      exit 1
    fi
    if [[ "$CODE" == *QEMU_EFI.fd ]]; then
      FW_ARGS=(-bios "$CODE")
    else
      VARS="$(dirname "$CODE")/AAVMF_VARS.fd"
      if [ -f "$VARS" ]; then
        VARS_TMP="$(mktemp)"
        cp "$VARS" "$VARS_TMP"
        FW_ARGS=(-drive "if=pflash,format=raw,unit=0,readonly=on,file=$CODE" -drive "if=pflash,format=raw,unit=1,file=$VARS_TMP")
      else
        FW_ARGS=(-bios "$CODE")
      fi
    fi
    ;;
  x86_64)
    command -v qemu-system-x86_64 >/dev/null || { echo "qemu-system-x86_64 not found" >&2; exit 1; }
    QEMU=(qemu-system-x86_64 -m 2048 -smp 2)
    CODE=""
    for f in /usr/share/OVMF/OVMF_CODE_4M.fd /usr/share/OVMF/OVMF_CODE.fd /usr/share/ovmf/OVMF.fd; do
      if [ -f "$f" ]; then CODE="$f"; break; fi
    done
    if [ -z "$CODE" ]; then
      echo "UEFI firmware not found" >&2
      exit 1
    fi
    FW_ARGS=(-bios "$CODE")
    ;;
  *)
    echo "unsupported arch: $ARCH" >&2; exit 2
    ;;
esac

echo "Booting $IMG with ${QEMU[0]} (firmware: $CODE)"
timeout "$TIMEOUT" "${QEMU[@]}" "${FW_ARGS[@]}" \
  -drive "file=$IMG,format=raw,if=virtio" \
  -nographic -serial "file:$LOG" -no-reboot 2>>"$LOG" &
QPID=$!
PASSED=0
for ((i = 0; i < TIMEOUT; i += 5)); do
  sleep 5
  if grep -Eiq 'systemd\[1\]:|login:|Reached target' "$LOG" 2>/dev/null; then
    PASSED=1
    break
  fi
  if grep -qi 'Kernel panic' "$LOG" 2>/dev/null; then
    break
  fi
  kill -0 "$QPID" 2>/dev/null || break
done
kill "$QPID" 2>/dev/null || true
wait "$QPID" 2>/dev/null || true

echo "Boot log: $LOG ($(wc -c < "$LOG" 2>/dev/null || echo 0) bytes)"
if [ "$PASSED" = "1" ]; then
  echo "Image boot verification: PASS"
  exit 0
fi
echo "Image boot verification: FAIL" >&2
SUMMARY=$(grep -v '^\s*$' "$LOG" 2>/dev/null | tail -n 5 | tr '\n' ' ' | sed 's/%/%25/g')
echo "::error title=Image boot failed::${SUMMARY:-empty boot log}"
tail -n 40 "$LOG" >&2 2>/dev/null || true
exit 1
