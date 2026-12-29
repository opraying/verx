#!/usr/bin/env python3
"""The user of a GNOME desktop: a pointer, keys, fingers and a camera inside of GNOME Shell, which lets nobody else play them. It has to
run with `--unsafe-mode`.

    shell.py ready                    waits until it is there, and goes from the overview to the desktop
    shell.py click X Y [BUTTON [N]]   1 is the left button, 2 the one in the middle, 3 the right one; N times
    shell.py move X Y
    shell.py drag X Y X Y
    shell.py wheel X Y N
    shell.py type TEXT                letters of ASCII
    shell.py key CHORD                as xdotool has them: ctrl+Tab, super+Right
    shell.py tap X Y | hold X Y MS | swipe X Y DX DY | slide X Y DX DY
    shell.py shot FILE                the whole screen
    shell.py eval SCRIPT              what GNOME Shell says to that, with Main, Meta, global and so on

Points count from the corner of the screen, in its dots.
"""
import subprocess
import sys
import time

HELD = {"ctrl": "Control_L", "shift": "Shift_L", "alt": "Alt_L", "super": "Super_L"}
#: One of each for as long as the desktop runs.
HAND = "global.hand ??= (() => { const s = imports.gi.Clutter.get_default_backend().get_default_seat(); return [0, 1, 6].map(k => s.create_virtual_device(k)); })(); const [mouse, keys, touch] = global.hand; const now = GLib.get_monotonic_time(); "


def ask(path, method, *args):
    r = subprocess.run(["gdbus", "call", "--session", "--timeout", "10", "--dest", "org.gnome.Shell", "--object-path", path, "--method", method, *args], capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else "(false, %r)" % r.stderr.strip()


def tell(script):
    said = ask("/org/gnome/Shell", "org.gnome.Shell.Eval", script)
    if not said.startswith("(true"):
        sys.exit("GNOME Shell: " + said)
    return said[len("(true, '"):-len("')")]


def do(script):
    tell("(() => { %s %s })()" % (HAND, script))


def move(x, y):
    do("mouse.notify_absolute_motion(now, %f, %f)" % (x, y))


def button(which, down):
    do("mouse.notify_button(now, %d, %d)" % (which, down))


def press(codes):
    """Down one after the other, and up the other way round."""
    do("const all = %s; all.forEach((k, i) => keys.notify_keyval(now + i * 1000, k, 1)); all.reverse().forEach((k, i) => keys.notify_keyval(now + 20000 + i * 1000, k, 0))" % codes)
    time.sleep(0.03)


def code_of(name):
    return str(ord(name)) if len(name) == 1 else "imports.gi.Clutter.KEY_" + HELD.get(name, name)


def finger(kind, x, y, more):
    do("touch.notify_touch_down(now, 0, %f, %f)" % (x, y))
    time.sleep({"tap": 0.05, "hold": more[0] / 1000 if more else 0, "swipe": 0.02, "slide": 0.75}[kind])
    if kind in ("swipe", "slide"):
        for i in range(1, 13):
            do("touch.notify_touch_motion(now, 0, %f, %f)" % (x + more[0] * i / 12, y + more[1] * i / 12))
        if kind == "slide":
            time.sleep(0.3)
    do("touch.notify_touch_up(now, 0)")


def main():
    kind, rest = sys.argv[1], sys.argv[2:]
    n = [float(r) for r in rest] if kind not in ("type", "key", "shot", "eval", "ready") else []
    if kind == "ready":
        for _ in range(100):
            if ask("/org/gnome/Shell", "org.gnome.Shell.Eval", "Main.layoutManager._startingUp").startswith("(true, 'false"):
                break
            time.sleep(0.2)
        # It says there that it runs as root, over the window.
        tell("Main.messageTray.bannerBlocked = true; Main.overview.hide(); 1")
        # The first press of a new hand is lost.
        move(5, 400)
        time.sleep(1)
    elif kind == "click":
        which, times = int(n[2]) if len(n) > 2 else 1, int(n[3]) if len(n) > 3 else 1
        move(n[0], n[1])
        time.sleep(0.1)
        do("for (let i = 0; i < %d; i++) { mouse.notify_button(now + i * 80000, %d, 1); mouse.notify_button(now + i * 80000 + 40000, %d, 0); }" % (times, which, which))
    elif kind == "move":
        move(*n)
    elif kind == "drag":
        move(n[0], n[1])
        time.sleep(0.1)
        button(1, 1)
        for i in range(1, 13):
            move(n[0] + (n[2] - n[0]) * i / 12, n[1] + (n[3] - n[1]) * i / 12)
        time.sleep(0.2)
        button(1, 0)
    elif kind == "wheel":
        move(n[0], n[1])
        for _ in range(int(abs(n[2]))):
            do("mouse.notify_discrete_scroll(now, %d, 0)" % (1 if n[2] > 0 else 0))
            time.sleep(0.03)
    elif kind == "type":
        for c in " ".join(rest):
            press("[%d]" % ord(c))
    elif kind == "key":
        for chord in rest:
            press("[%s]" % ", ".join(code_of(k) for k in chord.split("+")))
    elif kind == "shot":
        ask("/org/gnome/Shell/Screenshot", "org.gnome.Shell.Screenshot.Screenshot", "false", "false", rest[0])
    elif kind == "eval":
        print(tell(" ".join(rest)))
    else:
        finger(kind, n[0], n[1], n[2:])


main()
