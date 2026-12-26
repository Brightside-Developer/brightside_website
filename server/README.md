# Running Brightside on our own server

One Ubuntu 24.04 server runs everything:

| Program | What it does | Address on the server |
|---|---|---|
| `caddy` | HTTPS and routing | 80, 443, and 8000 for local programs |
| `brightside-web` | the Next.js site | 127.0.0.1:3000 |
| `brightside-rest` | data API (PostgREST) | 127.0.0.1:3001 |
| `brightside-auth` | logins (Supabase Auth) | 127.0.0.1:9999 |
| `postgresql` | database `brightside` | 127.0.0.1:5432 |
| `brightside-updater` | stock prices, orders, nightly price check | |
| `brightside-mailer` | accounts and password emails for new teams | |
| `brightside-backup.timer` | nightly backup, 4:30 AM Central | |

`https://api.brightsidefinance.org` uses the same paths as Supabase (`/rest/v1`, `/auth/v1`), so the site keeps using the Supabase library.

These files were tested on a Mac, except the ones that need Linux: `setup.sh`, `deploy.sh`, the `systemd` files and the upload in `backup.sh`. Expect to fix small things the first time.

## First setup
1. Copy the code to the server, then: `sudo ADMIN_IP=<your IP> ./server/setup.sh`
2. In Azure, open ports 80 and 443 to everyone, and 22 only to your IP.
3. Fill in `/etc/brightside/settings.env`. Use the test address first. Then: `sudo ./server/configure.sh`
4. Check that Yahoo answers this server, before anything else. `<folder>` is any empty folder:
   `python3 -m venv <folder> && <folder>/bin/pip install -r scripts/requirements-updater.txt && <folder>/bin/python -c "from yfinance import Ticker; print(Ticker('AAPL').fast_info.last_price)"`
   This proves only that it is not blocked outright. The full test is a day of the updater running.
5. In Cloudflare, point the site's names and `api` to the server. Set SSL to "Full (strict)". Add these rules:
   - Cache: make `/api/stocks` and `/api/prices` "Eligible for cache", using the origin's cache headers. Cloudflare does not cache them otherwise.
   - Security: skip bot checks for `/api/signups`, because Google's servers call it.
6. In Google Cloud, add `https://api.brightsidefinance.org/auth/v1/callback` as an allowed redirect address.
7. Copy the data from Supabase: `sudo ./server/import.sh`
8. Start everything:
   `sudo systemctl enable --now brightside-rest brightside-auth && sudo systemctl enable caddy brightside-web brightside-backup.timer && sudo systemctl restart caddy && sudo ./server/deploy.sh .`
9. Start the updater: `sudo systemctl enable --now brightside-updater`
10. Start the emails only when real people should get them: `sudo systemctl enable --now brightside-mailer`

## Backups
- Give the server a managed identity in Azure, and the role "Storage Blob Data Contributor" on the backup container only.
- Add a lifecycle rule to the storage account to delete old copies.
- Try it: `sudo systemctl start brightside-backup && journalctl -u brightside-backup -n 20`
- Before launch, and now and then: `sudo ./server/restore-test.sh /var/backups/brightside/<file>.dump`
- `/etc/brightside/secrets.env` is not in the backup. Keep a copy in a password manager. Without it, everyone has to sign in again.

### Restoring
This replaces live data, so trades made after the backup are lost.
1. Stop everything that uses the database: `sudo systemctl stop brightside-web brightside-updater brightside-mailer brightside-rest brightside-auth`
2. Keep the current data: `sudo -u postgres psql -c "ALTER DATABASE brightside RENAME TO brightside_broken"`
3. `sudo -u postgres createdb brightside`, then `sudo cat <file>.dump | sudo -u postgres pg_restore --exit-on-error -d brightside`
4. Start them again, in the reverse order.

## Sign-ups
Google Form, then `/api/signups`, then the database checks it. Good teams are added at once. The rest wait under "Sign-ups" in the simulator's admin tab.
The mailer then creates each account and emails a link that works once, for 7 days.

- To make the form, follow the steps at the top of `google-form/Code.gs`.
- The competition's id: `sudo -u postgres psql -d brightside -c "SELECT id, name, start_date FROM competitions"`
- To stop sign-ups, close the form in Google. To stop emails, stop `brightside-mailer`. Nothing is lost: they wait.
- Azure lets a new domain send 100 emails an hour. Ask Microsoft for more early, then raise `EMAILS_PER_HOUR`.

## When something is wrong
- What is running: `systemctl status 'brightside-*' caddy postgresql`
- Messages from one program: `journalctl -u brightside-updater -n 100`
- After changing `settings.env`: `sudo ./server/configure.sh`, then restart the programs. If an address changed, also run `deploy.sh`.
