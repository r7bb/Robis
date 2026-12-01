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
# A fixed address instead, through a named tunnel on a free Cloudflare
# account (docs/DEPLOY.md, "A fixed address"); the token is asked for
# without echoing it, or read from TUNNEL_TOKEN, never from the arguments:
#
#   sh scripts/deploy/tunnel.sh use-domain robis.example.org
#
# Optional on the first start:
#   TUNNEL_ALLOWED_MAIL='a@example.com,*@example.org'  only these may reach it
#   HEALTH_OPERATORS=you@example.com                   who sees server health
#   ROBIS_DOMAIN=robis.example.org with TUNNEL_TOKEN   a fixed address at once
#
# The first start writes deploy/.env.tunnel (git ignores it) with fresh
# random passwords and keys; later starts keep them. The stack is its own
# compose project, "robis-public", with its own database: the demo stack's
# data is never behind the tunnel. Nothing is published on this computer.
# Robis is online only while this computer is awake and Docker is running,
# and a quick tunnel's address changes whenever it restarts (the computer's
# own restarts too): run `start` again then, and it picks up the new one.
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
# A domain of one's own: lowercase labels, a dot between each, no port.
DOMAIN_PATTERN='^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'
# A named tunnel's token is base64 text; nothing else may reach the env file.
# (macOS grep allows no bound over 255, so the upper one is checked apart.)
TOKEN_PATTERN='^[A-Za-z0-9+/=_-]{50,}$'
TOKEN_MAX_CHARS=4096

# A named tunnel (a fixed address) once the env file holds its token.
named_mode() {
  [ -f "$ENV_FILE" ] && [ -n "$(env_value "$ENV_FILE" TUNNEL_TOKEN)" ]
}

compose() {
  if named_mode; then
    set -- -f deploy/compose.tunnel-named.yaml "$@"
  fi
  docker compose -p "$PROJECT" --env-file "$ENV_FILE" \
    -f deploy/compose.yaml -f deploy/compose.server.yaml \
    -f deploy/compose.tunnel.yaml "$@"
}

refuse_bad_domain() {
  if ! printf '%s' "$1" | grep -Eq "$DOMAIN_PATTERN"; then
    echo "\"$1\" is not a domain: lowercase, such as robis.example.org, no scheme or path." >&2
    exit 2
  fi
  case "$1" in
    *.trycloudflare.com | trycloudflare.com)
      echo "A trycloudflare.com address is a quick tunnel's; use start for that." >&2
      exit 2
      ;;
  esac
}

refuse_bad_token() {
  if [ "${#1}" -gt "$TOKEN_MAX_CHARS" ] || ! printf '%s' "$1" | grep -Eq "$TOKEN_PATTERN"; then
    echo "That does not look like a tunnel token: copy it from Cloudflare's dashboard whole." >&2
    exit 2
  fi
}

# The token from TUNNEL_TOKEN, or asked for at a terminal without echoing it,
# so it stays out of the arguments, the process list and the shell history.
read_token() {
  if [ -z "${TUNNEL_TOKEN:-}" ] && [ -t 0 ]; then
    printf 'Tunnel token (not shown): ' >&2
    # Echo comes back however the read ends, Ctrl-C included.
    trap 'stty echo' EXIT INT TERM
    stty -echo
    IFS= read -r TUNNEL_TOKEN || true
    stty echo
    trap - EXIT INT TERM
    echo >&2
  fi
  : "${TUNNEL_TOKEN:?the tunnel token, from the Cloudflare dashboard}"
  refuse_bad_token "$TUNNEL_TOKEN"
}

