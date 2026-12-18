#!/bin/bash
set -euo pipefail
SNAP=$(ls -1 /.snapshots 2>/dev/null | grep '^nexus-pre-update-' | sort | tail -1)
if [ -z "$SNAP" ]; then
  echo "no snapshot found" >&2
  exit 1
fi
echo "Rolling back to $SNAP"
# Documented recovery: reboot into snapshot via GRUB or manual subvolume swap.
echo "$SNAP" > /var/lib/nexus/rollback-target
echo "rollback prepared"