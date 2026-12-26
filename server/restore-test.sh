#!/bin/bash
# Proves a backup works: restores it into a separate database, counts the rows, then removes that database.
#   sudo ./server/restore-test.sh /var/backups/brightside/<file>.dump
# To really go back to a backup, see "Restoring" in README.md.
set -euo pipefail
file=${1:?Which backup file?}
ADMIN=(${ADMIN-runuser -u postgres --})
db=brightside_restore_test
"${ADMIN[@]}" dropdb --if-exists $db
"${ADMIN[@]}" createdb $db
trap '"${ADMIN[@]}" dropdb $db' EXIT
"${ADMIN[@]}" pg_restore --exit-on-error -d $db < "$file"
for t in auth.users public.game_state public.competition_teams public.portfolio_log public.stock_history; do
  printf '%-28s %s rows\n' $t "$("${ADMIN[@]}" psql -qAt -d $db -c "SELECT count(*) FROM $t")"
done
echo "The backup restores."
