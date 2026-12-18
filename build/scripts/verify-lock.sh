#!/usr/bin/env bash
set -euo pipefail
ROOT="${ROOT:-$(cd "$(dirname "$0")/../.." && pwd)}"
LOCK="$ROOT/os/packages/versions.lock"
test -s "$LOCK"
# Every package line must have a version.
bad=0
while IFS= read -r line; do
  [[ -z "$line" || "$line" =~ ^# ]] && continue
  if ! [[ "$line" =~ =.+ ]]; then bad=1; echo "invalid lock line: $line" >&2; fi
done < "$LOCK"
if [ "$bad" -ne 0 ]; then exit 1; fi
echo "versions.lock OK"