#!/bin/bash
# Saves the database, uploads it to Azure Storage, and keeps 3 days here. Run each night by brightside-backup.timer.
# The server signs in to Azure as itself (a managed identity), so no storage password is kept here.
# Set how long Azure keeps copies with a lifecycle rule on the storage account.
set -euo pipefail
umask 077
DIR=${DIR:-/var/backups/brightside}
ADMIN=(${ADMIN-runuser -u postgres --})
file=$DIR/brightside-$(date -u +%Y%m%d-%H%M%S).dump

"${ADMIN[@]}" pg_dump -Fc brightside > "$file.part"
list=$("${ADMIN[@]}" pg_restore -l < "$file.part")
[[ $list == *"TABLE DATA public portfolio_log"* ]] || { echo "The backup is not complete"; exit 1; }
mv "$file.part" "$file"
echo "Saved $file ($(du -h "$file" | cut -f1))"

[ -n "${BACKUP_CONTAINER_URL:-}" ] || { echo "BACKUP_CONTAINER_URL is empty, so nothing was stored off this server"; exit 1; }
token=$(curl -fsS -m 20 -H Metadata:true "http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=https%3A%2F%2Fstorage.azure.com%2F" | python3 -c 'import json, sys; print(json.load(sys.stdin)["access_token"])')
# The token goes in through stdin, so it is not visible in the process list.
printf 'header = "Authorization: Bearer %s"\n' "$token" | curl -fsS -K - -X PUT -T "$file" -H "x-ms-version: 2023-11-03" -H "x-ms-blob-type: BlockBlob" "$BACKUP_CONTAINER_URL/$(basename "$file")"
echo "Uploaded"
find "$DIR" -name 'brightside-*' -mtime +3 -delete
