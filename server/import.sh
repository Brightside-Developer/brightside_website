#!/bin/bash
# Copies accounts and data from Supabase into a new local database, then adds our migrations.
# Supabase is only read. An existing local database is kept under another name, never deleted.
#
#   sudo ./import.sh          asks for the Supabase connection details
#
# Use the "Session pooler" connection from the Supabase dashboard (Connect button). It works over IPv4.
# Stop the site first (systemctl stop brightside-web brightside-updater brightside-mailer).
set -euo pipefail
cd "$(dirname "$0")"
umask 077
CONF=${CONF:-/etc/brightside}
LIB=${LIB:-/opt/brightside}
ADMIN=(${ADMIN-sudo -u postgres})       # how to run a command as the database's owner
SERVICES=${SERVICES-brightside-rest brightside-auth}
TABLES="auth.users auth.identities public.profiles public.game_state public.stocks public.stock_history public.competitions public.competition_portfolios public.admin_users public.banned_users public.course_progress"

if [ -z "${SRC_HOST:-}" ]; then
  read -rp "Supabase host: " SRC_HOST
  read -rp "User (like postgres.abcdefgh): " SRC_USER
  read -rsp "Database password: " SRC_PASSWORD; echo
fi
src() { PGHOST=$SRC_HOST PGPORT=${SRC_PORT:-5432} PGUSER=$SRC_USER PGPASSWORD=${SRC_PASSWORD:-} PGDATABASE=${SRC_DB:-postgres} PGSSLMODE=${SRC_SSL:-require} "$@"; }
sql() { "${ADMIN[@]}" psql -v ON_ERROR_STOP=1 -qAt "$@"; }
count() { for t in $TABLES; do echo "SELECT '$t', count(*) FROM $t"; done | paste -sd'~' - | sed 's/~/ UNION ALL /g'; }

theirs=$(src psql -qAt -c "SHOW server_version_num"); ours=$(sql -d postgres -c "SHOW server_version_num")
[ $((theirs / 10000)) -le $((ours / 10000)) ] || { echo "Supabase runs Postgres $((theirs / 10000)), newer than ours. Install that version here first."; exit 1; }

work=$(mktemp -d); trap 'rm -rf "$work"' EXIT   # holds personal data, so it never outlives this script
echo "1/6 Downloading from Supabase"
src pg_dump --data-only -Fc -t auth.users -t auth.identities -f "$work/auth.dump"
src pg_dump --schema=public --no-owner -Fc -f "$work/public.dump"

echo "2/6 Creating the database"
for s in $SERVICES; do systemctl stop "$s"; done
if [ "$(sql -d postgres -c "SELECT count(*) FROM pg_database WHERE datname = 'brightside'")" = 1 ]; then
  old="brightside_before_$(date +%Y%m%d_%H%M%S)"
  sql -d postgres -c "ALTER DATABASE brightside RENAME TO $old"
  echo "    The earlier database is now called $old"
fi
sql -d postgres -c "CREATE DATABASE brightside"
. "$CONF/secrets.env"
# The passwords go in through stdin, so other users cannot see them in the process list.
{ printf "\\\\set auth_password '%s'\n\\\\set rest_password '%s'\n" "$AUTH_DB_PASSWORD" "$REST_DB_PASSWORD"; cat roles.sql; } | sql -d brightside

echo "3/6 Preparing the login tables"
(set -a; . "$CONF/auth.env"; set +a; cd "$LIB/auth" && ./auth migrate > "$work/migrate.log" 2>&1) || { tail -20 "$work/migrate.log"; exit 1; }

echo "4/6 Loading accounts and data"
# Accounts first, because the other tables point at them.
"${ADMIN[@]}" pg_restore --exit-on-error --data-only --single-transaction -d brightside < "$work/auth.dump"
# roles.sql already made these.
"${ADMIN[@]}" pg_restore -l < "$work/public.dump" | grep -vE ' (SCHEMA - public|COMMENT - SCHEMA public|ACL - SCHEMA public|DEFAULT ACL) ' > "$work/list"
chmod 755 "$work"; chmod 644 "$work/list"   # the list holds only table names; the data files stay private
"${ADMIN[@]}" pg_restore --exit-on-error --no-owner --single-transaction -L "$work/list" -d brightside < "$work/public.dump"
sql -d brightside <<'SQL'
-- Lives on a login table, so it is not part of the download.
DROP TRIGGER IF EXISTS on_auth_user_upsert ON auth.users;
CREATE TRIGGER on_auth_user_upsert AFTER INSERT OR UPDATE ON auth.users FOR EACH ROW EXECUTE FUNCTION public.sync_auth_to_profile();
SQL

echo "5/6 Comparing row counts"
# A table that Supabase does not have has nothing to compare. Our migrations add it below.
missing=$(for t in $TABLES; do echo "SELECT '$t' WHERE to_regclass('$t') IS NULL;"; done | src psql -qAt)
for t in $missing; do echo "    $t is not in Supabase"; TABLES=$(echo " $TABLES " | sed "s/ $t / /"); done
query=$(count)
src psql -qAt -F' ' -c "$query" | sort > "$work/theirs"
sql -d brightside -F' ' -c "$query" | sort > "$work/ours"
paste -d' ' "$work/theirs" "$work/ours" | awk '{ ok = ($2 == $4) ? "same" : "DIFFERENT"; printf "    %-32s Supabase %8s   here %8s   %s\n", $1, $2, $4, ok; if ($2 != $4) bad = 1 } END { exit bad }' ||
  { echo "The counts differ. If Supabase is still in use, this can be a change made during the copy."; [ -n "${ALLOW_DIFFERENT:-}" ] || exit 1; }

echo "6/6 Adding our migrations"
new=$(ls ../supabase/migrations/2026122*.sql)
[[ " $missing " != *course_progress* ]] || new="../supabase/migrations/20261207_course_progress.sql $new"
for f in $new; do echo "    $(basename "$f")"; sql -d brightside < "$f" > /dev/null; done
sql -d brightside -c "ANALYZE"
for s in $SERVICES; do systemctl start "$s"; done
echo "Done. Everyone must sign in again, with the same password as before."
