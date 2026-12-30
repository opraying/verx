#!/usr/bin/env python3
"""The files a user picks in an iPhone simulator: the app keeps one, starts anew, and reads and writes it, also under another name.

    scripts/files.py [--on UDID] [--app FILE.app]

It makes e2e/files/cmd/ios, or takes FILE.app, installs it anew, puts a folder of its own into "On My iPhone", chooses with real touches
(scripts/touch.py), and takes the folder away again. A few minutes. A simulator lets an app read more than a device does, so this does not
show that the permission holds: only that the file is found, and that it is the user's own that is written.
"""
import argparse, pathlib, shutil, subprocess, sys, time

import in_front

ROOT = pathlib.Path(__file__).resolve().parent.parent
ID = "dev.blood.filestrial"
WORK = ROOT / ".scratch" / "files"
FOLDER = "Blood trial"


def sim(*words):
    return subprocess.run(["xcrun", "simctl", *words], capture_output=True, text=True, check=True).stdout.strip()


def on_my_iphone(on):
    for line in sim("get_app_container", on, "com.apple.DocumentsApp", "groups").splitlines():
        name, _, path = line.partition("\t")
        if name == "group.com.apple.FileProvider.LocalStorage":
            return pathlib.Path(path.strip()) / "File Provider Storage"
    sys.exit("this simulator has no place for files")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--on", metavar="UDID")
    p.add_argument("--app", metavar="FILE.app")
    a = p.parse_args()
    on = a.on or in_front.booted()
    app = a.app
    if not app:
        subprocess.run([sys.executable, ROOT / "scripts/apple.py", "app", "e2e/files/cmd/ios", "--name", "FilesTrial", "--id", ID, "--on", "ios", "--out", WORK], check=True)
        app = WORK / "FilesTrial.app"
    with in_front.alone(on):
        sys.exit(trials(on, app))


def trials(on, app):
    subprocess.run(["xcrun", "simctl", "uninstall", on, ID], capture_output=True)
    sim("install", on, str(app))
    own = pathlib.Path(sim("get_app_container", on, ID, "data")) / "Documents"
    place = on_my_iphone(on) / FOLDER
    wrong = []

    def start():
        subprocess.run(["xcrun", "simctl", "terminate", on, ID], capture_output=True)
        sim("launch", on, ID)
        time.sleep(2)

    def trial(name, steps, between, first, then):
        """Picks with `steps`, does `between`, and starts the app again. `first` is what it writes until then, and `then` what after."""
        shutil.rmtree(place, ignore_errors=True)
        place.mkdir(parents=True)
        (place / "sea.txt").write_text("blue")
        for old in own.glob("*"):
            old.unlink()
        (own / "from.txt").write_text(str(place))
        start()
        done = subprocess.run([sys.executable, ROOT / "scripts/touch.py", ID, *steps, "--on", on], capture_output=True, text=True)
        # The app may hear of it some time after the touch.
        for _ in range(40):
            if (own / "news.txt").exists() and "ended" in (own / "news.txt").read_text():
                break
            time.sleep(0.5)
        else:
            sim("io", on, "screenshot", str(WORK / "no-answer.png"))
        between()
        start()
        said = (own / "news.txt").read_text().splitlines() if (own / "news.txt").exists() else []
        ok = done.returncode == 0 and said == ["start", *first, "start", *then]
        left = {f.name: f.read_text() for f in place.glob("*") if f.is_file()}
        if then and then[-1] == "written":
            ok = ok and list(left.values()) == ["green"]
        elif left:
            ok = ok and list(left.values()) == ["blue"]
        print("ok  " if ok else "FAIL", name, flush=True)
        if not ok:
            wrong.append(name)
            print("\n".join([done.stdout + done.stderr, *said, str(left)]))

    def renamed():
        (place / "sea.txt").rename(place / "lake.txt")

    picks = ["wait 4", "find sea, txt"]
    try:
        trial("a file that was picked is read and written at the next start", ["find Original", *picks], lambda: None,
              ["got sea.txt", "kept", "ended"], ["again sea.txt", "read sea.txt: blue", "written"])
        trial("also when it has another name by then", ["find Original", *picks], renamed,
              ["got sea.txt", "kept", "ended"], ["again lake.txt", "read lake.txt: blue", "written"])
        trial("one that is gone is missing", ["find Original", *picks], lambda: (place / "sea.txt").unlink(),
              ["got sea.txt", "kept", "ended"], ["not again: Kind.Missing"])
        trial("a copy is not kept", ["find Duplicate", *picks], lambda: None, ["got sea.txt", "not kept: Kind.Refused", "ended"], [])
        trial("a folder is kept with what is in it", ["find Whole folder", "wait 4", "find Open"], lambda: None,
              ["got " + FOLDER, "kept", "ended"], ["again " + FOLDER, "read sea.txt: blue", "written"])
    finally:
        shutil.rmtree(place, ignore_errors=True)
        subprocess.run(["xcrun", "simctl", "uninstall", on, ID], capture_output=True)
    return 1 if wrong else 0


main()
