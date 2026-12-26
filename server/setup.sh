#!/bin/bash
# Prepares an Ubuntu 24.04 server. Safe to run again. Run as root, from a copy of this repository.
#
# If other sites already run here (they have files in /etc/caddy/sites), they keep running: this script does not
# touch their files, Caddy's main file, the firewall, SSH or programs that are already installed.
#   sudo ./server/setup.sh
#
# On an empty server it also sets up the firewall and SSH:
#   sudo ADMIN_IP=<your IP address> ./server/setup.sh
# ADMIN_IP is then the only address that may connect with SSH. Check it at https://ifconfig.me first.
# If your address changes and locks you out, use "Run command" in the Azure portal: ufw allow from <new IP> to any port 22
set -euo pipefail
cd "$(dirname "$0")"

AUTH_VERSION=v2.200.0       # at least as new as Supabase's own: https://<project>.supabase.co/auth/v1/health
REST_VERSION=v16.8
case $(uname -m) in
  x86_64)  AUTH_FILE=auth-$AUTH_VERSION-x86.tar.gz;   AUTH_SUM=84447339cac18d6932a2fb849e021056c9e0a8a74a65c433cde9af16851dafe1
           REST_FILE=postgrest-$REST_VERSION-linux-static-x86-64.tar.xz;  REST_SUM=b71a3d14938c9539d04080d14ecfb21bf2ee010feb8f20261abd38eabcaf2fac ;;
  aarch64) AUTH_FILE=auth-$AUTH_VERSION-arm64.tar.gz; AUTH_SUM=8f0445af13377c0c9e691dd74fa9488316edf66767f2937427c962763f894a18
           REST_FILE=postgrest-$REST_VERSION-linux-static-aarch64.tar.xz; REST_SUM=1503b44f19e306e1419360db2c3ad2cf114f4b5bab64b269b87ed1e9b7ee3d38 ;;
  *) echo "Unknown processor $(uname -m)"; exit 1 ;;
esac

[ "$(id -u)" = 0 ] || { echo "Run with sudo"; exit 1; }
. /etc/os-release; [ "$ID $VERSION_ID" = "ubuntu 24.04" ] || { echo "Made for Ubuntu 24.04, this is $PRETTY_NAME"; exit 1; }

SITES=/etc/caddy/sites
IMPORT="import $SITES/*.caddy"
shared=
for f in "$SITES"/*; do case $f in "$SITES/*"|*/brightside.caddy) ;; *) shared=yes ;; esac; done
if [ -n "$shared" ]; then
  echo "Other sites run on this server. They are left as they are."
else
  python3 -c "import ipaddress,sys; ipaddress.ip_network(sys.argv[1])" "${ADMIN_IP:-}" 2>/dev/null || { echo "Set ADMIN_IP to your own IP address"; exit 1; }
fi

# Everything that could clash is checked before anything is changed.
if [ ! -d /etc/brightside ]; then
  if command -v caddy >/dev/null && ! grep -qxF "$IMPORT" /etc/caddy/Caddyfile; then echo "Caddy is already set up here. Add this line to /etc/caddy/Caddyfile first: $IMPORT"; exit 1; fi
  if command -v node >/dev/null && [[ $(node -v) != v24.* ]]; then echo "Another version of Node is installed: $(node -v). This site needs 24."; exit 1; fi
  if command -v psql >/dev/null; then echo "Postgres is already installed here, so another program may be using it."; exit 1; fi
  used=$(ss -Hltn '( sport = :3000 or sport = :3001 or sport = :5432 or sport = :8000 or sport = :9999 )')
  [ -z "$used" ] || { echo "Another program uses an address this site needs:"; echo "$used"; exit 1; }
fi

# Other programs, with their process numbers, to prove at the end that none was stopped or restarted.
others() { systemctl show -p Id,MainPID $(systemctl list-units --type=service --state=running --plain --no-legend | awk '{print $1}' | grep -vE '^(brightside-|postgresql|user@|packagekit|apt-)') | paste -sd' ' - | sed 's/  /\n/g' | sort; }
before=$(others)

