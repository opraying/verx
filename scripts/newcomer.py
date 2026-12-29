#!/usr/bin/env python3
"""What somebody new does, in a repository of their own: the framework lies in framework/, and nothing of this one is around it.

    scripts/newcomer.py                 lays the repository in .scratch/newcomer, makes a new app there and checks, tests and builds it
    scripts/newcomer.py --verx PROGRAM  with this verx; without it one is built from toolchain/verx
    scripts/newcomer.py -t TARGET ...   builds for these (default: the Mac and the simulator of an iPhone)
    scripts/newcomer.py --keep          leaves the repository there, to look at

An app in apps/ proves nothing of the kind: it is a member of our own workspace.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOME = os.path.join(ROOT, ".scratch", "newcomer")
# What is there for those who work on the framework, and must not be missed by those who use it.
OURS = ("apps/", "e2e/", "probes/", "gen/", "scripts/", "toolchain/", "docs/", "workspace.blood", "package.lock", "AGENTS.md")


def run(*command, cwd=HOME):
    print("$ " + " ".join(command), flush=True)
    if subprocess.run(command, cwd=cwd).returncode:
        sys.exit("newcomer.py: that went wrong, and somebody new would stand there")


def lay():
    """The repository of somebody else, with what git has of the framework as it is now."""
    shutil.rmtree(HOME, ignore_errors=True)
    os.makedirs(HOME)
    said = subprocess.run(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    names = [n for n in said.split("\0") if n and not n.startswith(OURS) and os.path.exists(os.path.join(ROOT, n))]
    subprocess.run(["rsync", "-a", "--files-from=-", "--from0", ROOT + "/", HOME + "/framework/"], input="\0".join(names), text=True, check=True)
    with open(os.path.join(ROOT, "framework.json")) as f:
        about = json.load(f)
    with open(os.path.join(ROOT, "workspace.blood")) as f:
        toolchain = re.search(r'toolchain: "([^"]+)"', f.read())[1]
    members = ", ".join('"framework/%s"' % m for m in about["members"])
    grants = "".join("        Grant { via: %s, caps: [%s] }\n" % (json.dumps(g["via"]), ", ".join("." + c for c in g["caps"])) for g in about["grants"])
    with open(os.path.join(HOME, "workspace.blood"), "w") as f:
        f.write('Workspace {\n    members: [\n        %s\n    ]\n    toolchain: "%s"\n    grants: [\n%s    ]\n}\n' % (members, toolchain, grants))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--verx")
    p.add_argument("-t", "--target", action="append")
    p.add_argument("--keep", action="store_true")
    o = p.parse_args()
    os.environ["PATH"] = os.path.expanduser("~/.blood/bin:") + os.environ["PATH"]
    verx = os.path.abspath(o.verx) if o.verx else os.path.join(ROOT, ".scratch", "newcomer-verx")
    lay()
    if not o.verx:
        run("blood", "build", "verx.main", "-o", verx, cwd=ROOT)
    run(verx, "new", "hello")
    run("blood", "pkg", "lock")
    run("blood", "pkg", "fetch")
    run("blood", "check")
    run("blood", "test", "hello/app")
    run(verx, "check", "-C", "hello")
    for t in o.target or ["macos-arm64", "ios-sim-arm64"]:
        run(verx, "build", "-C", "hello", "-t", t)
    if not o.keep:
        shutil.rmtree(HOME)
    print("newcomer.py: a new app in a repository of its own is well")


if __name__ == "__main__":
    main()
