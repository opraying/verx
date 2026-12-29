#!/usr/bin/env python3
"""What Blood has built, for each checkout. Since 0.0.23 it lies in ~/.cache/blood and stays there when a checkout is deleted.

    scripts/stores.py             lists them with their size, the largest first
    scripts/stores.py clean       deletes those whose checkout is gone, and what older versions left in .blood here
    scripts/stores.py drop [DIR]  deletes that of the checkout in DIR, or of this one. It is only a cache: the next build takes longer
    scripts/stores.py seed DIR    gives a new checkout a copy of what this one has, which takes no room on a Mac until they differ.
                                  Not while Blood works in one of them

Do not let two checkouts share one with BLOOD_DB: Blood would read the sources of the first in both and say nothing (0.0.22 to 0.0.25, docs/blood_issues/002).
"""
import json
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.environ.get("BLOOD_CACHE_DIR") or os.path.join(os.environ.get("XDG_CACHE_HOME") or os.path.expanduser("~/.cache"), "blood")
STORES = os.path.join(CACHE, "v1", "ws")


def stores():
    """Where each one is, and the workspace it belongs to."""
    found = []
    for key in sorted(os.listdir(STORES)) if os.path.isdir(STORES) else []:
        try:
            with open(os.path.join(STORES, key, "origin")) as f:
                found.append((os.path.join(STORES, key), json.load(f)["physical_path"]))
        except (OSError, ValueError, KeyError):
            continue  # Not one that we know how to read.
    return found


def size(path):
    return int(subprocess.run(["du", "-sk", path], capture_output=True, text=True).stdout.split()[0]) / 1024 / 1024


def of(checkout):
    home = os.path.realpath(checkout)
    return [path for path, workspace in stores() if os.path.realpath(workspace) == home]


def drop(path):
    print("%6.1f GB  %s" % (size(path), path))
    shutil.rmtree(path)


def seed(checkout):
    mine, workspace = of(ROOT), os.path.abspath(checkout)
    if not mine:
        sys.exit("nothing is built here yet")
    if not os.path.isfile(os.path.join(workspace, "workspace.blood")):
        sys.exit(workspace + " is no checkout")
    # Blood says itself where the store of a checkout goes.
    subprocess.run(["blood", "check", "core/platform"], cwd=workspace, check=True)
    [new] = of(checkout)
    for name in os.listdir(mine[0]):
        if name == "origin":
            continue
        shutil.rmtree(os.path.join(new, name), ignore_errors=True)
        subprocess.run(["cp", "-cR" if sys.platform == "darwin" else "-R", os.path.join(mine[0], name), os.path.join(new, name)], check=True)


def main():
    what, rest = (sys.argv[1] if len(sys.argv) > 1 else "list"), sys.argv[2:]
    if what == "list":
        for gb, workspace in sorted(((size(path), workspace) for path, workspace in stores()), reverse=True):
            print("%6.1f GB  %s%s" % (gb, workspace, "" if os.path.isdir(workspace) else "  (gone)"))
    elif what == "clean":
        for path, workspace in stores():
            if not os.path.isdir(workspace):
                drop(path)
        if os.path.isdir(os.path.join(ROOT, ".blood")):
            drop(os.path.join(ROOT, ".blood"))
    elif what == "drop":
        for path in of(rest[0] if rest else ROOT):
            drop(path)
    elif what == "seed" and rest:
        seed(rest[0])
    else:
        sys.exit(__doc__)


main()
