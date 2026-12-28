# Fresh passwords and keys, and the mail settings, for a Robis deployment;
# shared by server-setup.sh and tunnel.sh. Sourced, not run:
# `. scripts/deploy/secrets.sh`, then `setting`, `write_mail FILE` and
# `write_secrets FILE` append to FILE. Every secret is random, made here and
# never printed; the invite code is the one value meant to be shared.

# One random value from openssl, or a refusal: an empty password must never
# reach the file, where a later run would keep it.
fresh() {
  value="$(openssl rand "$@" | tr -d '\n')"
  if [ -z "$value" ]; then
    echo "openssl gave no random value; nothing was written." >&2
    return 1
  fi
  printf '%s' "$value"
}

# One line of a compose env file, in single quotes, which compose reads
# literally: no `$` expansion, no `#` comment, whatever was typed. A single
# quote or a line break would end the value early, so either is refused.
setting() {
  case "$2" in
    *"'"* | *'
'*)
      echo "$1 must not contain a single quote or a line break." >&2
      return 1
      ;;
  esac
  printf "%s='%s'\n" "$1" "$2"
}

# The mail provider's settings, from the environment the caller checked.
write_mail() {
  {
    setting SMTP_HOST "$SMTP_HOST"
    setting SMTP_PORT "${SMTP_PORT:-587}"
    setting SMTP_USER "${SMTP_USER:-}"
    setting SMTP_PASS "${SMTP_PASS:-}"
    setting MAIL_FROM "$MAIL_FROM"
  } >> "$1"
}

write_secrets() {
  db_owner="$(fresh -hex 24)"
  app_db="$(fresh -hex 24)"
  ml_db="$(fresh -hex 24)"
  gateway_db="$(fresh -hex 24)"
  worker_db="$(fresh -hex 24)"
  eraser_db="$(fresh -hex 24)"
  audit_key="$(fresh -base64 32)"
  two_factor_key="$(fresh -base64 32)"
  ml_token="$(fresh -hex 24)"
  proof_key="$(fresh -base64 32)"
  code_bytes="$(fresh -base64 18)"
  code="$(printf '%s' "$code_bytes" | tr '+/' '-_' | tr -d '=')"
  cat >> "$1" <<SECRETS
DB_OWNER_PASSWORD=$db_owner
APP_DB_PASSWORD=$app_db
ML_DB_PASSWORD=$ml_db
GATEWAY_DB_PASSWORD=$gateway_db
WORKER_DB_PASSWORD=$worker_db
ERASER_DB_PASSWORD=$eraser_db
AUDIT_HMAC_KEYS=server1:$audit_key
TWO_FACTOR_KEY=$two_factor_key
ML_TOKEN=$ml_token
PROOF_SIGNING_KEY=$proof_key
SIGNUP_INVITE_CODES=$code
SECRETS
}

# Secrets added to Robis after FILE was first written, appended once each
# when missing; nothing already there is read out, changed or printed. Today:
# the key proof of work pages are signed with (32 random bytes, an Ed25519
# seed), without which publishing them stays off.
add_missing_secrets() {
  if ! grep -q '^PROOF_SIGNING_KEY=' "$1"; then
    proof_key="$(fresh -base64 32)" || return 1
    (umask 077 && setting PROOF_SIGNING_KEY "$proof_key" >> "$1")
  fi
}

# Write a new env file whole or not at all: the lines go to FILE.new,
# readable only by this user, and replace FILE only once complete. The
# caller names a function that appends every line to the file it is given.
write_env_file_with() {
  partial="$2.new"
  rm -f "$partial"
  (umask 077 && : > "$partial")
  "$1" "$partial"
  mv "$partial" "$2"
}

# One setting of an env file, without the quotes `setting` put round it.
env_value() {
  grep "^$2=" "$1" | tail -n 1 | cut -d= -f2- | sed "s/^'\(.*\)'\$/\1/"
}
