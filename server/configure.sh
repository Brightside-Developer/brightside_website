#!/bin/bash
# Turns /etc/brightside/settings.env into one settings file per program, so each sees only what it needs.
# Creates the passwords and keys the first time and keeps them afterwards. Run again after changing a setting,
# then restart the programs. A changed address or key also needs deploy.sh, because the site is built with them.
set -euo pipefail
umask 077
CONF=${CONF:-/etc/brightside}
LIB=${LIB:-/opt/brightside}

[ -f "$CONF/settings.env" ] || { echo "Missing $CONF/settings.env. Copy server/settings.example.env there first."; exit 1; }

if [ ! -f "$CONF/secrets.env" ]; then
  python3 - > "$CONF/secrets.env.new" <<'PY'
import base64, hashlib, hmac, json, secrets, time
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
key = secrets.token_hex(32)
def token(role):
    now = int(time.time())
    body = b64(b'{"alg":"HS256","typ":"JWT"}') + "." + b64(json.dumps({"role": role, "iss": "brightside", "iat": now, "exp": now + 5 * 365 * 86400}).encode())
    return body + "." + b64(hmac.new(key.encode(), body.encode(), hashlib.sha256).digest())
print(f"JWT_SECRET={key}")
print(f"ANON_KEY={token('anon')}")
print(f"SERVICE_KEY={token('service_role')}")
for name in ("AUTH_DB_PASSWORD", "REST_DB_PASSWORD", "SIGNUP_FORM_SECRET"):
    print(f"{name}={secrets.token_hex(32)}")
PY
  mv "$CONF/secrets.env.new" "$CONF/secrets.env"
  echo "Created $CONF/secrets.env"
fi

set -a; . "$CONF/settings.env"; . "$CONF/secrets.env"; set +a
for v in WEB_HOSTS SITE_URL SIMULATOR_URL API_HOST SMTP_HOST MAIL_FROM_EMAIL; do
  [ -n "${!v:-}" ] || { echo "$v is empty in $CONF/settings.env"; exit 1; }
