#!/bin/sh
# scripts/verx.sh: which verx the scripts here use: the one that VERX names, or that on PATH, or that in ~/.verx/bin. verx is a repository of its own, verx-toolchain. A change that needs both:
# build it there with `blood build verx.main -o out/verx` and say VERX=../verx-toolchain/out/verx here.
set -eu
found="$(PATH="$PATH:$HOME/.verx/bin" command -v "${VERX:-verx}")" || { echo "verx.sh: there is no ${VERX:-verx}: https://github.com/opraying/verx-toolchain says how to install it, and VERX=PROGRAM names another" >&2; exit 1; }
case "$found" in /*) ;; *) found="$PWD/$found" ;; esac
least="$(sed -n 's/.*"least_verx": *"\([^"]*\)".*/\1/p' "$(dirname "$0")/../framework.json")"
version="$("$found" --version | grep -o '[0-9][0-9]*\.[0-9][0-9.]*' | head -1)"
[ "$(printf '%s\n' "$least" "$version" | sort -V | head -1)" = "$least" ] || { echo "verx.sh: $found is ${version:-no verx}, and the framework needs $least or newer: https://github.com/opraying/verx-toolchain" >&2; exit 1; }
echo "$found"
