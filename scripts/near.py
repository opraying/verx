#!/usr/bin/env python3
"""Checks and tests what needs no bindings of a system, in a workspace without them.

    scripts/near.py test ui/engine/taffy ui/core -k grid      blood, there
    scripts/near.py check
    scripts/near.py --list                             the packages that are there

Blood reads the whole workspace again after many changes, whatever is asked for, and more than a third of ours is bindings, which nothing
in core, ui, guest and toolchain leads to. The copy is in .scratch/near and is brought up to date each time; what Blood has built for it
stays. Names of packages that are not there are refused: those are for `blood` itself, in the checkout.
"""
import fcntl, glob, os, re, shutil, subprocess, sys

WS = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COPY = os.path.join(WS, ".scratch", "near")
HEAVY = "bindings/"


def packages():
    """The members of the workspace: by name, where each is and what it and its tests lead to."""
    text = open(os.path.join(WS, "workspace.blood")).read()
    out = {}
    for pattern in re.findall(r'"([^"]+)"', re.search(r"members: \[([^\]]*)\]", text)[1]):
        for manifest in glob.glob(os.path.join(WS, pattern, "package.blood")):
            said = re.sub(r"(?m)//.*$", "", open(manifest).read())
            names = set(re.findall(r'Dep \{\s*name: "([\w.]+)"', said))
            for some in re.findall(r"\b(?:test_)?deps: \[(.*?)\n    \]|\b(?:test_)?deps: \[([^\n]*)\]", said, re.S):
                names |= set(re.findall(r'"([\w.]+)"', "".join(some)))
            out[re.search(r'\bname: "([\w.]+)"', said)[1]] = (os.path.relpath(os.path.dirname(manifest), WS), names)
    return out


def light(all_of_them):
    """Those from which no way leads to a binding."""
    bad = {n for n, (place, _) in all_of_them.items() if place.startswith(HEAVY)}
    while True:
        more = {n for n, (_, names) in all_of_them.items() if n not in bad and names & bad}
        if not more:
            return {n: place for n, (place, _) in all_of_them.items() if n not in bad}
        bad |= more


def sync(places):
    os.makedirs(COPY, exist_ok=True)
    rows = os.path.join(COPY, ".files")
    # A package may lie in another: only the outermost is copied, and what does not belong is left out of the workspace.
    tops = sorted(p for p in places if not any(p.startswith(q + "/") for q in places))
    with open(rows, "w") as f:
        f.write("".join(p + "/\n" for p in tops))
    subprocess.run(["rsync", "-a", "--delete", "--recursive", "--relative", "--exclude=.verx", "--exclude=dist", "--exclude=node_modules", "--files-from=" + rows, WS + "/", COPY + "/"], check=True)
    # What is gone, or leads to a binding now. Only in the copy: a link is never followed.
    for at, folders, files in os.walk(COPY, followlinks=False):
        folders[:] = [f for f in folders if not f.startswith(".") and not os.path.islink(os.path.join(at, f))]
        place = os.path.relpath(at, COPY)
        if "package.blood" in files and place not in places and not any(place.startswith(q + "/") for q in tops):
            # A package was where there is a folder of several now.
            if any(p.startswith(place + "/") for p in places):
                os.remove(os.path.join(at, "package.blood"))
                continue
            shutil.rmtree(at)
            folders[:] = []
    # Tests read `docs` and the words of the gallery on a Mac, which itself leads to bindings, and write to `tmp`.
    os.makedirs(os.path.join(COPY, "tmp"), exist_ok=True)
    subprocess.run(["rsync", "-a", "--delete", "--exclude=blood_issues", os.path.join(WS, "docs"), COPY + "/"], check=True)
    if "apps/gallery/cmd/macos" not in places:
        os.makedirs(os.path.join(COPY, "apps/gallery/cmd"), exist_ok=True)
        subprocess.run(["rsync", "-a", "--delete", "--exclude=package.blood", "--exclude=.verx", "--exclude=dist", os.path.join(WS, "apps/gallery/cmd/macos"), os.path.join(COPY, "apps/gallery/cmd") + "/"], check=True)
    # What the packages of Blood may do and which they are is the same: all that ask for them are here.
    ours = open(os.path.join(WS, "workspace.blood")).read()
    text = "Workspace {\n    members: [%s]\n%s" % (", ".join('"%s"' % p for p in sorted(places)), re.search(r"(?s)members: \[[^\]]*\]\n(.*)", ours)[1])
    path = os.path.join(COPY, "workspace.blood")
    if not os.path.exists(path) or open(path).read() != text:
        with open(path, "w") as f:
            f.write(text)
    # Blood wants the packages of its own to be fetched for each workspace.
    lock, new = os.path.join(COPY, "package.lock"), open(os.path.join(WS, "package.lock")).read()
    if not os.path.exists(lock) or open(lock).read() != new:
        with open(lock, "w") as f:
            f.write(new)
        said = subprocess.run(["blood", "pkg", "fetch"], cwd=COPY, capture_output=True, text=True)
        if said.returncode:
            os.remove(lock)
            sys.exit("near.py: blood pkg fetch: " + (said.stderr or said.stdout).strip())


def main():
    args = sys.argv[1:]
    if not args or args[0] in ("-h", "--help"):
        print(__doc__.strip())
        return 0
    every = packages()
    there = light(every)
    if args[0] == "--list":
        print("\n".join(sorted(there.values())))
        return 0
    known = {place: n for n, (place, _) in every.items()}
    heavy = [a for a in args[1:] if a.rstrip("/") in known and known[a.rstrip("/")] not in there]
    if heavy:
        print("near.py: these lead to bindings of a system, take blood itself: " + " ".join(heavy), file=sys.stderr)
        return 2
    # Several may start at once, and two that copy to the same place take each other's files away. The lock goes when it is closed.
    os.makedirs(os.path.dirname(COPY), exist_ok=True)
    with open(COPY + ".lock", "w") as one_at_a_time:
        fcntl.flock(one_at_a_time, fcntl.LOCK_EX)
        sync(sorted(there.values()))
    return subprocess.run(["blood"] + args, cwd=COPY).returncode


if __name__ == "__main__":
    sys.exit(main())
