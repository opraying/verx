#!/usr/bin/env python3
"""Whether what is being saved is saved when a program breaks: e2e/ending, on the system this runs on.

    scripts/ending.py            builds it and runs it
    scripts/ending.py PROGRAM    runs one that is built already

Without a window. Each way is one process that starts no other, and is ended after ten seconds.
"""
import os, subprocess, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# What it is told, its exit, what it says, and after how many seconds it ends.
WAYS = [
    ("job", 101, ["saved 700", "heard of it", "blood trap: bounds_check in"], 0.7, 1.9),
    ("itself", 101, ["heard of it", "blood trap: bounds_check in"], 0.0, 1.0),
    # Nobody can say when it is done, so all of the two seconds.
    ("loop", 101, ["saved 700", "blood trap: bounds_check in"], 2.0, 3.5),
    ("well", 0, ["saved 300", "left, all: true"], 0.6, 2.0),
]


def main():
    if len(sys.argv) > 2 or sys.argv[1:2] in (["-h"], ["--help"]):
        print(__doc__.strip())
        return 2
    if len(sys.argv) == 2:
        program = os.path.abspath(sys.argv[1])
    else:
        name = "ending_trial" + (".exe" if os.name == "nt" else "")
        if subprocess.run([sys.executable, "-B", os.path.join(ROOT, "scripts", "near.py"), "build", "ending_trial.main", "-o", name]).returncode:
            return 1
        program = os.path.join(ROOT, ".scratch", "near", name)
    # Should what it is given ever lead back here, it ends here.
    if os.environ.get("ENDING_TRIAL"):
        sys.exit("ending.py: started by itself")
    env = dict(os.environ, ENDING_TRIAL="1")
    wrong = 0
    for way, code, says, least, most in WAYS:
        began = time.monotonic()
        try:
            run = subprocess.run([program, way], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=10, env=env)
            ended, said = run.returncode, run.stdout.decode(errors="replace")
        except subprocess.TimeoutExpired as e:
            ended, said = "not after ten seconds", (e.stdout or b"").decode(errors="replace")
        took = time.monotonic() - began
        ok = ended == code and all(s in said for s in says) and "broken off" not in said and least <= took <= most
        print(f"{'ok   ' if ok else 'WRONG'} {way}: {ended}, {took:.2f} s", flush=True)
        if not ok:
            wrong += 1
            print(said)
    print(f"{len(WAYS)} tried, {wrong} wrong")
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
