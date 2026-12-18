#!/usr/bin/env bash
set -euo pipefail

ARCH="${1:-arm64}"
IMG="${2:-}"
if [ -z "$IMG" ] || [ ! -f "$IMG" ]; then
  echo "usage: boot-image.sh <arm64|x86_64> <image>" >&2
  exit 2
fi
LOG="${IMG}.boot.log"
SMOKE_LOG="${IMG}.smoke.log"
rm -f "$LOG" "$SMOKE_LOG"
TIMEOUT="${NEXUS_BOOT_TIMEOUT:-420}"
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

RESULT=""
for ((i = 0; i < TIMEOUT; i += 5)); do
  sleep 5
  if grep -aq 'NEXUS-SMOKE-RESULT: PASS' "$LOG" 2>/dev/null; then RESULT="PASS"; break; fi
  if grep -aq 'NEXUS-SMOKE-RESULT: FAIL' "$LOG" 2>/dev/null; then RESULT="FAIL"; break; fi
  if grep -aqi 'Kernel panic' "$LOG" 2>/dev/null; then RESULT="PANIC"; break; fi
  kill -0 "$QPID" 2>/dev/null || break
done
kill "$QPID" 2>/dev/null || true
wait "$QPID" 2>/dev/null || true

grep -a 'NEXUS-SMOKE' "$LOG" > "$SMOKE_LOG" 2>/dev/null || true
if [ -s "$SMOKE_LOG" ]; then
  echo "Smoke results:"
  cat "$SMOKE_LOG"
else
  echo "Smoke results: (none found in boot log)"
fi
echo "Boot log: $LOG ($(wc -c < "$LOG" 2>/dev/null || echo 0) bytes)"

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### NEXUS boot smoke test ($ARCH)"
    echo
    echo "- Result: **${RESULT:-TIMEOUT}**"
    echo
    echo '```'
    if [ -s "$SMOKE_LOG" ]; then cat "$SMOKE_LOG"; else echo "No NEXUS-SMOKE lines found in boot log."; fi
    echo '```'
  } >> "$GITHUB_STEP_SUMMARY" 2>/dev/null || true
fi

if [ "$RESULT" = "PASS" ]; then
  echo "Image boot verification: PASS"
  exit 0
fi
echo "Image boot verification: FAIL (${RESULT:-TIMEOUT})" >&2
SUMMARY=$( { [ -s "$SMOKE_LOG" ] && cat "$SMOKE_LOG"; } || grep -v '^\s*$' "$LOG" 2>/dev/null | tail -n 5 | tr '\n' ' ' )
SUMMARY=$(echo "$SUMMARY" | tr '\n' ' ' | sed 's/%/%25/g')
echo "::error title=Image boot smoke test failed::${SUMMARY:-empty boot log}"
tail -n 60 "$LOG" >&2 2>/dev/null || true
exit 1
