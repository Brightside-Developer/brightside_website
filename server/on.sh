#!/bin/bash
# Starts Brightside again after off.sh or an automatic shutdown, and removes anything a load test left behind.
#   sudo /srv/brightside/current/server/on.sh
# The sign-up emails (brightside-mailer) start only if they were switched on before.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with sudo"; exit 1; }
systemctl start postgresql@17-main
NAME=none python3 "$(dirname "$0")/loadtest/loadtest.py" cleanup
for s in brightside-rest brightside-auth brightside-web brightside-updater brightside-mailer; do
  if systemctl is-enabled -q "$s"; then systemctl start "$s"; echo "$s: $(systemctl is-active "$s")"; fi
done
