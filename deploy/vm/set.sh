#!/usr/bin/env bash
# Change settings in /opt/unistream/app.env and restart the API with them.
#
#   set.sh BREVO_API_KEY xkeysib-...
#   set.sh BREVO_API_KEY            asks for the value and does not show it
#   set.sh EMAIL_FROM ''            clears it
#   set.sh NAME VALUE NAME VALUE    several at once, with one restart
set -euo pipefail

file=/opt/unistream/app.env
if [ $# -eq 0 ] || { [ $# -gt 1 ] && [ $(($# % 2)) -ne 0 ]; }; then
  echo "Usage: set.sh NAME [VALUE] or set.sh NAME VALUE NAME VALUE ..." >&2
  exit 2
fi
if [ $# -eq 1 ]; then
  read -rsp "$1: " value
  echo
  set -- "$1" "$value"
fi
for ((i = 1; i <= $#; i += 2)); do
  if ! [[ "${!i}" =~ ^[A-Z][A-Z0-9_]*$ ]]; then
    echo "Not a setting's name: ${!i}" >&2
    exit 2
  fi
done

names=()
while [ $# -gt 0 ]; do
  # Written in place, so the file keeps its owner and stays unreadable to others.
  kept="$(grep -v "^$1=" "$file" || true)"
  printf '%s\n' "$kept" "$1=$2" > "$file"
  names+=("$1")
  shift 2
done

cd "$(dirname "$0")/../.."
. deploy/vm/env.sh
compose up -d
echo "Set: ${names[*]}"
