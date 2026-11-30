#!/usr/bin/env sh
# Put Robis on one fresh Ubuntu server, for free (docs/DEPLOY.md, "Running it
# for free"). Run on the server, from the repository's root, once:
#
#   ROBIS_HOST=1-2-3-4.sslip.io ACME_EMAIL=you@example.com \
#   SMTP_HOST=smtp-relay.brevo.com SMTP_USER=... SMTP_PASS=... \
#   MAIL_FROM='Robis <you@example.com>' sh scripts/deploy/server-setup.sh
#
# It installs Docker if it is missing, writes deploy/.env.server with fresh
# random passwords and keys (only if that file is not there yet, so running
# it again keeps them), and starts the stack. It prints the address and the
# invite code to share; it never prints any other secret.
set -eu

: "${ROBIS_HOST:?ROBIS_HOST, the address: a domain, or the IP as 1-2-3-4.sslip.io}"
: "${ACME_EMAIL:?ACME_EMAIL, where the certificate authority may write}"
: "${SMTP_HOST:?SMTP_HOST, the mail provider, such as smtp-relay.brevo.com}"
: "${MAIL_FROM:?MAIL_FROM, the sender, such as Robis <you@example.com>}"

if ! command -v docker >/dev/null 2>&1; then
  echo "Installing Docker..."
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$(id -un)"
fi

ENV_FILE=deploy/.env.server
if [ ! -f "$ENV_FILE" ]; then
  random() { openssl rand -base64 32 | tr -d '\n'; }
  hexed() { openssl rand -hex 24; }
  code="$(openssl rand -base64 18 | tr '+/' '-_' | tr -d '=\n')"
  umask 077
  cat > "$ENV_FILE" <<SECRETS
ROBIS_HOST=$ROBIS_HOST
ACME_EMAIL=$ACME_EMAIL
DB_OWNER_PASSWORD=$(hexed)
APP_DB_PASSWORD=$(hexed)
ML_DB_PASSWORD=$(hexed)
GATEWAY_DB_PASSWORD=$(hexed)
WORKER_DB_PASSWORD=$(hexed)
ERASER_DB_PASSWORD=$(hexed)
AUDIT_HMAC_KEYS=server1:$(random)
TWO_FACTOR_KEY=$(random)
ML_TOKEN=$(hexed)
SMTP_HOST=$SMTP_HOST
SMTP_PORT=${SMTP_PORT:-587}
SMTP_USER=${SMTP_USER:-}
SMTP_PASS=${SMTP_PASS:-}
MAIL_FROM=$MAIL_FROM
SIGNUP_INVITE_CODES=$code
HEALTH_OPERATORS=$ACME_EMAIL
SECRETS
  echo "Wrote $ENV_FILE (kept on this server only)."
fi

sudo docker compose --env-file "$ENV_FILE" \
  -f deploy/compose.yaml -f deploy/compose.server.yaml up -d --build --wait

echo
echo "Robis is up at https://$(grep '^ROBIS_HOST=' "$ENV_FILE" | cut -d= -f2)"
echo "Invite code to share: $(grep '^SIGNUP_INVITE_CODES=' "$ENV_FILE" | cut -d= -f2)"
