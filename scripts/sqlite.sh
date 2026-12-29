#!/bin/sh
# Takes a new version of SQLite: scripts/sqlite.sh 2026/sqlite-amalgamation-3550000.zip SHA3-256
# Both are on https://sqlite.org/download.html, in the comment at its top and in the list.
set -eu
[ $# -eq 2 ] || { sed -n 2,3p "$0"; exit 1; }
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
new="$root/.scratch/sqlite-new"
rm -rf "$new"
mkdir -p "$new/unpacked"
curl --fail --silent --show-error --proto '=https' --max-time 300 "https://sqlite.org/$1" -o "$new/sqlite.zip"
sum=$(openssl dgst -sha3-256 -r "$new/sqlite.zip" | cut -d ' ' -f 1)
[ "$sum" = "$2" ] || { echo "The sum is $sum, not $2" >&2; exit 1; }
unzip -q "$new/sqlite.zip" -d "$new/unpacked"
for f in sqlite3.c sqlite3.h; do cp "$new"/unpacked/*/$f "$root/data/database_sqlite/vendor/$f"; done
grep -m 1 '#define SQLITE_VERSION ' "$root/data/database_sqlite/vendor/sqlite3.h"
