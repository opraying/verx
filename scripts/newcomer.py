#!/usr/bin/env python3
"""What somebody new does: one command makes a repository of their own with a new app and the framework in it, and that app is checked, tested and built.

    scripts/newcomer.py                   in .scratch/newcomer, with this checkout as it is now, what is not committed too
    scripts/newcomer.py --verx PROGRAM    with this verx; without it one is built from toolchain/verx
    scripts/newcomer.py --from ADDRESS    with the framework from there, as it was given out
    scripts/newcomer.py -t TARGET ...     builds for these (default: the Mac and the simulator of an iPhone)
    scripts/newcomer.py --keep            leaves the repository there, to look at

An app in apps/ proves nothing of the kind: it is a member of our own workspace.
"""
import argparse
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOME = os.path.join(ROOT, ".scratch", "newcomer")


def run(*command, cwd=HOME):
    print("$ " + " ".join(command), flush=True)
    if subprocess.run(command, cwd=cwd).returncode:
        sys.exit("newcomer.py: that went wrong, and somebody new would stand there")


def git(*words, **more):
    return subprocess.run(["git", *words], cwd=ROOT, check=True, capture_output=True, text=True, **more).stdout.strip()


def given_out():
    """This checkout as git would give it out, with what is not committed. Neither the branch nor what is staged is touched."""
    env = dict(os.environ, GIT_INDEX_FILE=os.path.join(HOME, "index"))
    git("add", "-A", env=env)
    commit = git("commit-tree", git("write-tree", env=env), "-m", "as it is now")
    there = os.path.join(HOME, "framework.git")
    subprocess.run(["git", "init", "-q", "--bare", "-b", "main", there], check=True)
    git("push", "-q", there, commit + ":refs/heads/main")
    return "file://" + there


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--verx")
    p.add_argument("--from", dest="source")
    p.add_argument("-t", "--target", action="append")
    p.add_argument("--keep", action="store_true")
    o = p.parse_args()
    os.environ["PATH"] = os.path.expanduser("~/.blood/bin:") + os.environ["PATH"]
    verx = os.path.abspath(o.verx) if o.verx else os.path.join(ROOT, ".scratch", "newcomer-verx")
    if not o.verx:
        run("blood", "build", "verx.main", "-o", verx, cwd=ROOT)
    shutil.rmtree(HOME, ignore_errors=True)
    os.makedirs(HOME)
    # This checkout is a workspace above it. With --framework verx makes one of its own all the same.
    os.makedirs(os.path.join(HOME, "home"))
    run(verx, "new", "hello", "--framework", o.source or given_out(), cwd=os.path.join(HOME, "home"))
    app = os.path.join(HOME, "home", "hello")
    run("blood", "check", cwd=app)
    run("blood", "test", "app", cwd=app)
    run(verx, "check", cwd=app)
    for t in o.target or ["macos-arm64", "ios-sim-arm64"]:
        run(verx, "build", "-t", t, cwd=app)
    # What they commit is their app and which framework it goes with, not the framework.
    run("git", "add", "-A", cwd=app)
    mine = subprocess.run(["git", "diff", "--cached", "--name-only"], cwd=app, capture_output=True, text=True, check=True).stdout.split()
    if "framework" not in mine or any(n.startswith("framework/") for n in mine):
        sys.exit("newcomer.py: the framework is no submodule of the new repository")
    print("newcomer.py: they commit " + " ".join(mine))
    if not o.keep:
        shutil.rmtree(HOME)
    print("newcomer.py: a new app in a repository of its own is well")


if __name__ == "__main__":
    main()
