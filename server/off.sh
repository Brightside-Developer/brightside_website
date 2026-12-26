#!/bin/bash
# Stops everything that belongs to Brightside, database included. Other sites on this server keep running.
#   sudo /srv/brightside/current/server/off.sh       To start again: on.sh, in the same folder.
[ "$(id -u)" = 0 ] || { echo "Run with sudo"; exit 1; }
mkdir -p /srv/brightside/load-tests
for s in brightside-loadtest brightside-web brightside-updater brightside-mailer brightside-rest brightside-auth postgresql@17-main; do
  systemctl is-active -q "$s" || continue
  timeout 20 systemctl stop "$s" || systemctl kill -s KILL "$s"
  echo "$s: $(systemctl is-active "$s")"
done
echo "Brightside is off."
