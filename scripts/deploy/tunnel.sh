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
#   sh scripts/deploy/tunnel.sh watch     keep it online: restart a stuck tunnel
#   sh scripts/deploy/tunnel.sh install-watch | uninstall-watch
#                                         the same, from login, kept running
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
# The ingress network's range, which the edge trusts forwarded addresses
# from: one private /24 to /30 in 10.0.0.0/8, never a list or a wider range.
SUBNET_PATTERN='^10\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}/(2[4-9]|30)$'
if [ -n "${TUNNEL_INGRESS_SUBNET:-}" ] &&
  ! printf '%s' "$TUNNEL_INGRESS_SUBNET" | grep -Eq "$SUBNET_PATTERN"; then
  echo "TUNNEL_INGRESS_SUBNET must be one range such as 10.213.48.0/29." >&2
  exit 2
fi
# How long the finished start waits for its own address to answer.
ANSWER_WAIT_S=60

# A named tunnel (a fixed address) once the env file holds its token.
named_mode() {
  [ -f "$ENV_FILE" ] && [ -n "$(env_value "$ENV_FILE" TUNNEL_TOKEN)" ]
}

compose() {
  if named_mode; then
    set -- -f deploy/compose.tunnel-named.yaml "$@"
  fi
  # The token comes from the env file only: one left in the shell from an
  # earlier run would otherwise win over it, unseen.
  env -u TUNNEL_TOKEN docker compose -p "$PROJECT" --env-file "$ENV_FILE" \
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
  case "$1" in
    *'
'*)
      echo "That does not look like a tunnel token: it has a line break in it." >&2
      exit 2
      ;;
  esac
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

# The names in name value pairs, as one alternation: ROBIS_HOST|TUNNEL_TOKEN.
setting_names() {
  while [ "$#" -ge 2 ]; do
    printf '%s' "$1"
    shift 2
    [ "$#" -ge 2 ] && printf '|'
  done
  return 0
}

# Settings replaced in the env file, given as name value pairs, every other
# line kept: rewritten whole into a file only this user can read, then moved
# over in one step. grep finding nothing to keep is fine; grep failing is
# not, and a result that lost the passwords is never moved over.
replace_settings() {
  tmp="$ENV_FILE.tmp"
  rm -f "$tmp"
  names="$(setting_names "$@")"
  status=0
  (umask 077 && grep -Ev "^($names)=" "$ENV_FILE" > "$tmp") || status=$?
  if [ "$status" -gt 1 ]; then
    rm -f "$tmp"
    echo "Could not read $ENV_FILE; it was left as it was." >&2
    exit 1
  fi
  while [ "$#" -ge 2 ]; do
    setting "$1" "$2" >> "$tmp"
    shift 2
  done
  if ! grep -q '^DB_OWNER_PASSWORD=' "$tmp"; then
    rm -f "$tmp"
    echo "The rewrite of $ENV_FILE lost its passwords; it was left as it was." >&2
    exit 1
  fi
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
    replace_settings ROBIS_HOST "$quick_host"
  fi
  echo "$quick_host"
}

# Connected is not the same as reachable: a public hostname pointing
# anywhere but http://edge:8080 connects and answers nothing. Only a warning,
# since a new domain can take a while to resolve on this computer.
answers() {
  waited=0
  while [ "$waited" -lt "$ANSWER_WAIT_S" ]; do
    if curl -fsS -m 10 -o /dev/null "https://$1/api/health" 2>/dev/null; then
      return 0
    fi
    sleep 5
    waited=$((waited + 5))
  done
  return 1
}

# The edge proxy reads its Caddyfile and routes once, as it starts, from
# files mounted in, and has no admin API to reload them; compose leaves it
# running when only those files changed (its image did not). True when what
# it runs is what is on disk now.
edge_current() {
  for pair in deploy/Caddyfile.tunnel:/etc/caddy/Caddyfile deploy/caddy-routes:/etc/caddy/routes; do
    compose exec -T edge cat "${pair#*:}" 2>/dev/null | cmp -s - "${pair%%:*}" || return 1
  done
}

start() {
  if [ -f "$ENV_FILE" ]; then warn_if_lock_changed; else first_start; fi
  add_missing_secrets "$ENV_FILE"
  host="$(start_tunnel)"
  # Each build named by when it was made, so pages left open on the old one
  # offer to reload (frontend/lib/build-version.ts). No commit is named.
  ROBIS_BUILD_ID="${ROBIS_BUILD_ID:-$(date -u +%Y%m%d%H%M%S)}"
  case "$ROBIS_BUILD_ID" in
    *[!A-Za-z0-9._-]* | "") echo "ROBIS_BUILD_ID may hold only letters, digits, dots, dashes and underscores" >&2; return 1 ;;
  esac
  export ROBIS_BUILD_ID
  compose up -d --build --wait
  # A new container mounts the files afresh; only then, so a deploy that
  # left them alone does not drop a connection.
  if ! edge_current; then compose up -d --force-recreate --no-deps --wait edge; fi
  echo
  if answers "$host"; then
    echo "Robis is online at https://$host"
  else
    echo "Started, but https://$host/api/health did not answer from here in ${ANSWER_WAIT_S}s."
    echo "Check the tunnel's public hostname in Cloudflare points at http://edge:8080."
  fi
  echo "Invite code to share: $(env_value "$ENV_FILE" SIGNUP_INVITE_CODES)"
  allowed="$(env_value "$ENV_FILE" TUNNEL_ALLOWED_MAIL)"
  if [ -n "$allowed" ] && named_mode; then
    echo "TUNNEL_ALLOWED_MAIL does nothing on a fixed address: Cloudflare Access does that (docs/DEPLOY.md)."
  elif [ -n "$allowed" ]; then
    echo "Only these may reach it: $allowed"
  fi
  echo "It stays online while this computer is awake; 'caffeinate -s' in a terminal keeps it so while charging."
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
  replace_settings TUNNEL_TOKEN "$TUNNEL_TOKEN" ROBIS_HOST "$1"
  start
}

