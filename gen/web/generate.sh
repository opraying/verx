#!/bin/sh
# Writes hosts/web/ui/src/wire.gen.ts: the types that cross between a guest and the browser, and their bytes.
set -eu
cd "$(dirname "$0")/../.."
export PATH="$HOME/.blood/bin:$PATH"
mkdir -p gen/out
blood check gen/web
blood build web_wire.main -o gen/out/web_wire
gen/out/web_wire hosts/web/ui/src/wire.gen.ts
