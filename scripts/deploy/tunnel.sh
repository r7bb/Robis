#!/usr/bin/env sh
# Put Robis online from this computer, for free, through a Cloudflare quick
# tunnel (docs/DEPLOY.md, "From your own computer"). From the repository's
# root:
#
#   SMTP_HOST=smtp-relay.brevo.com SMTP_USER=... SMTP_PASS=... \
#   MAIL_FROM='Robis <you@example.com>' sh scripts/deploy/tunnel.sh start
#
#   sh scripts/deploy/tunnel.sh address   the address and the invite code
#   sh scripts/deploy/tunnel.sh stop      take it offline; the data stays
#
# Optional on the first start:
#   TUNNEL_ALLOWED_MAIL='a@example.com,*@example.org'  only these may reach it
#   HEALTH_OPERATORS=you@example.com                   who sees server health
#
# The first start writes deploy/.env.tunnel (git ignores it) with fresh
# random passwords and keys; later starts keep them. The stack is its own
# compose project, "robis-public", with its own database: the demo stack's
# data is never behind the tunnel. Nothing is published on this computer.
# Robis is online only while this computer is awake and Docker is running,
# and the address changes whenever the tunnel restarts (the computer's own
# restarts too): run `start` again then, and it picks up the new one.
set -eu
. scripts/deploy/secrets.sh

# Overridable only to try the script without touching the real one.
PROJECT="${TUNNEL_PROJECT:-robis-public}"
ENV_FILE="${TUNNEL_ENV_FILE:-deploy/.env.tunnel}"
PENDING_HOST=pending.invalid
# Long enough for Cloudflare to hand out an address on a slow network.
ADDRESS_WAIT_S=90
# Addresses and *@domain wildcards, comma-separated, nothing else: the value
# becomes part of cloudflared's command line.
ALLOWED_MAIL_PATTERN='^[A-Za-z0-9@.*,_+-]+$'
TUNNEL_HOST_PATTERN='^[a-z0-9-]+\.trycloudflare\.com$'

compose() {
  docker compose -p "$PROJECT" --env-file "$ENV_FILE" \
    -f deploy/compose.yaml -f deploy/compose.server.yaml \
    -f deploy/compose.tunnel.yaml "$@"
}

tunnel_settings() {
  {
    setting ROBIS_HOST "$PENDING_HOST"
    # The server layer asks for it; behind the tunnel Cloudflare holds the
    # certificate and nothing reads it.
    setting ACME_EMAIL unused-behind-a-tunnel@robis.invalid
    setting HEALTH_OPERATORS "${HEALTH_OPERATORS:-}"
    setting TUNNEL_ALLOWED_MAIL "${TUNNEL_ALLOWED_MAIL:-}"
  } >> "$1"
  write_mail "$1"
  write_secrets "$1"
}

first_start() {
  : "${SMTP_HOST:?SMTP_HOST, the mail provider, such as smtp-relay.brevo.com}"
  : "${MAIL_FROM:?MAIL_FROM, the sender, such as Robis <you@example.com>}"
  if [ -n "${TUNNEL_ALLOWED_MAIL:-}" ] &&
    ! printf '%s' "$TUNNEL_ALLOWED_MAIL" | grep -Eq "$ALLOWED_MAIL_PATTERN"; then
    echo "TUNNEL_ALLOWED_MAIL takes addresses and *@domain, comma-separated, no spaces." >&2
    exit 2
  fi
  write_env_file_with tunnel_settings "$ENV_FILE"
  echo "Wrote $ENV_FILE (kept on this computer only)."
}

# The address Cloudflare gave the tunnel since it last started, read only
# from its own banner line (timestamp, INF, a framed URL and nothing else),
# never from a line a request could have put words in.
tunnel_address() {
  container="$(compose ps -q tunnel)"
  [ -n "$container" ] || return 0
  started="$(docker inspect -f '{{.State.StartedAt}}' "$container")"
  compose logs --no-log-prefix --since "$started" tunnel 2>/dev/null |
    grep -E '^[0-9T:.Z-]+ INF \|[[:space:]]+https://[a-z0-9-]+\.trycloudflare\.com[[:space:]]+\|$' |
    head -n 1 | grep -o -E '[a-z0-9-]+\.trycloudflare\.com' || true
}

wait_for_address() {
  waited=0
  while [ "$waited" -lt "$ADDRESS_WAIT_S" ]; do
    host="$(tunnel_address)"
    if printf '%s' "$host" | grep -Eq "$TUNNEL_HOST_PATTERN"; then
      echo "$host"
      return 0
    fi
    sleep 3
    waited=$((waited + 3))
  done
  echo "No tunnel address after ${ADDRESS_WAIT_S}s; see: docker compose -p $PROJECT logs tunnel" >&2
  return 1
}

# Every service reads its origin from ROBIS_HOST; rewritten whole, mode kept.
set_host() {
  tmp="$ENV_FILE.tmp"
  rm -f "$tmp"
  (umask 077 && grep -v '^ROBIS_HOST=' "$ENV_FILE" > "$tmp")
  setting ROBIS_HOST "$1" >> "$tmp"
  mv "$tmp" "$ENV_FILE"
}

warn_if_lock_changed() {
  if [ -n "${TUNNEL_ALLOWED_MAIL+set}" ] &&
    [ "$TUNNEL_ALLOWED_MAIL" != "$(env_value "$ENV_FILE" TUNNEL_ALLOWED_MAIL)" ]; then
    echo "TUNNEL_ALLOWED_MAIL is read on the first start only; change it in $ENV_FILE." >&2
  fi
}

start() {
  if [ -f "$ENV_FILE" ]; then warn_if_lock_changed; else first_start; fi
  compose up -d --no-deps tunnel
  host="$(wait_for_address)"
  if [ "$(env_value "$ENV_FILE" ROBIS_HOST)" != "$host" ]; then
    set_host "$host"
  fi
  compose up -d --build --wait
  echo
  echo "Robis is online at https://$host"
  echo "Invite code to share: $(env_value "$ENV_FILE" SIGNUP_INVITE_CODES)"
  allowed="$(env_value "$ENV_FILE" TUNNEL_ALLOWED_MAIL)"
  if [ -n "$allowed" ]; then
    echo "Only these may reach it: $allowed"
  fi
  echo "It stays online while this computer is awake; 'caffeinate -is' in a terminal keeps it so."
}

case "${1:-}" in
  start) start ;;
  stop) compose stop ;;
  address)
    if [ ! -f "$ENV_FILE" ]; then
      echo "Not started yet." >&2
      exit 1
    fi
    echo "https://$(env_value "$ENV_FILE" ROBIS_HOST)"
    echo "Invite code: $(env_value "$ENV_FILE" SIGNUP_INVITE_CODES)"
    ;;
  *)
    echo "Usage: sh scripts/deploy/tunnel.sh start|stop|address" >&2
    exit 2
    ;;
esac
