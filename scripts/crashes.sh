#!/bin/sh
# Dies in every way that crashes_apple writes down, as an app that is given out would: a release without names, whose names lie elsewhere. First the program that verx makes for a Mac, then
# the same as a library with a main in C, as verx builds for iPhone; the one for iPhone is only built. On a Mac, without windows; a minute or two.
# `scripts/crashes.sh simulator`: the library in the simulator of an iPhone that runs, and only that.
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH"
out=.scratch/crashes
app=e2e/crashes
mkdir -p "$out"
rm -rf "$app/.verx"
verx="$(sh scripts/verx.sh)"

if [ "${1-}" = simulator ]; then
  echo "-- in the simulator"
  blood build crashes_trial.main --release --symbols --emit staticlib --target arm64-apple-ios18.0-simulator -o "$out/sim.a"
  # What simctl starts is in no folder of ours.
  printf '#include <unistd.h>\nextern int app_main(void);\nint main(void) { chdir("%s"); return app_main(); }\n' "$PWD" > "$out/sim.c"
  xcrun -sdk iphonesimulator clang -target arm64-apple-ios18.0-simulator "$out/sim.c" "$out/sim.a" -o "$out/sim" -lobjc -framework Foundation -Wl,-dead_strip -Wl,-dead_strip_dylibs
  xcrun dsymutil "$out/sim" -o "$out/sim.dSYM"
  strip -S -x "$out/sim"
  codesign --force --sign - "$out/sim"
  xcrun simctl spawn booted "$PWD/$out/sim" "$verx" "$PWD/$out/sim.dSYM"
  exit
fi

echo "-- as a program"
"$verx" build -C "$app" --release
"$app/.verx/macos-arm64-release/crashes-trial" "$verx" "$app"

echo "-- as a library"
blood build crashes_trial.main --release --symbols --emit staticlib -o "$out/lib.a"
printf 'extern int app_main(void);\nint main(void) { return app_main(); }\n' > "$out/main.c"
xcrun clang "$out/main.c" "$out/lib.a" -o "$out/library" -lobjc -framework Foundation -Wl,-dead_strip -Wl,-dead_strip_dylibs
xcrun dsymutil "$out/library" -o "$out/library.dSYM"
strip -S -x "$out/library"
if xcrun nm -u "$out/library" | grep -Eq ' ?_snprintf$'; then echo "WRONG: traps go past ending"; exit 1; fi
"$out/library" "$verx" "$out/library.dSYM"

echo "-- for iPhone"
"$verx" build -C "$app" -t ios-arm64 --release
phone="$app/.verx/ios-arm64-release/crashes-trial"
id=$(xcrun dwarfdump --uuid "$phone" | awk '{ print tolower($2) }')
# Its names lie under its UUID, and it takes our functions instead of those of the system.
xcrun dwarfdump --debug-line "$app/.verx/symbols/$id.dSYM" | grep -q dies.blood
if xcrun nm -u "$phone" | grep -Eq ' ?_(dprintf|snprintf|_exit|_longjmp)$'; then echo "WRONG: traps go past crashes_apple"; exit 1; fi
rm -rf "$app/.verx"