# Seconds between looks at the tunnel's health, and the login item's name.
# A minute: the health check itself needs about that long to call a tunnel
# unhealthy, and each look wakes a laptop that would rather idle.
WATCH_EVERY_S=60
WATCH_LABEL=me.robis.tunnel-watch

# Keep Robis reachable: while the tunnel's health check says Cloudflare holds
# no live connection (after the computer slept, say), restart it; and back
# it up once a day. A fixed
# address survives that; a quick tunnel gets a new one, so it starts again.
# While this runs the computer is kept awake on mains power (`caffeinate -s`):
# on the battery it may sleep as usual, taking Robis offline until it wakes,
# so a laptop left open is not drained keeping the site up. To keep it up
# on the battery as well, set ROBIS_AWAKE_ON_BATTERY=1.
watch() {
  [ -f "$ENV_FILE" ] || {
    echo "Not started yet: run start first." >&2
    exit 1
  }
  if [ -z "${ROBIS_WATCH_AWAKE:-}" ] && command -v caffeinate >/dev/null 2>&1; then
    awake=-s
    [ "${ROBIS_AWAKE_ON_BATTERY:-}" = 1 ] && awake=-is
    ROBIS_WATCH_AWAKE=1 exec caffeinate "$awake" sh "$0" watch
  fi
  echo "$(date -u +%FT%TZ) watching the tunnel every ${WATCH_EVERY_S}s"
  container=''
  while :; do
    # Asking compose for the container is the slow part of a look, so it is
    # asked only when the container is not known yet or has gone away.
    if [ -z "$container" ] || ! health="$(docker inspect -f '{{.State.Health.Status}}' "$container" 2>/dev/null)"; then
      container="$(compose ps -q tunnel 2>/dev/null || true)"
      health=''
      if [ -n "$container" ]; then
        health="$(docker inspect -f '{{.State.Health.Status}}' "$container" 2>/dev/null || true)"
      fi
    fi
    if [ "$health" = unhealthy ]; then
      echo "$(date -u +%FT%TZ) the tunnel lost Cloudflare; restarting it"
      if named_mode; then docker restart "$container" > /dev/null || true; else start || true; fi
    fi
    # Once a day, the database and the uploads (scripts/deploy/backup.sh);
    # a failed one is said in the log and tried again next time round.
    if [ -n "$container" ]; then
      BACKUP_PROJECT="$PROJECT" sh scripts/deploy/backup.sh due ||
        echo "$(date -u +%FT%TZ) the daily backup failed; see above"
    fi
    sleep "$WATCH_EVERY_S"
  done
}

# The watch as a login item (launchd), started at login and restarted if it
# stops; its log is ~/Library/Logs/robis-tunnel-watch.log.
watch_plist() {
  echo "$HOME/Library/LaunchAgents/$WATCH_LABEL.plist"
}

install_watch() {
  repo="$(pwd)"
  log="$HOME/Library/Logs/robis-tunnel-watch.log"
  mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
  cat > "$(watch_plist)" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$WATCH_LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/sh</string><string>scripts/deploy/tunnel.sh</string><string>watch</string></array>
  <key>WorkingDirectory</key><string>$repo</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$PATH</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$log</string>
  <key>StandardErrorPath</key><string>$log</string>
</dict>
</plist>
PLIST
  launchctl bootout "gui/$(id -u)/$WATCH_LABEL" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$(watch_plist)"
  echo "Watching from login on; its log: $log"
}

uninstall_watch() {
  launchctl bootout "gui/$(id -u)/$WATCH_LABEL" 2>/dev/null || true
  rm -f "$(watch_plist)"
  echo "Watching from login off."
}

case "${1:-}" in
  watch) watch ;;
  install-watch) install_watch ;;
  uninstall-watch) uninstall_watch ;;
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
    echo "Usage: sh scripts/deploy/tunnel.sh start|stop|address|use-domain <domain>|watch|install-watch|uninstall-watch" >&2
    exit 2
    ;;
esac
