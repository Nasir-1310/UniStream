#!/usr/bin/env bash
# Update and (re)start the API on the VM: pull the latest code of the
# checked-out branch, rebuild the image and restart the containers.
#
#   /opt/unistream/src/deploy/vm/deploy.sh
#
# Needs /opt/unistream/app.env (settings and secrets) and
# /opt/unistream/domain (the HTTPS host name). See README.md.
set -euo pipefail

cd "$(dirname "$0")/../.."
git pull --ff-only
. deploy/vm/env.sh

compose up -d --build
docker image prune -f >/dev/null

# Every night at 04:17 in Dhaka: copy the SQLite database (backend/backup.py).
printf '%s\n' '17 22 * * * root docker exec unistream-api-1 python backup.py >/dev/null 2>&1' \
  | sudo tee /etc/cron.d/unistream-backup >/dev/null

compose ps
