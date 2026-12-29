#!/bin/sh
# Whether a program starts on the oldest system it says it supports:
#   scripts/oldest_system.sh PROGRAM
# Lists the symbols it links for good that came later. Needs the headers read by gen/apple/generate.sh.
set -eu
cd "$(dirname "$0")/.."
program=$1
[ -f "$program" ] || { echo "$program is not there" >&2; exit 1; }
# The numbers are those of PLATFORM_* in <mach-o/loader.h>, a device's and its simulator's.
set -- $(otool -l "$program" | awk '$1 == "platform" { p = $2 } $1 == "minos" { split($2, v, "."); print p, v[1] * 10000 + v[2] * 100, $2; exit }')
case ${1:-} in
  1) system=macos name=macOS ;;
  2 | 7) system=ios name=iOS ;;
  3 | 8) system=tvos name=tvOS ;;
  4 | 9) system=watchos name=watchOS ;;
  11 | 12) system=visionos name=visionOS ;;
  *) echo "$program does not say which system it needs" >&2; exit 1 ;;
esac
newer=$(cat .scratch/bindgen-ir/$system/*/ir.tsv | awk -F '\t' -v kind="$system" -v oldest="$2" '
  $1 == "doc" && $2 ~ /^avail:(fn|class|const):/ {
    split($2, k, ":")
    n = length(kind) + 1
    if (match($3, kind "=[0-9]+") && substr($3, RSTART + n, RLENGTH - n) + 0 > oldest)
      print (k[2] == "class" ? "_OBJC_CLASS_$_" : "_") k[3]
  }' | sort -u)
[ -n "$newer" ] || { echo "no headers read yet: run gen/apple/generate.sh" >&2; exit 1; }
bad=$(nm -m "$program" | awk '/undefined/ && !/weak/ { for (i = 1; i <= NF; i++) if ($i == "external") print $(i + 1) }' | sort -u |
  { grep -Fx "$newer" || true; })
if [ -n "$bad" ]; then
  echo "$program needs symbols that came after $name $3:" >&2
  echo "$bad" >&2
  exit 1
fi
echo "$program: starts on $name $3"