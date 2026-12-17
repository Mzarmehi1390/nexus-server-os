#!/usr/bin/env bash
# Generate a package version lock on a build host.
set -euo pipefail
OUT="${1:-os/packages/versions.lock}"
mkdir -p "$(dirname "$OUT")"
# Capture candidate versions for packages in the lists
{
  echo "# NEXUS package version lock (generated)"
  for f in os/packages/*.list.chroot; do
    while read -r pkg; do
      [[ -z "$pkg" || "$pkg" =~ ^# ]] && continue
      ver=$(apt-cache policy "$pkg" 2>/dev/null | awk '/Candidate:/ {print $2}')
      echo "$pkg=${ver:-unknown}"
    done < "$f"
  done
} | sort -u > "$OUT"
echo "Wrote $OUT"
