#!/usr/bin/env bash
set -euo pipefail

ARCH="${1:-x86_64}"
ISO="${2:-}"
if [ -z "$ISO" ] || [ ! -f "$ISO" ]; then
  echo "usage: boot-iso.sh <x86_64|arm64> <iso>" >&2
  exit 2
fi
LOG="${ISO}.boot.log"
SMOKE_LOG="${ISO}.smoke.log"
rm -f "$LOG" "$SMOKE_LOG"
TIMEOUT="${NEXUS_BOOT_TIMEOUT:-420}"

case "$ARCH" in
  x86_64)
    QEMU=(qemu-system-x86_64 -m 2048 -smp 2 -cdrom "$ISO" -nographic)
    ;;
  arm64)
    FW=""
    for f in /usr/share/AAVMF/AAVMF_CODE.fd /usr/share/qemu-efi-aarch64/QEMU_EFI.fd; do
      [ -f "$f" ] && FW="$f" && break
    done
    if [ -z "$FW" ]; then echo "ARM64 firmware not found" >&2; exit 1; fi
    QEMU=(qemu-system-aarch64 -machine virt -cpu cortex-a72 -m 2048 -smp 2 -bios "$FW" -cdrom "$ISO" -nographic)
    ;;
  *)
    echo "unsupported arch: $ARCH" >&2; exit 2
    ;;
esac

echo "Booting $ISO with ${QEMU[0]}"
timeout "$TIMEOUT" "${QEMU[@]}" -serial "file:$LOG" -no-reboot 2>>"$LOG" &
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
    echo "### NEXUS ISO boot smoke test ($ARCH)"
    echo
    echo "- Result: **${RESULT:-TIMEOUT}**"
    echo
    echo '```'
    if [ -s "$SMOKE_LOG" ]; then cat "$SMOKE_LOG"; else echo "No NEXUS-SMOKE lines found in boot log."; fi
    echo '```'
  } >> "$GITHUB_STEP_SUMMARY" 2>/dev/null || true
fi

if [ "$RESULT" = "PASS" ]; then
  echo "ISO boot verification: PASS"
  exit 0
fi
echo "ISO boot verification: FAIL (${RESULT:-TIMEOUT})" >&2
SUMMARY=$( { [ -s "$SMOKE_LOG" ] && cat "$SMOKE_LOG"; } || grep -v '^\s*$' "$LOG" 2>/dev/null | tail -n 5 | tr '\n' ' ' )
SUMMARY=$(echo "$SUMMARY" | tr '\n' ' ' | sed 's/%/%25/g')
echo "::error title=ISO boot smoke test failed::${SUMMARY:-empty boot log}"
tail -n 60 "$LOG" >&2 2>/dev/null || true
exit 1
