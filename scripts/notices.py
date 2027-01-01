#!/usr/bin/env python3
"""Notifications that are planned, in a simulator of an iPhone: that each comes, and that a click is not lost when it starts the app.

    scripts/notices.py [--on UDID] [--app FILE.app]

It makes e2e/notices/cmd/ios, or takes FILE.app, installs it anew, allows it notifications with real touches (scripts/touch.py), and
reads what the app has written down. A few minutes.
"""
import argparse, pathlib, subprocess, sys, time

import in_front

ROOT = pathlib.Path(__file__).resolve().parent.parent
ID = "dev.blood.noticestrial"


def sim(*words):
    return subprocess.run(["xcrun", "simctl", *words], capture_output=True, text=True, check=True).stdout.strip()


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--on", metavar="UDID")
    p.add_argument("--app", metavar="FILE.app")
    a = p.parse_args()
    on = a.on or in_front.booted()
    app = a.app
    if not app:
        out = ROOT / ".scratch" / "notices"
        subprocess.run([sys.executable, ROOT / "scripts/apple.py", "app", "e2e/notices/cmd/ios", "--name", "NoticesTrial", "--id", ID, "--on", "ios", "--out", out], check=True)
        app = out / "NoticesTrial.app"
    with in_front.alone(on):
        sys.exit(trials(on, app))


def trials(on, app):
    subprocess.run(["xcrun", "simctl", "uninstall", on, ID], capture_output=True)
    sim("install", on, str(app))
    news = pathlib.Path(sim("get_app_container", on, ID, "data")) / "Documents" / "news.txt"
    wrong = []

    def trial(name, does, steps, right):
        """Starts the app with that word and touches it. `right` is asked about what each start since then wrote."""
        news.unlink(missing_ok=True)
        subprocess.run(["xcrun", "simctl", "terminate", on, ID], capture_output=True)
        sim("launch", on, ID, does)
        time.sleep(2)
        done = subprocess.run([sys.executable, ROOT / "scripts/touch.py", ID, *steps, "--on", on], capture_output=True, text=True)
        said = news.read_text() if news.exists() else ""
        starts = [s.strip().splitlines() for s in said.split("start\n")[1:]]
        ok = done.returncode == 0 and right(starts)
        print("ok  " if ok else "FAIL", name, flush=True)
        if not ok:
            wrong.append(name)
            print(done.stdout + done.stderr + said)

    def once(lines, what):
        return sum(what in l for l in lines) == 1

    def first(lines, what):
        """In the first look at the news, and in no other."""
        return once(lines, what) and any(l.startswith("look 1 ") and what in l for l in lines)

    def before(lines, what, other):
        return [what in l for l in lines if what in l or l == other] == [True, False]

    trial("one question to the user is for all that wait, and what is wrong is refused", "plan", ["find Begin", "wait 3", "answer Allow", "wait 16"],
          lambda s: len(s) == 1 and once(s[0], "Shown { 0: soon }") and once(s[0], "Not { 0: past") and once(s[0], "Not { 0: never") and sum("Not {" in l for l in s[0]) == 2 and s[0][-1] == "planned 2")
    trial("a click that starts the app is in the first news, before the app is shown", "plan", ["find Begin", "wait 2", "stop", "notice Tea soon", "wait 5"],
          lambda s: len(s) == 2 and first(s[1], "Opened { 0: soon }") and before(s[1], "Opened { 0: soon }", "shown") and "planned 2" in s[1])
    trial("a button starts the app behind the others, and is in its first news", "plan", ["find Begin", "wait 2", "stop", "unfold Tea soon", "wait 1", "answer One more minute", "wait 4", "stop", "wait 1", "back", "wait 3"],
          lambda s: len(s) == 3 and first(s[1], "Chosen { 0: soon, 1: more }") and not any("Chosen" in l for l in s[2]))
    trial("a click while the app is behind others is told once", "plan", ["find Begin", "wait 2", "home", "notice Tea soon", "wait 4"],
          lambda s: len(s) == 1 and once(s[0], "Opened { 0: soon }"))
    trial("the 65th is refused and not dropped", "many", ["find Begin", "wait 8"],
          lambda s: sum("keeps no more than 64" in l for l in s[0]) == 6 and s[0][-1] == "planned 64")
    trial("an app that is not signed for push messages hears that it has no token", "token", ["find Begin", "wait 4"],
          lambda s: len(s) == 1 and once(s[0], "token Kind.Missing"))
    subprocess.run(["xcrun", "simctl", "uninstall", on, ID], capture_output=True)
    return 1 if wrong else 0


main()