done
API_LOCAL=${API_LOCAL:-http://127.0.0.1:8000}
API_PUBLIC=${API_PUBLIC:-https://$API_HOST}
WEB_LOCAL=${WEB_LOCAL:-http://127.0.0.1:3000}
DB=${DB_ADDRESS:-127.0.0.1:5432}
GOOGLE=$([ -n "${GOOGLE_CLIENT_ID:-}" ] && echo true || echo false)

# Read by systemd and by import.sh, so every value is quoted, and " \ $ ` inside a value are escaped.
put() { # file, then NAME=value ...
  local file=$1 pair v; shift
  : > "$file.new"
  for pair in "$@"; do v=${pair#*=}; v=$(printf %s "$v" | sed 's/["\\$`]/\\&/g'); printf '%s="%s"\n' "${pair%%=*}" "$v" >> "$file.new"; done
  mv "$file.new" "$file"
}

put "$CONF/rest.env" \
  "PGRST_DB_URI=postgres://authenticator:$REST_DB_PASSWORD@$DB/brightside" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon \
  "PGRST_JWT_SECRET=$JWT_SECRET" PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=3001 PGRST_DB_POOL=20 PGRST_DB_MAX_ROWS=1000 PGRST_OPENAPI_MODE=disabled

# Rate limits are per visitor address for 5 minutes. A whole school can share one address, so they are well above the defaults.
put "$CONF/auth.env" \
  "DATABASE_URL=postgres://supabase_auth_admin:$AUTH_DB_PASSWORD@$DB/brightside" GOTRUE_DB_DRIVER=postgres DB_NAMESPACE=auth GOTRUE_DB_MAX_POOL_SIZE=10 "GOTRUE_DB_MIGRATIONS_PATH=$LIB/auth/migrations" \
  GOTRUE_API_HOST=127.0.0.1 PORT=9999 "API_EXTERNAL_URL=$API_PUBLIC/auth/v1" "GOTRUE_SITE_URL=$SITE_URL" "GOTRUE_URI_ALLOW_LIST=$SITE_URL/**,$SIMULATOR_URL/**" \
  "GOTRUE_JWT_SECRET=$JWT_SECRET" GOTRUE_JWT_EXP=3600 GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_JWT_ADMIN_ROLES=service_role "GOTRUE_JWT_ISSUER=$API_PUBLIC/auth/v1" \
  GOTRUE_CORS_ALLOWED_HEADERS=apikey GOTRUE_DISABLE_SIGNUP=false GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_EXTERNAL_PHONE_ENABLED=false GOTRUE_MAILER_AUTOCONFIRM=false \
  "GOTRUE_MAILER_TEMPLATES_RECOVERY=$WEB_LOCAL/email/recovery.html" "GOTRUE_MAILER_SUBJECTS_RECOVERY=Choose a new Brightside Finance password" GOTRUE_MAILER_OTP_EXP=3600 \
  GOTRUE_MAILER_URLPATHS_CONFIRMATION=/auth/v1/verify GOTRUE_MAILER_URLPATHS_RECOVERY=/auth/v1/verify GOTRUE_MAILER_URLPATHS_EMAIL_CHANGE=/auth/v1/verify GOTRUE_MAILER_URLPATHS_INVITE=/auth/v1/verify \
  "GOTRUE_SMTP_HOST=$SMTP_HOST" "GOTRUE_SMTP_PORT=${SMTP_PORT:-587}" "GOTRUE_SMTP_USER=${SMTP_USER:-}" "GOTRUE_SMTP_PASS=${SMTP_PASS:-}" "GOTRUE_SMTP_ADMIN_EMAIL=$MAIL_FROM_EMAIL" "GOTRUE_SMTP_SENDER_NAME=${MAIL_FROM_NAME:-}" \
  "GOTRUE_EXTERNAL_GOOGLE_ENABLED=$GOOGLE" "GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID:-}" "GOTRUE_EXTERNAL_GOOGLE_SECRET=${GOOGLE_SECRET:-}" "GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI=$API_PUBLIC/auth/v1/callback" \
  GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED=true GOTRUE_SECURITY_REFRESH_TOKEN_REUSE_INTERVAL=10 \
  GOTRUE_RATE_LIMIT_HEADER=X-Real-Ip GOTRUE_RATE_LIMIT_TOKEN_REFRESH=3000 GOTRUE_RATE_LIMIT_VERIFY=300 GOTRUE_RATE_LIMIT_OTP=100 GOTRUE_RATE_LIMIT_EMAIL_SENT=100

# build.env is public: it ends up in the pages. web.env is not.
put "$CONF/build.env" "NEXT_PUBLIC_SUPABASE_URL=$API_PUBLIC" "NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON_KEY" "NEXT_PUBLIC_SITE_URL=$SITE_URL" "NEXT_PUBLIC_SIMULATOR_URL=$SIMULATOR_URL"
put "$CONF/web.env" "API_URL=$API_LOCAL" "API_SECRET_KEY=$SERVICE_KEY" "SIGNUP_FORM_SECRET=$SIGNUP_FORM_SECRET"

put "$CONF/updater.env" "API_URL=$API_LOCAL" "API_SECRET_KEY=$SERVICE_KEY" "ALERT_WEBHOOK_URL=${ALERT_WEBHOOK_URL:-}"
put "$CONF/mailer.env" "API_URL=$API_LOCAL" "API_SECRET_KEY=$SERVICE_KEY" "SITE_URL=$SITE_URL" "SMTP_HOST=$SMTP_HOST" "SMTP_PORT=${SMTP_PORT:-587}" "SMTP_USER=${SMTP_USER:-}" "SMTP_PASS=${SMTP_PASS:-}" \
  "MAIL_FROM=${MAIL_FROM_NAME:-Brightside Finance} <$MAIL_FROM_EMAIL>" "MAIL_REPLY_TO=${MAIL_REPLY_TO:-}" "EMAILS_PER_HOUR=${EMAILS_PER_HOUR:-90}"
put "$CONF/backup.env" "BACKUP_CONTAINER_URL=${BACKUP_CONTAINER_URL:-}"
put "$CONF/alert.env" "ALERT_WEBHOOK_URL=${ALERT_WEBHOOK_URL:-}"
echo "Settings written to $CONF"

# Our own file next to any other sites here. If Caddy does not accept it, the earlier file comes back and nothing else is affected.
SITES=${SITES:-/etc/caddy/sites}
if [ -d "$SITES" ]; then
  file=$SITES/brightside.caddy
  old=$(mktemp); had=; [ ! -f "$file" ] || { had=yes; cp "$file" "$old"; }
  undo() { if [ -n "$had" ]; then install -m 644 "$old" "$file"; else rm -f "$file"; fi; rm -f "$old"; echo "Caddy did not accept our web settings, so they were taken out again. Other sites are not affected."; exit 1; }
  text=$(<"$(dirname "$0")/Caddyfile")
  text=${text//__WEB_HOSTS__/"$WEB_HOSTS"}; text=${text//__API_HOST__/"$API_HOST"}
  text=${text//__TLS__/"${ACME_EMAIL:+tls $ACME_EMAIL}"}
  printf '%s\n' "$text" > "$file.new"; chmod 644 "$file.new"; mv "$file.new" "$file"
  caddy validate --config /etc/caddy/Caddyfile > /dev/null 2>"$old.log" || { tail -3 "$old.log"; rm -f "$old.log"; undo; }
  rm -f "$old.log"
  # A reload keeps other sites online. A restart would not.
  if systemctl is-active -q caddy; then systemctl reload caddy || undo; fi
  rm -f "$old"
  echo "Web addresses written to $file"
fi
