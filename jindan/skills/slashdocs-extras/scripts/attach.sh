#!/bin/sh
# attach.sh <file> [expiry-days]: upload a file to slashdocs-files and print its
# download URL. Expiry 0 (the default) keeps it until deleted.
# The key lives outside this plugin, in ~/.config/slashdocs/files.env:
#   SLASHDOCS_FILES_KEY=<upload-only key>
#   SLASHDOCS_FILES_URL=<base URL of the slashdocs-files (Gokapi) server>
set -eu
env_file="${SLASHDOCS_FILES_ENV:-$HOME/.config/slashdocs/files.env}"
[ -s "$env_file" ] || { echo "attach.sh: $env_file is missing or empty" >&2; exit 1; }
. "$env_file"
: "${SLASHDOCS_FILES_KEY:?attach.sh: SLASHDOCS_FILES_KEY not set in $env_file}"
: "${SLASHDOCS_FILES_URL:?attach.sh: SLASHDOCS_FILES_URL not set in $env_file}"
file="${1:?usage: attach.sh <file> [expiry-days]}"
[ -f "$file" ] || { echo "attach.sh: $file: not a file" >&2; exit 1; }
resp="$(curl -fsS -H "apikey: ${SLASHDOCS_FILES_KEY}" \
  -F allowedDownloads=0 -F "expiryDays=${2:-0}" -F "file=@${file}" \
  "${SLASHDOCS_FILES_URL}/api/files/add")"
url="$(printf '%s' "$resp" | sed -n 's/.*"UrlDownload":"\([^"]*\)".*/\1/p')"
[ -n "$url" ] || { echo "attach.sh: unexpected response: $resp" >&2; exit 1; }
echo "$url"
