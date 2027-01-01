#!/usr/bin/env python3
"""Notifications that are planned, on a phone or an emulator with Android 13 or later: that they come while the app does not run, and what
the app is started for. Two apps are made of e2e/notices/cmd/android, one with notices_android.System and one with ThroughRestarts.

    scripts/android_notices.py [--there] [--made]

With --made it only makes them, and says whether the one that did not ask for it is free of the permission to be started with the phone.
Otherwise a few minutes more. An update of the app stands for a restart of the phone: Android tells an app of both in the same way.
"""
import argparse, os, shutil, sys, time

import android

HOME = os.path.join(android.ROOT, "e2e", "notices", "cmd", "android")
BOOT = "android.permission.RECEIVE_BOOT_COMPLETED"
ACTIVITY = "blood.runtime.BloodActivity"


def made(name, layer):
    """The app with this layer: its file, its name for Android, and whether it has the permission, in the program and in the manifest."""
    folder = os.path.join(android.WORK, "notices_source", name)
    shutil.rmtree(folder, ignore_errors=True)
    shutil.copytree(HOME, folder)
    for file in ("main.blood", "package.blood"):
        path = os.path.join(folder, file)
        with open(path) as f:
            text = f.read()
        with open(path, "w") as f:
            f.write(text.replace("notices_trial_android", name).replace("provide { notices_android.System }", "provide { notices_android.%s }" % layer))
    apk, identifier, _ = android.app(argparse.Namespace(folder=folder, id=None, label=None, activity=ACTIVITY, manifest=None, link=[], picture=None,
                                                        out=os.path.join(android.WORK, "out"), log=None, run=False, dev=False, there=False))
    work = os.path.join(android.WORK, name)
    with open(os.path.join(work, "libapp.so"), "rb") as f:
        program = BOOT.encode() in f.read()
    with open(os.path.join(work, "AndroidManifest.xml")) as f:
        text = f.read()
    return apk, identifier, program, BOOT in text, "android.intent.action.BOOT_COMPLETED" in text


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--there", action="store_true", help="on the machine that WINDOWS_SSH names")
    p.add_argument("--made", action="store_true")
    a = p.parse_args()
    wrong = []

    def say(name, ok, more=""):
        print("ok  " if ok else "FAIL", name, flush=True)
        if not ok:
            wrong.append(name)
            print(more)

    plain, lasting = made("notices_plain", "System"), made("notices_lasting", "ThroughRestarts")
    say("an app that does not ask for it has no permission to be started with the phone", plain[2:] == (False, False, False), plain[2:])
    say("an app that asks for it has the permission, and is told", lasting[2:] == (True, True, True), lasting[2:])
    if not a.made:
        trials(android.Device(a.there), plain, lasting, say)
    sys.exit(1 if wrong else 0)


def trials(device, plain, lasting, say):
    def own(app, *words):
        return device.adb("shell", "run-as", app[1], *words)

    def starts(app):
        """What each start wrote, without "shown", for the timer of the app says it without a window too and `seen` asks Android, and without the
        push messages, which are not what this is about. Each look at the news ends with a line "planned N"."""
        return [[line for line in s.strip().splitlines() if line != "shown" and not line.startswith("token ")] for s in own(app, "cat", "files/news.txt").split("start\n")[1:]]

    def seen(app):
        return app[1] + "/" in device.adb("shell", "dumpsys", "window", "windows")

    def alarms(app):
        return sum(app[1] in line and "RTC_WAKEUP" in line for line in device.adb("shell", "dumpsys", "alarm").splitlines())

    def fresh(app, does):
        """Installed anew, allowed notifications, started with that to do, and left for the first screen of the phone."""
        if app[1] in device.adb("shell", "pm", "list", "packages", app[1]):
            device.adb("uninstall", app[1])
        device.install(app[0])
        device.adb("shell", "pm", "grant", app[1], "android.permission.POST_NOTIFICATIONS")
        if does:
            own(app, "mkdir", "-p", "files")
            word = os.path.join(android.WORK, "does.txt")
            with open(word, "w") as f:
                f.write(does)
            device.push(word, "/data/local/tmp/does.txt")
            own(app, "cp", "/data/local/tmp/does.txt", "files/does.txt")
        device.adb("shell", "am", "start", "-W", "-n", app[1] + "/" + ACTIVITY)
        time.sleep(4)

    def leave(app):
        device.adb("shell", "input", "keyevent", "HOME")
        time.sleep(2)

    def has(lines, what):
        return sum(what in line for line in lines) == 1

    def looks(lines):
        return [line for line in lines if line.startswith("planned ")]

    fresh(plain, "plan")
    say("one alarm is for all that is planned", alarms(plain) >= 1)
    time.sleep(30)
    s = starts(plain)
    say("what is planned comes while the app is open, and what is wrong is refused",
        len(s) == 1 and has(s[0], "Shown { 0: soon }") and has(s[0], "Not { 0: past") and has(s[0], "Not { 0: never") and looks(s[0]) == ["planned 3", "planned 2"], s)

    fresh(plain, "plan")
    leave(plain)
    device.adb("shell", "am", "kill", plain[1])
    gone = not device.adb("shell", "pidof " + plain[1] + " || true").strip()
    time.sleep(40)
    s = starts(plain)
    say("Android starts the app for it, and no window is shown", gone and len(s) == 2 and has(s[1], "Shown { 0: soon }") and not seen(plain) and looks(s[1]) == ["planned 2"], (gone, s))

    leave(plain)
    device.install(plain[0])
    time.sleep(8)
    say("the app that did not ask for it is not started after an update", len(starts(plain)) == 2, starts(plain))

    fresh(lasting, "plan")
    time.sleep(30)
    leave(lasting)
    device.install(lasting[0])
    time.sleep(10)
    s = starts(lasting)
    say("the one that asked is, has its alarm again and shows nothing", len(s) == 2 and not seen(lasting) and not any("Shown" in line for line in s[1]) and alarms(lasting) >= 1, (s, alarms(lasting)))

    fresh(lasting, "")
    leave(lasting)
    device.install(lasting[0])
    time.sleep(10)
    s = starts(lasting)
    say("with nothing planned it does nothing then, and has no alarm", len(s) == 2 and s[1] == [] and not seen(lasting) and alarms(lasting) == 0, (s, alarms(lasting)))

    for app in (plain, lasting):
        device.adb("uninstall", app[1])


main()