tunnel_settings() {
  {
    setting ROBIS_HOST "${ROBIS_DOMAIN:-$PENDING_HOST}"
    setting TUNNEL_TOKEN "${ROBIS_DOMAIN:+$TUNNEL_TOKEN}"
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
  if [ -n "${ROBIS_DOMAIN:-}" ]; then
    refuse_bad_domain "$ROBIS_DOMAIN"
    read_token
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

# A named tunnel says it is connected once Cloudflare has taken it; with a
# token Cloudflare refuses it never does, and nothing would answer at the
# address, so the start stops there instead of saying Robis is online.
wait_for_connection() {
  waited=0
  while [ "$waited" -lt "$ADDRESS_WAIT_S" ]; do
    container="$(compose ps -q tunnel)"
    if [ -n "$container" ]; then
      started="$(docker inspect -f '{{.State.StartedAt}}' "$container")"
      if compose logs --no-log-prefix --since "$started" tunnel 2>/dev/null |
        grep -Eq '^[0-9T:.Z-]+ INF Registered tunnel connection '; then
        return 0
      fi
    fi
    sleep 3
    waited=$((waited + 3))
  done
  echo "The named tunnel did not connect in ${ADDRESS_WAIT_S}s. Its last words:" >&2
  compose logs --no-log-prefix --tail 3 tunnel >&2 || true
  echo "Check the token, and the tunnel's public hostname in Cloudflare's dashboard." >&2
  return 1
}

# One setting replaced in the env file, every other line kept: rewritten
# whole into a file only this user can read, then moved over.
replace_setting() {
  tmp="$ENV_FILE.tmp"
  rm -f "$tmp"
  (umask 077 && grep -v "^$1=" "$ENV_FILE" > "$tmp" || true)
  setting "$1" "$2" >> "$tmp"
  mv "$tmp" "$ENV_FILE"
}

warn_if_lock_changed() {
  if [ -n "${TUNNEL_ALLOWED_MAIL+set}" ] &&
    [ "$TUNNEL_ALLOWED_MAIL" != "$(env_value "$ENV_FILE" TUNNEL_ALLOWED_MAIL)" ]; then
    echo "TUNNEL_ALLOWED_MAIL is read on the first start only; change it in $ENV_FILE." >&2
  fi
}

# A quick tunnel's address is read once it is up; a named one's is fixed.
# Only the address goes to standard output, for the caller to capture.
start_tunnel() {
  compose up -d --no-deps tunnel >&2
  if named_mode; then
    wait_for_connection
    env_value "$ENV_FILE" ROBIS_HOST
    return 0
  fi
  quick_host="$(wait_for_address)"
  if [ "$(env_value "$ENV_FILE" ROBIS_HOST)" != "$quick_host" ]; then
    replace_setting ROBIS_HOST "$quick_host"
  fi
  echo "$quick_host"
}

start() {
  if [ -f "$ENV_FILE" ]; then warn_if_lock_changed; else first_start; fi
  host="$(start_tunnel)"
  compose up -d --build --wait
  echo
  echo "Robis is online at https://$host"
  echo "Invite code to share: $(env_value "$ENV_FILE" SIGNUP_INVITE_CODES)"
  allowed="$(env_value "$ENV_FILE" TUNNEL_ALLOWED_MAIL)"
  if [ -n "$allowed" ] && named_mode; then
    echo "TUNNEL_ALLOWED_MAIL does nothing on a fixed address: Cloudflare Access does that (docs/DEPLOY.md)."
  elif [ -n "$allowed" ]; then
    echo "Only these may reach it: $allowed"
  fi
  echo "It stays online while this computer is awake; 'caffeinate -is' in a terminal keeps it so."
}

# Move to a fixed address: the domain and the tunnel's token join the env
# file; every password, key and the database stay as they are.
use_domain() {
  refuse_bad_domain "$1"
  if [ ! -f "$ENV_FILE" ]; then
    ROBIS_DOMAIN="$1"
    start
    return 0
  fi
  read_token
  replace_setting TUNNEL_TOKEN "$TUNNEL_TOKEN"
  replace_setting ROBIS_HOST "$1"
  start
}

case "${1:-}" in
  start) start ;;
  stop) compose stop ;;
  use-domain) use_domain "${2:?the domain, such as robis.example.org}" ;;
  address)
    if [ ! -f "$ENV_FILE" ]; then
      echo "Not started yet." >&2
      exit 1
    fi
    echo "https://$(env_value "$ENV_FILE" ROBIS_HOST)"
    echo "Invite code: $(env_value "$ENV_FILE" SIGNUP_INVITE_CODES)"
    ;;
  *)
    echo "Usage: sh scripts/deploy/tunnel.sh start|stop|address|use-domain <domain>" >&2
    exit 2
    ;;
esac
