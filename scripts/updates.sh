#!/bin/sh
# An app on this Mac that takes newer versions of itself, as its users would have it: built and signed by verx, opened by the system, and renewed with what `verx release --app` made. It has no
# window, lies in tmp/, and its server is a folder. Version 1 goes to 2; 3 crashes, and 2 comes back; a damaged file, an older version and 3 again are refused; 4 is taken. Some minutes.
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH"
app=e2e/updates
out=.scratch/updates
dir="$PWD/tmp/updates_trial"
place="$dir/Updates Trial.app"
# Of nobody but this script: what it signs is worth nothing elsewhere.
export UPDATES_TRIAL_KEY=0909090909090909090909090909090909090909090909090909090909090909
register=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
end() { "$register" -u "$place" >/dev/null 2>&1 || true; rm -rf "$dir" "$app/.verx" "$app/dist"; }
trap end EXIT
rm -rf "$dir" "$out"
mkdir -p "$out" "$dir/server"

blood build verx.main -o "$out/verx"
"$out/verx" pack -C "$app" --variant one --release -f app -o "$out/one"
for n in 2:two 3:three 4:four; do
  "$out/verx" release --app -C "$app" --variant "${n#*:}" -t macos-arm64 --number "${n%:*}" --key-env UPDATES_TRIAL_KEY -o "$out/${n%:*}"
done
if "$out/verx" release --app -C "$app" --variant two --number 2 --key-env UPDATES_TRIAL_KEY -o "$out/2" 2>"$out/said"; then echo "WRONG: a number was given out twice"; exit 1; fi
grep -q "not higher than 2" "$out/said"
cp -R "$out/one/macos-arm64/Updates Trial.app" "$place"

# Opens the app and waits until its log says this many times that a version ends by itself.
opens() {
  : >"$dir/log"
  /usr/bin/open "$place"
  i=0
  while [ "$(grep -c ' ends: ' "$dir/log")" -lt "$1" ]; do i=$((i + 1)); if [ $i -gt 300 ]; then echo "WRONG: it takes too long"; cat "$dir/log"; exit 1; fi; sleep 0.2; done
  # Until who looks after it has ended too, and the room is gone.
  sleep 1
  cat "$dir/log"
}
wants() { if [ "$(cat "$dir/log")" != "$1" ]; then echo "WRONG: this was to come:"; echo "$1"; exit 1; fi; if [ -e "$dir/.Updates Trial.app.update" ]; then echo "WRONG: the room is still there"; exit 1; fi; codesign --verify --strict "$place"; }

echo "-- 1 becomes 2"
cp "$out"/2/* "$dir/server"
opens 2
wants "1 runs
1 ends: 2 is put in place: Renewed.Restarts
2 runs on trial
2 is well
2 ends: nothing newer"

echo "-- 3 crashes, and 2 comes back"
cp "$out"/3/* "$dir/server"
opens 2
wants "2 runs
2 ends: 3 is put in place: Renewed.Restarts
3 runs on trial
3 runs on trial
2 runs
2 is back after 1.0.0-trial.3
2 ends: nothing newer"

echo "-- an older one, signed as it should be"
rm "$dir"/server/*
cp "$out"/2/* "$dir/server"
opens 1
wants "2 runs
2 is back after 1.0.0-trial.3
2 ends: nothing newer"

echo "-- a file that was changed"
cp "$out"/4/* "$dir/server"
file=$(ls "$dir"/server/*-4-*)
printf 'x' | dd of="$file" bs=1 seek=5000 conv=notrunc 2>/dev/null
opens 1
wants "2 runs
2 is back after 1.0.0-trial.3
2 ends: refused: Refused.Damaged"

echo "-- 4 as it was signed"
cp "$out"/4/* "$dir/server"
opens 2
wants "2 runs
2 is back after 1.0.0-trial.3
2 ends: 4 is put in place: Renewed.Restarts
4 runs on trial
4 is well
4 ends: nothing newer"
if pgrep -f "$dir" >/dev/null; then echo "WRONG: something still runs"; pgrep -fl "$dir"; exit 1; fi
echo "all as it should be"
