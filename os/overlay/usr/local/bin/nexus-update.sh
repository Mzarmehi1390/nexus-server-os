#!/bin/bash
set -euo pipefail
STATUS_FILE=/var/lib/nexus/update-status
mkdir -p /var/lib/nexus

echo "running" > "$STATUS_FILE"
# Optional btrfs snapshot before update
if command -v btrfs >/dev/null 2>&1 && [ -d / ]; then
  if btrfs subvolume show / >/dev/null 2>&1; then
    btrfs subvolume snapshot / "/.snapshots/nexus-pre-update-$(date +%Y%m%d%H%M%S)" 2>/dev/null || true
  fi
fi
{
  apt-get update
  apt-get upgrade -y
  apt-get autoremove -y
} && echo "success" > "$STATUS_FILE" || { echo "failed" > "$STATUS_FILE"; exit 1; }
echo "NEXUS update complete"