#!/bin/bash
# Builds a version of the site and switches to it. If the new version does not answer, the old one comes back.
#   sudo ./server/deploy.sh <folder with the code>      for example: sudo ./server/deploy.sh .
# Database changes are separate: sudo -u postgres psql -d brightside -v ON_ERROR_STOP=1 < supabase/migrations/<file>
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with sudo"; exit 1; }
from=$(cd "${1:?Which folder?}" && pwd)
base=/srv/brightside
new=$base/releases/$(date +%Y%m%d-%H%M%S)
old=$(readlink -f $base/current 2>/dev/null || true)
trap 'echo "Stopped. The site was not changed."; rm -rf "$new"' ERR

mkdir "$new"
tar -C "$from" --exclude=./node_modules --exclude=./.next --exclude=./.git --exclude=./scripts/venv --exclude='.env*' -cf - . | tar -C "$new" --no-same-owner -xf -
chown -R brightside: "$new"
as() { runuser -u brightside -- env HOME="$new/.home" "$@"; }
as mkdir "$new/.home"
cd "$new"
as nice npm ci --no-audit --no-fund
# Limited, so a build cannot slow down or crowd out the other programs here.
limited() { systemd-run --scope --quiet -p MemoryMax=3G -p CPUWeight=20 "$@"; }
limited runuser -u brightside -- env HOME="$new/.home" $(sed -E 's/^([A-Z_]+)="(.*)"$/\1=\2/' /etc/brightside/build.env) npm run build
rm -rf "$new/.home"
[ -d $base/venv ] || python3 -m venv $base/venv
$base/venv/bin/pip install -q -r scripts/requirements-updater.txt
trap - ERR

answers() { for _ in $(seq 20); do curl -fs -o /dev/null http://127.0.0.1:3000/competition-rules && return 0; sleep 1; done; return 1; }
ln -sfn "$new" $base/current
systemctl restart brightside-web
if ! answers; then
  echo "The new version does not answer. See: journalctl -u brightside-web"
  if [ -n "$old" ]; then ln -sfn "$old" $base/current; systemctl restart brightside-web; echo "Went back to $old"; fi
  exit 1
fi
# These run only once you have started them (see README.md), so this does not start them early.
systemctl try-restart brightside-updater brightside-mailer
ls -1d $base/releases/* | head -n -3 | xargs -r rm -rf
echo "Live: $new"
