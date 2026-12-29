#!/bin/sh
# Brings the copy of Blood's sources up to date, which is for reading only: nothing is built from it. The standard library is the
# one that comes with the toolchain. bindings/apple/bloodobjc is a fork of ours of pkg/objc, see its NOTICE.md.
set -eu
cd "$(dirname "$0")/.."

if [ -d blood-src/.git ]; then
  git -C blood-src pull --ff-only --depth 1 || git -C blood-src fetch --depth 1 origin HEAD && git -C blood-src reset --hard origin/HEAD
else
  git clone --depth 1 https://github.com/anomalyco/blood.git blood-src
fi
