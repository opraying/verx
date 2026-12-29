#!/bin/sh
# Writes the packages in bindings/android but for jni: sdk/, stubs/, package.blood and skipped.tsv. The rest there is by hand.
#   gen/android/generate.sh        checks and tests the generator first
#   gen/android/generate.sh fast   does not
# It reads the platform and the sources of ANDROID_API in the SDK, which ANDROID_HOME names:
#   sdkmanager "platforms;android-35" "sources;android-35"
# classes.txt lists the classes, nulls.txt what Android's annotations leave out. libraries.tsv names those of AndroidX and Google, and
# libraries/ has their lists; after a change of the first, scripts/android_libraries.py resolve.
set -eu
cd "$(dirname "$0")/../.."
export PATH="$HOME/.blood/bin:$PATH"
export BLOOD_CALLS=off
sdk="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
api="${ANDROID_API:-35}"
android=bindings/android
platform="$sdk/platforms/android-$api"

(
  cd gen
  mkdir -p out
  if [ "${1:-}" != fast ]; then
    blood check android/bindgen
    blood test android/bindgen
  fi
  blood build android_bindgen.main -o out/android
)
python3 scripts/android_libraries.py unpack
# A class that is gone must not leave its file behind.
for package in android $(grep -v '^#' gen/android/libraries.tsv | cut -f1); do
  mkdir -p "$android/$package"
  rm -rf "$android/$package/sdk" "$android/$package/stubs"
done
gen/out/android "$android" gen/android "$platform/android.jar" "$sdk/sources/android-$api" "$platform/data/api-versions.xml" .scratch/android/libraries
