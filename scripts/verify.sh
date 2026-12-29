#!/bin/sh
# The Apple bindings, from the SDK headers to live calls, and whether what is for Android still compiles.
#   scripts/verify.sh        reads the headers, checks and tests on this Mac and in an iPhone simulator, looks for leaks
#   scripts/verify.sh fast   without the headers, the simulator and the leaks
#   scripts/verify.sh all    also in simulators of Apple TV, Apple Watch and Vision Pro
# Rewrites sdk/, package.blood and skipped.tsv in each package of bindings/apple; the rest there is by hand.
set -eu
cd "$(dirname "$0")/.."
root=$(pwd)
mode=${1:-}
export PATH="$HOME/.blood/bin:$PATH"
export BLOOD_CALLS=off
# The standard library is the toolchain's. Blood finds neither with a copy lying here, as there was one before 0.0.22.
rm -rf std

if [ "$mode" = fast ]; then gen/apple/generate.sh fast; else gen/apple/generate.sh; fi

for p in bindings/apple/*; do
  echo "== $p"
  blood check "$p"
done
# UIKit is not on macOS; its tests run in a simulator.
for p in bloodobjc foundation coregraphics quartzcore metal avfaudio corevideo coremedia avfoundation avkit security servicemanagement speech usernotifications network webkit uniformtypeidentifiers corelocation corebluetooth localauthentication mediaplayer photos appkit pdfkit; do
  echo "== $p"
  blood test "bindings/apple/$p"
done

# What people wrote in Objective-C has to run on the oldest system too, of each kind that has the framework.
systems_of() { awk -F '\t' -v p="$1" 'tolower($1) == p { print $2; found = 1 } END { if (!found) print "macos,ios,tvos,watchos,visionos" }' "$root/gen/apple/frameworks.tsv" | tr , ' '; }
for f in bindings/apple/*/*.m; do
  for system in $(systems_of "$(basename "$(dirname "$f")")"); do
    case $system in
      macos) target=arm64-apple-macos15.0 sdk=macosx ;;
      ios) target=arm64-apple-ios18.0 sdk=iphoneos ;;
      tvos) target=arm64-apple-tvos18.0 sdk=appletvos ;;
      watchos) target=arm64-apple-watchos11.0 sdk=watchos ;;
      visionos) target=arm64-apple-xros2.0 sdk=xros ;;
    esac
    xcrun -sdk $sdk clang -target $target -fsyntax-only -fblocks -Werror=unguarded-availability-new -Werror=unguarded-availability "$f"
  done
done

# What verx.jsonc of an app says, and what verx wrote from it: pictures, fonts, services for guests.
echo "== apps"
mkdir -p .scratch
blood build verx.main -o .scratch/verify-verx
for m in apps/*/verx.jsonc probes/*/verx.jsonc; do
  .scratch/verify-verx check -m "$m" > .scratch/verify-verx.txt || { echo "$m"; cat .scratch/verify-verx.txt; exit 1; }
done

# What is only for Android is not in workspace.blood, so nothing above has seen it. This needs no device.
if [ -n "${ANDROID_NDK_HOME:-}" ] || [ -d "${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/opt/homebrew/share/android-commandlinetools}}/ndk" ]; then
  echo "== android"
  "$root/scripts/android.py" check
else
  echo "== android: NOT CHECKED, as there is no NDK here (ANDROID_HOME)" >&2
fi
# What is written for the browser in TypeScript goes by the types of the guests. This opens no browser: scripts/web.py test does.
if command -v tsc >/dev/null; then
  echo "== web"
  "$root/scripts/web.py" check
else
  echo "== web: NOT CHECKED, as there is no tsc here" >&2
fi
[ "$mode" != fast ] || exit 0

# Some minutes more: the same tests elsewhere, that nothing leaks, and that programs start on the oldest system.
"$root/scripts/apple.py" test --on ios
if [ "$mode" = all ]; then
  for system in tvos watchos visionos; do "$root/scripts/apple.py" test --on $system; done
fi
"$root/scripts/leaks.py"
