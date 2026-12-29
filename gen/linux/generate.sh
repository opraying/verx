#!/bin/sh
# Writes the packages of bindings/linux: sdk/, package.blood and skipped.tsv. The rest there is by hand.
#   gen/linux/generate.sh        takes the introspection files first, by scripts/linux.py
#   gen/linux/generate.sh fast   uses those taken before
# On a Mac without the introspection files: scripts/there.py linux --get bindings/linux gen/linux/generate.sh
# libraries.txt lists the libraries, each after those it uses. needed.txt comes from `scripts/linux.py needed`.
set -eu
cd "$(dirname "$0")/../.."
root=$(pwd)
export PATH="$HOME/.blood/bin:$PATH"
export BLOOD_CALLS=off
gir="$root/.scratch/gir"
linux="$root/bindings/linux"

if [ "${1:-}" != fast ]; then scripts/linux.py gir "$gir"; fi

(
  cd gen
  mkdir -p out
  blood check linux/bindgen
  blood test linux/bindgen
  blood build linux_bindgen.main -o out/linux
)
set --
while read -r library; do
  # As package_of in bindgen/model.blood.
  case ${library%-*} in
    WebKit) package=webkitgtk ;;
    JavaScriptCore) package=jsc ;;
    *) package=$(echo "${library%-*}" | tr '[:upper:]' '[:lower:]') ;;
  esac
  mkdir -p "$linux/$package"
  # A class that is gone must not leave its file behind.
  rm -rf "$linux/$package/sdk"
  set -- "$@" "$gir/$library.gir"
done <gen/linux/libraries.txt
gen/out/linux "$linux" gen/linux/needed.txt "$@"