echo "== Programs"
export DEBIAN_FRONTEND=noninteractive
export NEEDRESTART_SUSPEND=1   # otherwise apt may restart other programs
apt-get() { command apt-get -o DPkg::Lock::Timeout=300 "$@"; }
apt-get update -q
apt-get install -yq --no-upgrade curl ca-certificates gnupg git xz-utils ufw unattended-upgrades python3-venv postgresql-common
/usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
install -d -m 755 /etc/apt/keyrings
curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
new_caddy=
if ! command -v caddy >/dev/null; then
  new_caddy=yes
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/caddy.gpg
  echo "deb [signed-by=/etc/apt/keyrings/caddy.gpg] https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main" > /etc/apt/sources.list.d/caddy.list
fi
apt-get update -q
apt-get install -yq postgresql-17 nodejs ${new_caddy:+caddy}

echo "== Logins and data API"
fetch() { # url, checksum, folder
  local file; file=$(mktemp)
  curl -fsSL "$1" -o "$file"
  echo "$2  $file" | sha256sum -c --quiet
  install -d -m 755 "$3"; tar xf "$file" -C "$3" --no-same-owner; rm "$file"
}
fetch "https://github.com/supabase/auth/releases/download/$AUTH_VERSION/$AUTH_FILE" "$AUTH_SUM" /opt/brightside/auth
fetch "https://github.com/PostgREST/postgrest/releases/download/$REST_VERSION/$REST_FILE" "$REST_SUM" /opt/brightside
chmod 755 /opt/brightside/postgrest /opt/brightside/auth/auth

echo "== Users and folders"
for u in brightside brightside-api brightside-jobs; do id "$u" >/dev/null 2>&1 || useradd --system --shell /usr/sbin/nologin --home-dir /nonexistent "$u"; done
install -d -m 755 /srv/brightside /srv/brightside/releases
install -d -m 700 /etc/brightside
install -d -m 700 -o postgres /var/backups/brightside
[ -f /etc/brightside/settings.env ] || install -m 600 settings.example.env /etc/brightside/settings.env

echo "== Database"
install -m 644 postgres.conf /etc/postgresql/17/main/conf.d/brightside.conf
systemctl restart postgresql

echo "== Memory for building the site"
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile; chmod 600 /swapfile; mkswap -q /swapfile; swapon /swapfile
  echo "/swapfile none swap sw 0 0" >> /etc/fstab
fi

echo "== Services"
install -m 644 systemd/*.service systemd/*.timer /etc/systemd/system/
systemctl daemon-reload
install -d -m 755 "$SITES"
# configure.sh adds our own file to that folder.
if [ -n "$new_caddy" ]; then echo "$IMPORT" > /etc/caddy/Caddyfile; systemctl restart caddy; fi

if [ -n "$shared" ]; then
  echo "== Other programs"
  after=$(others)
  if changed=$(comm -23 <(echo "$before") <(echo "$after")) && [ -n "$changed" ]; then echo "WARNING: these were stopped or restarted:"; echo "$changed"; exit 1; fi
  echo "None was stopped or restarted."
  echo "Done. The firewall and SSH were not changed. Next: fill in /etc/brightside/settings.env (see server/README.md)."
  exit 0
fi

echo "== Firewall and updates"
ufw --force reset > /dev/null
ufw default deny incoming > /dev/null; ufw default allow outgoing > /dev/null
ufw allow from "$ADMIN_IP" to any port 22 proto tcp > /dev/null
ufw allow 80/tcp > /dev/null; ufw allow 443/tcp > /dev/null
ufw --force enable
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
# Passwords over SSH are turned off only if a key is already in use, so nobody is locked out.
if [ -s "/home/${SUDO_USER:-none}/.ssh/authorized_keys" ]; then
  echo "PasswordAuthentication no" > /etc/ssh/sshd_config.d/10-brightside.conf
  systemctl reload ssh
else
  echo "NOTE: no SSH key found for ${SUDO_USER:-the current user}, so password logins stay on. Add a key and run this again."
fi
echo "Done. Next: fill in /etc/brightside/settings.env (see server/README.md)."
