#!/usr/bin/env python3
"""Runs the examples of docs/blood_issues and says of each whether the problem of Blood is still there.

    scripts/blood_issues.py                   all of them, with the Blood of workspace.blood; the first thing to run at an upgrade
    scripts/blood_issues.py 001 012           only these
    scripts/blood_issues.py --blood 0.0.23    with another version that is installed
    scripts/blood_issues.py --show 001        also what Blood said
    scripts/blood_issues.py --cost            also the time and the memory of each

It says for each
    still so  as the page tells
    mended    as it should be
    passes    the same, but this example never failed for us: the problem came in larger code, and may still be there
    other     neither, so somebody has to look
What differs from the record is marked with `<-`, and then it ends with 1. Then the page, the table in README.md and `now` in case.json want a change.

A case is a folder of docs/blood_issues/cases with a workspace of its own and a case.json. It is copied to .scratch/blood_issues and run there with
a store of its own, so nothing of the repository is touched. In case.json:
    now     what the record says
    failed  the versions on which we saw this very example fail, or none
    run     commands, run in order in the folder of the case or in the folder `in`, which then has a store of its own, unless `store` names one
    bad     what these answer while the problem is there, one for each command: `exit` 0 or 1 (which is any failure), `has` and `lacks` for
            words in what is printed, `late` if it does not end within `seconds`
    good    the same for when it is mended
    seconds, gb    after so long, or with so much memory, a command is killed (60 and 3)
    uses    packages of this repository that are copied beside it
A make.py there writes the sources that would be too long to keep.

It waits for its turn by itself, see scripts/turn.py. A Mac is needed for those that use Objective-C.
"""
import argparse
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CASES = os.path.join(ROOT, "docs", "blood_issues", "cases")
WORK = os.path.join(ROOT, ".scratch", "blood_issues")


def group_memory(group):
    """What all processes of a group have in memory, in bytes."""
    rows = subprocess.run(["ps", "-axo", "pgid=,rss="], capture_output=True, text=True).stdout.split("\n")
    return sum(int(r.split()[1]) for r in rows if r.split()[:1] == [str(group)]) * 1024


def end(p):
    try:
        os.killpg(p.pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError):
        pass
    p.wait()


def run(args, cwd, env, seconds, gb):
    """The exit, what was printed, whether it was `late` or `large`, how long it took and the most memory it had."""
    began, most, why = time.monotonic(), 0, ""
    said = os.path.join(WORK, "said.txt")
    with open(said, "wb") as out:
        p = subprocess.Popen(args, cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT, start_new_session=True)
        try:
            while p.poll() is None:
                time.sleep(0.1)
                most = max(most, group_memory(p.pid))
                if most > gb * 2**30:
                    why = "large"
                    break
                if time.monotonic() - began > seconds:
                    why = "late"
                    break
        finally:
            end(p)
    with open(said, encoding="utf-8", errors="replace") as f:
        return {"exit": p.returncode, "said": f.read(), "why": why, "seconds": time.monotonic() - began, "gb": most / 2**30}


def fits(got, want):
    if got["why"] or want.get("late"):
        return got["why"] == "late" and bool(want.get("late"))
    if "exit" in want and (got["exit"] != 0) != (want["exit"] != 0):
        return False
    return all(w in got["said"] for w in want.get("has", [])) and not any(w in got["said"] for w in want.get("lacks", []))


def prepare(number, case, version):
    here = os.path.join(WORK, number)
    shutil.rmtree(here, ignore_errors=True)
    shutil.rmtree(here + ".store", ignore_errors=True)
    shutil.copytree(os.path.join(CASES, number), here, ignore=shutil.ignore_patterns("case.json", "make.py", "__pycache__"))
    for package in case.get("uses", []):
        shutil.copytree(os.path.join(ROOT, package), os.path.join(here, package))
    make = os.path.join(CASES, number, "make.py")
    if os.path.exists(make):
        subprocess.run([sys.executable, "-B", make, here], check=True)
    for folder, _, files in os.walk(here):
        if "workspace.blood" in files:
            at = os.path.join(folder, "workspace.blood")
            with open(at) as f:
                text = f.read()
            with open(at, "w") as f:
                f.write(text.replace("Workspace {", 'Workspace {\n    toolchain: "%s"' % version, 1))
    return here


def judge(case, got):
    for word, want in (("still so", case["bad"]), ("mended", case["good"])):
        if len(want) != len(got):
            sys.exit("case.json: as many answers as commands are needed")
        if all(fits(g, w) for g, w in zip(got, want)):
            return word
    return "other"


def main():
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("numbers", nargs="*")
    ask.add_argument("--blood")
    ask.add_argument("--show", action="store_true")
    ask.add_argument("--cost", action="store_true")
    o = ask.parse_args()
    if not os.environ.get("BLOOD_OBJC_TURN"):
        os.execv(sys.executable, [sys.executable, os.path.join(ROOT, "scripts", "turn.py"), sys.executable, os.path.abspath(__file__)] + sys.argv[1:])
    with open(os.path.join(ROOT, "workspace.blood")) as f:
        pinned = re.search(r'toolchain: "([^"]*)"', f.read())[1]
    version = o.blood or pinned
    env = {k: v for k, v in os.environ.items() if not k.startswith("BLOOD_")}
    env.update(BLOOD_CALLS="off", BLOOD_TOOLCHAIN=version, PATH=os.path.expanduser("~/.blood/bin") + os.pathsep + env.get("PATH", ""))
    os.makedirs(WORK, exist_ok=True)
    print(subprocess.run(["blood", "--version"], env=env, capture_output=True, text=True).stdout.strip() or sys.exit("Blood %s does not start" % version))
    there = sorted(d for d in os.listdir(CASES) if os.path.exists(os.path.join(CASES, d, "case.json")))
    if set(o.numbers) - set(there):
        sys.exit("no such case: " + " ".join(sorted(set(o.numbers) - set(there))))
    changed = 0
    for number in o.numbers or there:
        with open(os.path.join(CASES, number, "case.json")) as f:
            case = json.load(f)
        if case.get("mac") and sys.platform != "darwin":
            print("%s  not run        %s: only on a Mac" % (number, case["about"]))
            continue
        here = prepare(number, case, version)
        got = []
        for c in case["run"]:
            args = c["do"].split(" ")
            if args[0] == "blood" and args[1] != "pkg":
                args += ["--no-color", "--db", os.path.join(here + ".store", c.get("store", c.get("in", "")))]
            got.append(run(args, os.path.join(here, c.get("in", "")), env, case.get("seconds", 60), case.get("gb", 3)))
        word = judge(case, got)
        # Nobody has seen this example fail, so it proves nothing about what was mended.
        if word == "mended" and not case["failed"]:
            word = "passes"
        # With another version the record says nothing.
        differs = version == pinned and word != case["now"]
        changed += differs
        cost = "  %.0f s, %.1f GB" % (sum(g["seconds"] for g in got), max(g["gb"] for g in got)) if o.cost else ""
        print("%s  %-9s %s%s%s" % (number, word, case["about"], cost, "  <- the record says: " + case["now"] if differs else ""), flush=True)
        if o.show or word == "other":
            for c, g in zip(case["run"], got):
                print("    $ %s  [%s]" % (c["do"], g["why"] or "exit %s" % g["exit"]))
                print("".join("    | %s\n" % l for l in g["said"].strip().split("\n")[:40]), end="")
        shutil.rmtree(here, ignore_errors=True)
        shutil.rmtree(here + ".store", ignore_errors=True)
    return 1 if changed else 0


if __name__ == "__main__":
    sys.exit(main())
