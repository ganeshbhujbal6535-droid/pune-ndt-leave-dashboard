#!/usr/bin/env bash
set -Eeuo pipefail
: "${BACKUP_ENCRYPTION_PASSPHRASE:?Set BACKUP_ENCRYPTION_PASSPHRASE}"
: "${RESTORE_TARGET_DB_URL:?Set RESTORE_TARGET_DB_URL to a separate non-production database}"
: "${RESTORE_TARGET_CONFIRM:?Set RESTORE_TARGET_CONFIRM=NON_PRODUCTION after verifying the target project}"
if [[ "$RESTORE_TARGET_CONFIRM" != "NON_PRODUCTION" ]]; then
  echo "Refusing restore: explicit NON_PRODUCTION confirmation is required." >&2; exit 2
fi
if [[ "$RESTORE_TARGET_DB_URL" == *"unhboqbvyzdkvfxwnziz"* ]]; then
  echo "Refusing restore: target points to the known production Supabase project." >&2; exit 2
fi
if [[ $# -ne 1 || ! -f "$1" ]]; then
  echo "Usage: RESTORE_TARGET_CONFIRM=NON_PRODUCTION RESTORE_TARGET_DB_URL=... $0 backup.dump.gpg" >&2; exit 2
fi
command -v gpg >/dev/null
command -v pg_restore >/dev/null
umask 077
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
gpg --batch --yes --pinentry-mode loopback --passphrase-fd 0 --output "$TMP/restore.dump" --decrypt "$1" <<< "$BACKUP_ENCRYPTION_PASSPHRASE"
pg_restore --verbose --exit-on-error --no-owner --no-acl --clean --if-exists --dbname "$RESTORE_TARGET_DB_URL" "$TMP/restore.dump"
echo "Restore completed to the explicitly designated non-production database. Run application smoke tests before declaring the backup restorable."
