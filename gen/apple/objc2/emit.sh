#!/bin/sh
# Emit Blood bindings for one framework: gen/apple/objc2/emit.sh <Framework> <out-dir> [platform]
# The platform is macos unless given; one at a time, since enum values and availability differ between them.
# Reads the SDK headers through libclang. Needs `moon` and Xcode.
set -eu
[ $# -eq 2 ] || [ $# -eq 3 ] || { echo "usage: emit.sh <Framework> <out-dir> [platform]" >&2; exit 2; }
mkdir -p "$2"
out=$(CDPATH= cd -- "$2" && pwd)
cd "$(dirname "$0")"
set -a
. scripts/min-os.env
set +a
exec env -u MOON_CC OBJC2_TARGET="${3:-macos}" moon run Objc2Tools --target native --release -- \
  --only "$1" --slices "${3:-macos}" --blood-out "$out" --known-file known.tsv --skip-opaques --skip-moon-pkg