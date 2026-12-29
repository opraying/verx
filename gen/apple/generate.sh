#!/bin/sh
# Writes the packages of bindings/apple: sdk/, package.blood and skipped.tsv. The rest there is by hand.
#   gen/apple/generate.sh        reads the SDK headers first, a few minutes the first time
#   gen/apple/generate.sh fast   from what was read before
# frameworks.tsv lists the frameworks, each after those it uses, and the systems that have it.
set -eu
cd "$(dirname "$0")/../.."
root=$(pwd)
export PATH="$HOME/.blood/bin:$PATH"
export BLOOD_CALLS=off
ir="$root/.scratch/bindgen-ir"
apple="$root/bindings/apple"
tab=$(printf '\t')

if [ "${1:-}" != fast ]; then
  while IFS="$tab" read -r framework platforms || [ -n "$framework" ]; do
    for platform in $(echo "$platforms" | tr , ' '); do
      mkdir -p "$ir/$platform"
      gen/apple/objc2/emit.sh "$framework" "$ir/$platform/$framework" "$platform" </dev/null | grep -E '^(blood|fail)'
    done
  done <gen/apple/frameworks.tsv
fi

(
  cd gen
  mkdir -p out
  blood check apple/bindgen
  blood test apple/bindgen
  blood build apple_bindgen.main -o out/apple
)
set --
while IFS="$tab" read -r framework platforms || [ -n "$framework" ]; do
  package=$(echo "$framework" | tr '[:upper:]' '[:lower:]')
  mkdir -p "$apple/$package"
  # A class that is gone must not leave its file behind.
  rm -rf "$apple/$package/sdk"
  inputs=""
  for platform in $(echo "$platforms" | tr , ' '); do inputs="$inputs${inputs:+,}$platform:$ir/$platform/$framework/ir.tsv"; done
  set -- "$@" "$framework=$inputs"
done <gen/apple/frameworks.tsv
gen/out/apple "$apple" "$@"