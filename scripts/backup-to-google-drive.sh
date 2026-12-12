#!/usr/bin/env bash
set -Eeuo pipefail
: "${SUPABASE_DB_URL:?Missing GitHub secret SUPABASE_DB_URL}"
: "${BACKUP_ENCRYPTION_PASSPHRASE:?Missing BACKUP_ENCRYPTION_PASSPHRASE}"
: "${GOOGLE_CLIENT_ID:?Missing GOOGLE_CLIENT_ID}"
: "${GOOGLE_CLIENT_SECRET:?Missing GOOGLE_CLIENT_SECRET}"
: "${GOOGLE_REFRESH_TOKEN:?Missing GOOGLE_REFRESH_TOKEN}"
: "${GOOGLE_DRIVE_FOLDER_ID:?Missing GOOGLE_DRIVE_FOLDER_ID}"
command -v pg_dump >/dev/null
command -v gpg >/dev/null
command -v curl >/dev/null
umask 077
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
DATE="$(date -u +%F)"
MONTH="$(date -u +%Y-%m)"
BASE="pns-supabase-${DATE}"
pg_dump "$SUPABASE_DB_URL" --format=custom --no-owner --no-acl --verbose --file "$TMP/${BASE}.dump"
printf '%s' "$BACKUP_ENCRYPTION_PASSPHRASE" | gpg --batch --yes --pinentry-mode loopback --passphrase-fd 0 --symmetric --cipher-algo AES256 --output "$TMP/${BASE}.dump.gpg" "$TMP/${BASE}.dump"
upload_drive_file() {
  local file="$1" name="$2" token response id
  token="$(curl -fsS -X POST https://oauth2.googleapis.com/token \
    -d client_id="$GOOGLE_CLIENT_ID" -d client_secret="$GOOGLE_CLIENT_SECRET" \
    -d refresh_token="$GOOGLE_REFRESH_TOKEN" -d grant_type=refresh_token | python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"])')"
  response="$(curl -fsS -X POST 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name' \
    -H "Authorization: Bearer $token" \
    -F "metadata={\"name\":\"$name\",\"parents\":[\"$GOOGLE_DRIVE_FOLDER_ID\"]};type=application/json; charset=UTF-8" \
    -F "file=@$file;type=application/octet-stream")"
  id="$(printf '%s' "$response" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')"
  echo "Uploaded encrypted backup: $name (Drive file id $id)"
}
sha256sum "$TMP/${BASE}.dump.gpg" > "$TMP/${BASE}.dump.gpg.sha256"
upload_drive_file "$TMP/${BASE}.dump.gpg" "${BASE}.dump.gpg"
upload_drive_file "$TMP/${BASE}.dump.gpg.sha256" "${BASE}.dump.gpg.sha256"
if [[ "$(date -u +%d)" == "01" ]]; then
  cp "$TMP/${BASE}.dump.gpg" "$TMP/pns-supabase-monthly-${MONTH}.dump.gpg"
  upload_drive_file "$TMP/pns-supabase-monthly-${MONTH}.dump.gpg" "pns-supabase-monthly-${MONTH}.dump.gpg"
fi
# Retention: remove daily backups older than 30 days and monthly archives older than 12 months.
TOKEN="$(curl -fsS -X POST https://oauth2.googleapis.com/token -d client_id="$GOOGLE_CLIENT_ID" -d client_secret="$GOOGLE_CLIENT_SECRET" -d refresh_token="$GOOGLE_REFRESH_TOKEN" -d grant_type=refresh_token | python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"])')"
python3 - "$TOKEN" "$GOOGLE_DRIVE_FOLDER_ID" <<'PY'
import datetime,json,sys,urllib.parse,urllib.request
token,folder=sys.argv[1:3]
headers={"Authorization":"Bearer "+token}
cutoffs={"daily":datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(days=30),
         "monthly":datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(days=365)}
q="'"+folder+"' in parents and trashed=false"
url="https://www.googleapis.com/drive/v3/files?"+urllib.parse.urlencode({"q":q,"fields":"nextPageToken,files(id,name,createdTime)","pageSize":1000})
while url:
 req=urllib.request.Request(url,headers=headers)
 with urllib.request.urlopen(req) as r: data=json.load(r)
 for f in data.get("files",[]):
  name=f.get("name",""); cutoff=None
  if name.startswith("pns-supabase-20") and "-monthly-" not in name and name.endswith(".dump.gpg"): cutoff=cutoffs["daily"]
  elif name.startswith("pns-supabase-monthly-") and name.endswith(".dump.gpg"): cutoff=cutoffs["monthly"]
  if cutoff and datetime.datetime.fromisoformat(f["createdTime"].replace("Z","+00:00"))<cutoff:
   req=urllib.request.Request("https://www.googleapis.com/drive/v3/files/"+f["id"],headers=headers,method="DELETE")
   with urllib.request.urlopen(req): print("Pruned expired archive",name)
 url=data.get("nextPageToken")
 if url: url="https://www.googleapis.com/drive/v3/files?"+urllib.parse.urlencode({"q":q,"fields":"nextPageToken,files(id,name,createdTime)","pageSize":1000,"pageToken":url})
PY
