#!/usr/bin/env python3
"""One at a time in a simulator, among all checkouts of this repository on this machine: an app that is opened sends the one before to the background.

    scripts/in_front.py [--on UDID] COMMAND ...
    scripts/in_front.py --who

The scripts that open an app there take the simulator by themselves, once what they need is built. This is for a loop around them, or for `simctl launch` by hand.
A command within one that has the simulator does not wait. It is free again when the process that took it ends, also when that is killed.
"""
import contextlib, fcntl, glob, json, os, subprocess, sys, time

import turn

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# The simulators that this process or one above it has.
HELD = "BLOOD_OBJC_SIMULATORS"


def booted() -> str:
    out = subprocess.run(["xcrun", "simctl", "list", "devices", "booted", "-j"], capture_output=True, text=True, check=True).stdout
    ids = [d["udid"] for name, all in json.loads(out)["devices"].items() if "iOS" in name for d in all]
    return ids[0] if ids else sys.exit("no iPhone or iPad simulator is booted")


@contextlib.contextmanager
def alone(udid: str, what: str = ""):
    """Waits until nobody else has that simulator, and says for whom."""
    held = os.environ.get(HELD, "")
    if udid in held.split():
        yield
        return
    # Python does not give the file to the commands it starts, so none of them keeps the lock after this process.
    with open(os.path.join(turn.folder(), f"simulator-{udid}"), "a+") as f:
        began, told = time.monotonic(), False
        while True:
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if not told:
                    f.seek(0)
                    print(f"simulator: waiting for {f.read().strip() or 'another one'}", file=sys.stderr, flush=True)
                    told = True
                time.sleep(0.5)
        if told:
            print(f"simulator: waited {time.monotonic() - began:.0f} s", file=sys.stderr, flush=True)
        f.truncate(0)
        f.write(f"{what or ' '.join([os.path.basename(sys.argv[0]), *sys.argv[1:]])[:200]}  ({os.path.basename(ROOT)}, {time.strftime('%H:%M:%S')}, process {os.getpid()})")
        f.flush()
        os.environ[HELD] = f"{held} {udid}".strip()
        try:
            yield
        finally:
            os.environ[HELD] = held
            f.truncate(0)


def who() -> str:
    lines = []
    for path in sorted(glob.glob(os.path.join(turn.folder(), "simulator-*"))):
        with open(path) as f:
            try:
                fcntl.flock(f, fcntl.LOCK_SH | fcntl.LOCK_NB)
            except BlockingIOError:
                lines.append(f"{os.path.basename(path)[len('simulator-'):]}  {f.read().strip()}")
    return "\n".join(lines) or "no simulator is taken"


def main() -> int:
    args = sys.argv[1:]
    if not args or args[0] in ("-h", "--help"):
        print(__doc__.strip())
        return 0 if args else 2
    if args[0] == "--who":
        print(who())
        return 0
    on = args[1] if args[0] == "--on" and len(args) > 2 else booted()
    command = args[2:] if args[0] == "--on" else args
    with alone(on, " ".join(command)[:200]):
        return subprocess.call(command)


if __name__ == "__main__":
    sys.exit(main())
