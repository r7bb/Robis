#!/usr/bin/env sh
# Back up a Robis copy running on this computer (docs/DEPLOY.md, "Backups
# from your own computer"): its database, as pg_dump's own format, and its
# uploaded files, kept in a folder only this user can open.
#
#   sh scripts/deploy/backup.sh           back up now, keeping the newest 14
#   sh scripts/deploy/backup.sh check     restore the newest into a
#                                         throwaway database and count it
#   sh scripts/deploy/backup.sh due       back up only if none in 24 hours
#                                         (what `tunnel.sh watch` runs)
#
# The backups hold everything the copy holds: names, email addresses,
# password hashes, messages and files. They stay on this computer unless
# ROBIS_BACKUP_DIR points elsewhere; a folder another service syncs off the
# machine protects against losing the computer too.
set -eu

PROJECT="${BACKUP_PROJECT:-robis-public}"
DIR="${ROBIS_BACKUP_DIR:-$HOME/Backups/Robis}"
KEEP=14
# The image the stack runs, so a restore uses the same Postgres.
POSTGRES_IMAGE='postgres:18.6-alpine@sha256:77f585114c32fbca283dc835b0596f4e52b51b4c6662d7810b2f4084f60a1873'
READY_WAIT_S=60

newest() {
  find "$DIR" -maxdepth 1 -name "$PROJECT-*.dump" -type f 2>/dev/null | sort | tail -n 1
}

backup() {
  umask 077
  mkdir -p "$DIR"
  chmod 700 "$DIR"
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  db="$DIR/$PROJECT-$stamp.dump"
  files="$DIR/$PROJECT-$stamp-uploads.tar"
  # Written beside, then moved: a dump cut short is never taken for one.
  docker exec "$PROJECT-postgres-1" pg_dump -U robis -d robis --format=custom > "$db.part"
  mv "$db.part" "$db"
  docker exec "$PROJECT-s3-1" tar -C /home/cnb -cf - store > "$files.part"
  mv "$files.part" "$files"
  prune
  echo "$(date -u +%FT%TZ) backed up $PROJECT: $(du -h "$db" | cut -f1) database, $(du -h "$files" | cut -f1) files, in $DIR"
}

# The newest KEEP backups stay; older ones go, the files with their dump.
prune() {
  find "$DIR" -maxdepth 1 -name "$PROJECT-*.dump" -type f | sort -r | tail -n "+$((KEEP + 1))" |
    while IFS= read -r old; do
      rm -f "$old" "${old%.dump}-uploads.tar"
    done
}

# A backup nobody has restored is a hope, not a backup: restore the newest
# into a throwaway Postgres, count what came back, and throw it away.
check() {
  dump="${1:-$(newest)}"
  [ -n "$dump" ] && [ -f "$dump" ] || {
    echo "No backup to check in $DIR." >&2
    exit 1
  }
  name="robis-restore-check-$$"
  docker run -d --rm --name "$name" -e POSTGRES_PASSWORD=restore-check "$POSTGRES_IMAGE" > /dev/null
  trap 'docker stop "$name" > /dev/null 2>&1 || true' EXIT INT TERM
  waited=0
  until docker exec "$name" pg_isready -U postgres -q 2> /dev/null; do
    sleep 2
    waited=$((waited + 2))
    [ "$waited" -lt "$READY_WAIT_S" ] || {
      echo "The throwaway Postgres did not start." >&2
      exit 1
    }
  done
  # The image says ready once before its first-run restart; wait that out.
  sleep 3
  docker exec "$name" createdb -U postgres robis
  # Roles and grants belong to the running copy, not to a restore.
  docker exec -i "$name" pg_restore -U postgres -d robis --no-owner --no-privileges --exit-on-error < "$dump"
  counts="$(docker exec "$name" psql -U postgres -d robis -Atc \
    "select (select count(*) from users) || ' accounts, ' || (select count(*) from workspaces) || ' workspaces, ' || (select count(*) from issues) || ' issues, ' || (select count(*) from information_schema.tables where table_schema = 'public') || ' tables'")"
  echo "Restored $(basename "$dump"): $counts."
}

due() {
  if [ -n "$(find "$DIR" -maxdepth 1 -name "$PROJECT-*.dump" -type f -mtime -1 2>/dev/null)" ]; then
    return 0
  fi
  backup
}

case "${1:-}" in
  '') backup ;;
  check) check "${2:-}" ;;
  due) due ;;
  *)
    echo "Usage: sh scripts/deploy/backup.sh [check [file]|due]" >&2
    exit 2
    ;;
esac
