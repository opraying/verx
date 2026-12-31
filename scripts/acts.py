#!/usr/bin/env python3
"""Which acts of a user let a guest open an address and read the clipboard, with a guest in a real window: e2e/acts.

    scripts/acts.py mac [--app FILE.app]                   on this Mac, by scripts/drive.swift. The app comes to the front, and at the end the pointer moves to drag a file, unless
                                                           somebody touched the Mac in the minute before. Whoever starts it needs the right to accessibility
    scripts/acts.py phone [--on UDID] [--app FILE.app]     in a simulator, by scripts/touch.py

Nothing is really opened, and the clipboard of the user is neither read nor written. What each act came to is what the app says on the terminal. It makes the app first, a few minutes.
"""
import argparse, pathlib, re, subprocess, sys, tempfile, time

import in_front

ROOT = pathlib.Path(__file__).resolve().parent.parent
WORK = ROOT / ".scratch" / "acts"
ID = "dev.blood.actstrial"
BY_ITSELF = ("opened", "clock", "message")
wrong = []


def made(target):
    subprocess.run([sys.executable, ROOT / "scripts/turn.py", sys.executable, ROOT / "scripts/pack.py", "build", ROOT / "e2e/acts/cmd" / target], check=True)
    return ROOT / ".scratch/pack/ActsTrial/ActsTrial.app"


def said(log):
    return re.findall(r"^acts: (.*?): (\w+), (\w+)\s*$", log.read_text(errors="replace"), re.M)


def holds(name, ok, more=""):
    print("ok  " if ok else "FAIL", name, more if not ok else "", flush=True)
    if not ok:
        wrong.append(name)


def refused(log):
    """What comes without the user, before anybody did anything."""
    got = said(log)
    for name in BY_ITSELF:
        mine = [g for g in got if g[0] == name]
        holds(f"{name}: refused", bool(mine) and all(g[1:] == ("stayed", "nothing") for g in mine), str(mine[:3]))


def allowed(log, name, does):
    before = len(said(log))
    told = does()
    got = []
    for _ in range(30):
        got = [g for g in said(log)[before:] if g[0] == name]
        if got:
            break
        time.sleep(0.2)
    holds(f"{name}: allowed", bool(got) and got[0][1:] == ("opened", "read"), f"{got or 'nothing came'} {told or ''}")


def mac(app):
    drive = WORK / "drive"
    subprocess.run(["swiftc", "-O", ROOT / "scripts/drive.swift", "-o", drive], check=True)
    alone = int(subprocess.run([drive, "0", "idle"], capture_output=True, text=True).stdout) > 60
    log = WORK / "mac.txt"
    log.write_text("")
    subprocess.run(["pkill", "-x", "ActsTrial"])
    subprocess.run(["open", "-n", "--stdout", log, "--stderr", log, app], check=True)
    time.sleep(8)
    pid = subprocess.run(["pgrep", "-x", "ActsTrial"], capture_output=True, text=True).stdout.split()[0]

    def d(*words):
        r = subprocess.run([drive, pid, *words], capture_output=True, text=True)
        return (r.stdout + r.stderr).strip() if r.returncode else ""

    def chosen(at, how, item):
        """While a menu of the system is open the app says nothing to whoever clicked."""
        with subprocess.Popen([drive, pid, "point", at, how]) as opens:
            time.sleep(1.5)
            told = d("press", item, "-1")
            opens.wait()
        return told

    try:
        refused(log)
        d("press", "Stop the clock")
        time.sleep(6)
        allowed(log, "button", lambda: d("point", "@Button", "CLICK"))
        allowed(log, "link", lambda: d("point", "@the page", "CLICK"))
        allowed(log, "menu", lambda: chosen("@Menu", "CLICK", "Choose this"))
        allowed(log, "system menu", lambda: chosen("@System menu", "CLICK", "Choose that"))
        allowed(log, "context menu", lambda: chosen("@Has a menu", "RIGHT", "From the context"))
        allowed(log, "double", lambda: d("point", "@Press twice", "DOUBLE"))
        allowed(log, "drag", lambda: d("point", "@Drag me", "DOWN", "WAIT", "200,560", "220,560", "WAIT", "UP"))
        allowed(log, "bar", lambda: d("press", "From the bar"))
        print("by a screen reader:")
        allowed(log, "button", lambda: d("press", "Button"))
        allowed(log, "link", lambda: d("press", "the page"))
        print("by the keyboard:")
        allowed(log, "shortcut", lambda: d("keys", "CMDJ"))
        allowed(log, "button", lambda: d("focus", "Button") or d("keys", "RETURN"))
        allowed(log, "button", lambda: d("focus", "Button") or d("keys", "SPACE"))
        print("a file from another app:" if alone else "a file from another app: left out, for somebody uses this Mac")
        if alone:
            with tempfile.NamedTemporaryFile(dir=WORK, suffix=".txt") as f:
                allowed(log, "files", lambda: d("drop", f.name, "Drop files here"))
        # And afterwards nothing again.
        time.sleep(6)
        before = len(said(log))
        d("press", "Start the clock")
        time.sleep(9)
        late = [g for g in said(log)[before:] if g[0] in BY_ITSELF][-2:]
        holds("the clock, 5 seconds after the last act: refused", len(late) == 2 and all(g[1:] == ("stayed", "nothing") for g in late), str(late))
    finally:
        subprocess.run(["kill", pid])


def phone(on, app):
    log = WORK / "phone.txt"
    sim = ["xcrun", "simctl"]
    subprocess.run([*sim, "uninstall", on, ID], capture_output=True)
    subprocess.run([*sim, "install", on, app], check=True)

    def fingers(*steps):
        r = subprocess.run([sys.executable, ROOT / "scripts/touch.py", ID, *steps, "wait 1", "--on", on], capture_output=True, text=True)
        return (r.stdout + r.stderr).strip()[-600:] if r.returncode else ""

    with open(log, "w") as f:
        runs = subprocess.Popen([*sim, "launch", "--console-pty", "--terminate-running-process", on, ID], stdout=f, stderr=f)
    try:
        time.sleep(8)
        refused(log)
        fingers("find Stop the clock")
        time.sleep(6)
        allowed(log, "button", lambda: fingers("find Button"))
        allowed(log, "link", lambda: fingers("find the page"))
        allowed(log, "menu", lambda: fingers("find Menu", "wait 1", "find Choose this"))
        allowed(log, "system menu", lambda: fingers("find System menu", "wait 1", "find Choose that"))
        allowed(log, "context menu", lambda: fingers("hold_on Has a menu", "wait 1", "find From the context"))
        allowed(log, "double", lambda: fingers("twice Press twice"))
        allowed(log, "swiped", lambda: fingers("aside Move aside", "wait 1", "find Behind"))
        allowed(log, "drag", lambda: fingers("aside Drag me"))
    finally:
        subprocess.run([*sim, "terminate", on, ID], capture_output=True)
        runs.wait(20)
        subprocess.run([*sim, "uninstall", on, ID], capture_output=True)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("where", choices=("mac", "phone"))
    p.add_argument("--on", metavar="UDID")
    p.add_argument("--app", metavar="FILE.app")
    a = p.parse_args()
    WORK.mkdir(parents=True, exist_ok=True)
    app = a.app or made("macos" if a.where == "mac" else "ios")
    if a.where == "mac":
        mac(app)
    else:
        on = a.on or in_front.booted()
        with in_front.alone(on):
            phone(on, app)
    sys.exit(1 if wrong else 0)


main()
