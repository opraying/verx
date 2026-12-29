#!/bin/sh
# Writes the packages of bindings/windows: sdk/, package.blood and skipped.tsv. The rest there is by hand.
# packages.tsv lists the packages, words.txt how names in capitals are read. libraries.tsv comes from `scripts/windows.py libraries`,
# and wrong.txt from `scripts/windows.py layout`;
# nullable.txt adds to what the documentation says of arguments and results that may be missing, and answered.txt to the interfaces that
# programs have objects of their own for. winrt.tsv lists the packages for the Windows Runtime and WinUI, and optional.txt adds to
# what the documentation says of what may be missing there.
set -eu
cd "$(dirname "$0")/../.."
root=$(pwd)
export PATH="$HOME/.blood/bin:$PATH"
export BLOOD_CALLS=off
windows="$root/bindings/windows"

scripts/windows.py metadata
(
  cd gen
  mkdir -p out
  blood check windows/bindgen
  blood test windows/bindgen
  blood build windows_bindgen.main -o out/windows
)
# An interface that is gone must not leave its file behind.
cat gen/windows/packages.tsv gen/windows/winrt.tsv | grep -v '^#' | cut -f1 | while read -r package; do rm -rf "$windows/$package/sdk"; done
gen/out/windows "$windows" .scratch/windows/Windows.Win32.winmd .scratch/windows/docs.tsv gen/windows/packages.tsv gen/windows/words.txt gen/windows/libraries.tsv gen/windows/wrong.txt gen/windows/nullable.txt gen/windows/answered.txt .scratch/windows/asked.tsv
gen/out/windows winrt "$windows" .scratch/windows/winrt.tsv gen/windows/winrt.tsv gen/windows/packages.tsv gen/windows/words.txt gen/windows/optional.txt .scratch/windows/winrt/*.winmd
