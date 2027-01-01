#!/usr/bin/env python3
"""How much work an update of a few pages is, counted and not timed: e2e/counts.

    scripts/counts.py            what it is now, beside the most it may be
    scripts/counts.py --write    the limits are what it is now: say in the commit why, where one is higher

The numbers are averages of 60 updates and the same on every machine. `blood test e2e/counts` fails when one is above its limit. Where
one is lower, write it, or the gain can be lost again and nobody hears of it."""
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIMITS = os.path.join(ROOT, "e2e", "counts", "limits.tsv")


def rows(text):
    return [r for r in (line.split("\t") for line in text.splitlines()) if len(r) == 3 and r[2].isdigit()]


def main():
    if sys.argv[1:] not in ([], ["--write"]):
        print(__doc__)
        return 0 if sys.argv[1:] in (["-h"], ["--help"]) else 2
    ran = subprocess.run([sys.executable, "-B", os.path.join(ROOT, "scripts", "near.py"), "run", "counts.main"], cwd=ROOT, capture_output=True, text=True)
    now = rows(ran.stdout)
    if ran.returncode or not now:
        print((ran.stdout + ran.stderr)[-3000:], file=sys.stderr)
        return 1
    most = {(page, work): int(n) for page, work, n in rows(open(LIMITS).read())} if os.path.exists(LIMITS) else {}
    above = 0
    for page, work, n in now:
        was = most.get((page, work))
        above += was is None or int(n) > was
        print("%-34s %-9s %7s %7s%s" % (page, work, n, "-" if was is None else was, "" if was == int(n) else "  new" if was is None else "  more" if int(n) > was else "  less"))
    if sys.argv[1:]:
        with open(LIMITS, "w") as f:
            f.write("page\twork\tat most\n" + "".join("\t".join(r) + "\n" for r in now))
        return 0
    return 1 if above else 0


if __name__ == "__main__":
    sys.exit(main())
