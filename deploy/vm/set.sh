#!/usr/bin/env bash
# Change one setting in /opt/unistream/app.env and restart the API with it.
#
#   set.sh BREVO_API_KEY xkeysib-...
#   set.sh BREVO_API_KEY            asks for the value and does not show it
#   set.sh EMAIL_FROM ''            clears it
set -euo pipefail

file=/opt/unistream/app.env
name="${1:-}"
if ! [[ "$name" =~ ^[A-Z][A-Z0-9_]*$ ]]; then
  echo "Usage: set.sh NAME [VALUE]" >&2
  exit 2
fi
if [ $# -ge 2 ]; then
  value="$2"
else
  read -rsp "$name: " value
  echo
fi

# Written in place, so the file keeps its owner and stays unreadable to others.
kept="$(grep -v "^$name=" "$file" || true)"
printf '%s\n' "$kept" "$name=$value" > "$file"

cd "$(dirname "$0")/../.."
. deploy/vm/env.sh
compose up -d
echo "$name is set."
