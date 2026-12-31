#!/usr/bin/env python3
"""Checks and runs programs of `ui` on GTK, in a container with a screen of its own.

    scripts/linux_ui.py check DIR             blood check of a package and of what it needs, as hosts/linux/ui
    scripts/linux_ui.py test DIR [arg…]       blood test
    scripts/linux_ui.py run DIR [option…]     builds a program, as probes/tour/cmd/linux, and runs it
        --picture F.png      a picture of the screen in the end
        --do "STEPS"         what a hand does before that, separated by ";": "click X Y", "right X Y", "double X Y",
                             "drag X Y X Y", "move X Y", "wheel X Y N",
                             "fingers X Y DX DY" (two on a trackpad, with --wayland), "type TEXT", "key NAME", "wait MS", "shot F.png",
                              "film X Y WIDTH HEIGHT" (two seconds of the steps after it) and "strip F.png" (what changed in it),
                             "tap X Y", "hold X Y MS", "swipe X Y DX DY", "slide X Y DX DY", "pinch X Y FACTOR" (with --touch),
                             "heard" (what a screen reader finds), "heard press NAME", "heard focus NAME", "heard 30 NAME" (and does),
                             "sh COMMAND" (what other programs do meanwhile, as "sh xclip -o")
        --size WxH           the screen; the steps count from its corner, as a picture shows it
        --dark               as if the user preferred that
        --scale N            that many dots for each point, 2 as on a good screen
        --wayland            on a Wayland desktop (sway) and not on X11
        --touch              on the one of KDE (kwin), with a touch screen
        --desktop NAME       on a whole desktop on Wayland, with its panel or dock: gnome, ubuntu (that with a dock), plasma. What it needs
                             is in `DESKTOPS` below, and in no container. It begins with the settings of a new user every time;
                             "sh gsettings set …" changes them. "fingers" and "pinch" do not work in the first two, and there
                             `python3 scripts/linux/shell.py eval …` asks GNOME Shell for more
        --gpu                drawn by the graphics card instead of cairo: with the driver there is, and in the Linux of a machine with
                             Windows through Direct3D. "GSK_RENDERER=gl" and the like choose the renderer, ngl without it
        --id NAME            what the program calls itself, so that such a desktop knows it, as `Shell.id` says it
        -- WORD…             for the program

Pictures go where they say, from here. The workspace is a copy with only what the program needs, in .scratch/linux-ui: the
GTK packages are none that a Mac could read, and what Blood builds for one system is of no use to another.

On Linux itself there is no container: the copy is in ~/.cache/blood-linux-ui, and what Dockerfile.ui installs has to be there.
`scripts/there.py linux scripts/linux_ui.py …` runs it in the Linux of the machine with Windows.
"""
import argparse
import atexit
import hashlib
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile

import linux
import places as places_of
import official

ROOT = linux.ROOT
WS = ROOT
#: Here and not in a container.
NATIVE = sys.platform == "linux"
#: A disk of Windows is slow from Linux, so there it is in the home, one for each checkout.
COPY = os.path.expanduser("~/.cache/blood-linux-ui/" + os.path.basename(ROOT)) if NATIVE else os.path.join(ROOT, ".scratch", "linux-ui")
#: The copy as the commands see it, and a folder for what only one run needs.
WORK = COPY if NATIVE else "/work"
TMP = tempfile.mkdtemp(prefix="linux-ui-") if NATIVE else "/tmp"
if NATIVE: atexit.register(shutil.rmtree, TMP, ignore_errors=True)
IMAGE = "blood-linux-ui"
#: Windows lends its graphics card to the Linux in it, as this; what of Mesa speaks to it has to be asked for.
LENT = "/dev/dxg"
FINGERS = os.path.join(ROOT, "scripts", "linux", "fingers.py")
HEARD = os.path.join(ROOT, "scripts", "linux", "heard.py")
TOUCH = os.path.join(ROOT, "scripts", "linux", "touch.py")
#: Plays the user inside of GNOME Shell.
SHELL = os.path.join(ROOT, "scripts", "linux", "shell.py")
#: What to install for each.
DESKTOPS = {
    "gnome": "gnome-shell adwaita-icon-theme fonts-cantarell xdg-desktop-portal-gnome",
    "ubuntu": "gnome-shell adwaita-icon-theme fonts-cantarell xdg-desktop-portal-gnome gnome-shell-extension-ubuntu-dock",
    "sway": "sway",
    "plasma": "plasma-workspace plasma-workspace-wayland plasma-desktop breeze breeze-icon-theme kde-config-gtk-style xdg-desktop-portal-kde",
}
#: Where packages are looked for by their names.
SHELVES = (*places_of.shelves_of("linux"), *places_of.SHELVES)


def have_image():
    linux.have_image()
    if linux.docker("image", "inspect", IMAGE, capture_output=True).returncode != 0:
        folder = os.path.join(ROOT, "scripts", "linux")
        linux.docker("build", "-t", IMAGE, "-f", os.path.join(folder, "Dockerfile.ui"), folder, check=True)


def needed(folder):
    """The folders of a package and of all it depends on: where each goes in the copy, and where it is. A program that is
    in none of these goes to programs/."""
    first = os.path.abspath(folder)
    inside_ws = os.path.relpath(first, WS).split(os.sep)[0] in {s.split("/")[0] for s in SHELVES} | set(places_of.TOPS)
    apps = places_of.libraries(WS)
    found, waiting = {}, [(os.path.relpath(first, WS) if inside_ws else "programs/" + places_of.name_of(first), first)]
    while waiting:
        place, home = waiting.pop()
        if place in found:
            continue
        found[place] = home
        for name in re.findall(r'Dep \{ name: "(\w+)"', open(os.path.join(home, "package.blood")).read()):
            there = places_of.place(WS, name, "linux")
            if there:
                waiting.append((there, os.path.join(WS, there)))
            elif name in apps:
                waiting.append((apps[name], os.path.join(WS, apps[name])))
    return found


def sync(folder):
    places = needed(folder)
    os.makedirs(COPY, exist_ok=True)
    for shelf in {os.path.dirname(p) for p in places} | {"programs", *SHELVES}:
        os.makedirs(os.path.join(COPY, shelf), exist_ok=True)
        # What an earlier program needed would be read too.
        for old in os.listdir(os.path.join(COPY, shelf)):
            if shelf + "/" + old not in places and os.path.exists(os.path.join(COPY, shelf, old, "package.blood")):
                shutil.rmtree(os.path.join(COPY, shelf, old))
    places_of.sweep(COPY, places)
    changed = False
    for place, home in places.items():
        copied = subprocess.run(["rsync", "-ai", "--checksum", "--delete", home + "/", os.path.join(COPY, place) + "/"], check=True, capture_output=True)
        changed = changed or bool(copied.stdout)
    text = "Workspace { members: [%s], %s%s }\n" % (", ".join('"%s"' % p for p in sorted(places)), re.search(r'toolchain: "[^"]*"', open(os.path.join(WS, "workspace.blood")).read())[0], official.grants(places.values()))
    path = os.path.join(COPY, "workspace.blood")
    if not os.path.exists(path) or open(path).read() != text:
        with open(path, "w") as f:
            f.write(text)
    official.write_lock(COPY, places.values())
    # Letters as wide as in a browser, whatever this image has.
    home = os.path.join(COPY, "home", ".config", "gtk-4.0")
    os.makedirs(home, exist_ok=True)
    with open(os.path.join(home, "settings.ini"), "w") as f:
        f.write("[Settings]\ngtk-font-name=Inter 11\ngtk-xft-antialias=1\ngtk-xft-hinting=0\n")
    # A folder shared with a container still has the old text there for a moment, or half of the new: `settled` waits.
    if changed or not os.path.exists(os.path.join(COPY, "sums")):
        with open(os.path.join(COPY, "sums"), "w") as f:
            for place in places:
                for folder, _, names in os.walk(os.path.join(COPY, place)):
                    for name in sorted(names):
                        path = os.path.join(folder, name)
                        f.write("%s  %s\n" % (hashlib.sha256(open(path, "rb").read()).hexdigest(), os.path.relpath(path, COPY)))
    return next(iter(places))


def inside(command, size="1000x900", more=()):
    env = ["BLOOD_CALLS=off", "GSK_RENDERER=" + os.environ.get("GSK_RENDERER", "cairo"), "GTK_A11Y=test", "XDG_CONFIG_HOME=%s/home/.config" % WORK, *more]
    screen = "-screen 0 %sx24" % size
    if NATIVE:
        # A desktop that is there already is not to be used. GTK looks for one in the runtime folder too.
        plain = {k: v for k, v in os.environ.items() if k not in ("DISPLAY", "WAYLAND_DISPLAY", "BLOOD_DB")}
        plain["XDG_RUNTIME_DIR"] = os.path.join(TMP, "run")
        os.makedirs(plain["XDG_RUNTIME_DIR"], mode=0o700, exist_ok=True)
        # What the command left running in the background ends with it.
        return subprocess.run(
            ["xvfb-run", "-a", "-s", screen, "dbus-run-session", "--", "sh", "-c", "trap 'kill $(jobs -p) 2> /dev/null' EXIT; " + command],
            cwd=COPY, env={**plain, **dict(e.split("=", 1) for e in env)},
        ).returncode
    have_image()
    return linux.docker(
        "run", "--rm", "--init", "-v", COPY + ":/work", "-w", "/work", *[w for e in env for w in ("-e", e)], IMAGE,
        "xvfb-run", "-a", "-s", screen, "dbus-run-session", "--", "sh", "-c", command,
    ).returncode


def settled(command):
    """A command, once the container sees the files as they are here and has what comes from elsewhere."""
    return "for i in $(seq 40); do sha256sum --status -c sums 2> /dev/null && break; sleep 0.25; done; if [ -e package.lock ]; then blood pkg fetch; fi; " + command


def patient(command):
    """A command of Blood, again where it may have read half of a file that is still on its way."""
    return settled("[ ! -e package.lock ] || blood pkg fetch || exit 1; for i in 1 2 3; do %s > {0}/said 2>&1; CODE=$?; grep -q -e 'changed while it was read' -e 'end of file' -e unterminated {0}/said || break; sleep 2; done; cat {0}/said; [ $CODE = 0 ]".replace("{0}", TMP) % command)


def shot(command, path):
    """The folder is shared, and now and then not there for a moment."""
    name = shlex.quote(os.path.basename(path))
    return "%s %s/%s; for i in 1 2 3; do cp %s/%s out/ && break; sleep 0.3; done" % (command, TMP, name, TMP, name)


def step_in_gnome(kind, rest):
    """None for what is the same everywhere."""
    say = lambda *w: "python3 %s %s" % (SHELL, " ".join(shlex.quote(str(x)) for x in w))
    if kind in ("click", "right", "double"):
        return say("click", *rest, *{"click": (1,), "right": (3,), "double": (1, 2)}[kind])
    if kind in ("move", "drag", "wheel", "type", "key", "tap", "hold", "swipe", "slide"):
        return say(kind, *rest)
    if kind in ("fingers", "pinch"):
        sys.exit("not in GNOME: " + kind)
    return shot(say("shot"), rest[0]) if kind == "shot" else None


def step(words, gnome=False):
    """One step as commands of the shell."""
    kind, rest = words[0], words[1:]
    if gnome and step_in_gnome(kind, rest):
        return step_in_gnome(kind, rest)
    to = lambda x, y: "xdotool mousemove %d %d && sleep 0.1" % (int(x), int(y))
    if kind in ("click", "right", "double"):
        press = {"click": "click 1", "right": "click 3", "double": "click --repeat 2 --delay 80 1"}[kind]
        return "%s && xdotool %s" % (to(*rest), press)
    if kind == "drag":
        ax, ay, bx, by = map(int, rest)
        path = " && ".join("xdotool mousemove %d %d && sleep 0.02" % (ax + (bx - ax) * i // 12, ay + (by - ay) * i // 12) for i in range(1, 13))
        return "%s && xdotool mousedown 1 && sleep 0.05 && %s && xdotool mouseup 1" % (to(ax, ay), path)
    if kind == "move":
        return to(*rest)
    if kind == "wheel":
        n = int(rest[2])
        return "%s && xdotool click --repeat %d --delay 30 %d" % (to(*rest[:2]), abs(n), 5 if n > 0 else 4)
    if kind == "fingers":
        return "%s && python3 %s %s %s" % (to(*rest[:2]), FINGERS, *(float(r) for r in rest[2:]))
    if kind in ("tap", "hold", "swipe", "slide", "pinch"):
        return "python3 %s %s %s" % (TOUCH, "drag" if kind == "slide" else kind, " ".join(str(float(r)) for r in rest))
    if kind == "type":
        return "xdotool type --delay 20 -- %s" % shlex.quote(" ".join(rest))
    if kind == "key":
        return "xdotool key --delay 40 -- %s" % " ".join(shlex.quote(k) for k in rest)
    if kind == "wait":
        return "sleep %.3f" % (int(rest[0]) / 1000)
    if kind == "sh":
        return "timeout 20 sh -c %s" % shlex.quote(" ".join(rest))
    if kind == "heard":
        return "timeout 60 python3 %s %s" % (HEARD, " ".join(shlex.quote(r) for r in rest))
    if kind == "shot":
        return shot("import -window root", rest[0])
    if kind == "film":
        # Of a part of the screen, while the steps after it go on.
        x, y, wide, high = (int(n) for n in rest[:4])
        return "(ffmpeg -v error -y -f x11grab -framerate 50 -video_size %dx%d -i $DISPLAY+%d,%d -t 2 -c:v ffv1 %s/film.mkv < /dev/null &) && sleep 0.5" % (wide, high, x, y, TMP)
    if kind == "strip":
        # The pictures of the last film from where something moves, under each other.
        return "sleep 2; " + shot("ffmpeg -v error -y -i %s/film.mkv -vf mpdecimate=hi=200:lo=100:frac=0.001,tile=2x12 -frames:v 1" % TMP, rest[0])
    sys.exit("no such step: " + kind)


def on_a_desktop(args, name, command):
    """The command on it, and what it needs to be told. Nothing of this user's own is in it."""
    who = args.id or name
    wide, high = (int(n) * args.scale for n in args.size.split("x"))
    begin = [
        "export XDG_RUNTIME_DIR={0}/run XDG_CONFIG_HOME={0}/config XDG_DATA_HOME={0}/data XDG_STATE_HOME={0}/state XDG_CACHE_HOME={0}/cache",
        "mkdir -m 700 -p {0}/run; mkdir -p {0}/config {0}/data/applications {0}/state {0}/cache",
        "printf '[Desktop Entry]\\nType=Application\\nName=%s\\nExec=true\\nIcon=applications-system\\n' > {0}/data/applications/%s.desktop" % (who.split(".")[-1], who),
        "dbus-update-activation-environment XDG_RUNTIME_DIR XDG_CONFIG_HOME XDG_DATA_HOME XDG_STATE_HOME XDG_CACHE_HOME XDG_CURRENT_DESKTOP",
    ]
    if args.desktop == "plasma":
        begin += [
            "kwin_wayland --x11-display $DISPLAY --width %d --height %d --scale %d --no-lockscreen > {0}/kwin 2>&1 & sleep 3" % (wide, high, args.scale),
            "xdotool search --name kwin windowfocus; export WAYLAND_DISPLAY=wayland-0 GDK_BACKEND=wayland QT_QPA_PLATFORM=wayland",
            "dbus-update-activation-environment WAYLAND_DISPLAY QT_QPA_PLATFORM; kded5 > {0}/kded 2>&1 & sleep 1",
            "plasmashell > {0}/plasma 2>&1 & sleep 9",
        ]
        more = ["XDG_CURRENT_DESKTOP=KDE", "KDE_FULL_SESSION=true", "KDE_SESSION_VERSION=5", "KWIN_WAYLAND_NO_PERMISSION_CHECKS=1", "KWIN_COMPOSE=Q", "QT_QUICK_BACKEND=software"]
    elif args.desktop == "sway":
        # One window has all of the screen; there is no bar and no background of anybody's.
        begin += [
            "printf 'output X11-1 resolution %dx%d scale %d\\ndefault_border none\\n' > {0}/swayrc" % (wide, high, args.scale),
            "sway -c {0}/swayrc > {0}/sway 2>&1 & sleep 2",
            "xdotool search --name sway windowfocus || xdotool search --name wlroots windowfocus; export WAYLAND_DISPLAY=wayland-1 GDK_BACKEND=wayland; dbus-update-activation-environment WAYLAND_DISPLAY",
        ]
        more = ["XDG_CURRENT_DESKTOP=sway", "WLR_BACKENDS=x11", "WLR_RENDERER=pixman"]
    else:
        dock = args.desktop == "ubuntu"
        begin += [
            "gsettings set org.gnome.desktop.interface color-scheme %s" % ("prefer-dark" if args.dark else "default"),
            "gsettings set org.gnome.shell enabled-extensions %s" % ("\"['ubuntu-dock@ubuntu.com']\"" if dock else "[]"),
            "gsettings set org.gnome.desktop.interface scaling-factor %d" % args.scale,
            "gsettings set org.gnome.desktop.interface gtk-theme %s" % shlex.quote(args.theme or "Adwaita"),
            "gnome-shell --headless --virtual-monitor %dx%d --unsafe-mode --wayland --no-x11 > {0}/shell 2>&1 & python3 %s ready" % (wide, high, SHELL),
            "export WAYLAND_DISPLAY=wayland-0 GDK_BACKEND=wayland; dbus-update-activation-environment WAYLAND_DISPLAY",
        ]
        more = ["XDG_CURRENT_DESKTOP=" + ("ubuntu:GNOME" if dock else "GNOME"), "LIBGL_ALWAYS_SOFTWARE=1"]
    # One that ends with "&" needs no more.
    return "".join(b + "; " for b in begin).replace("{0}", TMP) + command, more


def run(args, words):
    place = sync(args.dir)
    name = places_of.name_of(args.dir)
    out = os.path.join(COPY, "out")
    os.makedirs(out, exist_ok=True)
    built = inside("(%s) && blood build %s.main -o out/%s" % (patient("blood check " + place), name, name))
    if built:
        return built
    steps = [s.split() for s in args.do.split(";") if s.strip()]
    shots = [s[1] for s in steps if s[0] in ("shot", "strip")]
    if args.picture:
        steps.append(["shot", args.picture])
        shots.append(args.picture)
    acts = "; ".join("%s; sleep 0.25" % step(s, args.desktop in ("gnome", "ubuntu")) for s in steps)
    # The program goes on until somebody closes it, so it is closed when the hand is done.
    command = "out/%s %s & P=$!; sleep 2.5; kill -0 $P || { wait $P; echo \"ended: $?\"; exit 1; }; %s; kill -0 $P || { wait $P; echo \"ended: $?\"; exit 1; }; kill $P" % (name, " ".join(shlex.quote(w) for w in words), acts or "true")
    more = (["ADW_DEBUG_COLOR_SCHEME=prefer-dark"] if args.dark else [])
    if any(s[0] == "heard" for s in steps):
        # The later one counts. Without a screen reader it is off, as nobody hears it.
        more.append("GTK_A11Y=atspi")
    if args.desktop:
        command, told = on_a_desktop(args, name, command)
        more += told
    elif args.wayland:
        # In a window as large as the screen, so that the same hand works there.
        with open(os.path.join(out, "sway"), "w") as f:
            f.write("output X11-1 resolution %s scale %d\nfor_window [app_id=\".*\"] floating enable\n" % (args.size, args.scale))
        command = ("export XDG_RUNTIME_DIR={0}/run; mkdir -m 700 -p {0}/run; sway -c out/sway > {0}/sway 2>&1 & sleep 2; ".replace("{0}", TMP) +
                   "xdotool search --name sway windowfocus || xdotool search --name wlroots windowfocus; export WAYLAND_DISPLAY=wayland-1 GDK_BACKEND=wayland; " + command)
        more += ["WLR_BACKENDS=x11", "WLR_RENDERER=pixman"]
    elif args.touch:
        wide, high = args.size.split("x")
        command = ("export XDG_RUNTIME_DIR={0}/run; mkdir -m 700 -p {0}/run; kwin_wayland --x11-display $DISPLAY --width %s --height %s --scale %d --no-lockscreen --no-global-shortcuts > {0}/kwin 2>&1 & sleep 3; ".replace("{0}", TMP) % (wide, high, args.scale) +
                   "xdotool search --name kwin windowfocus; export XDG_RUNTIME_DIR={0}/run WAYLAND_DISPLAY=wayland-0 GDK_BACKEND=wayland; ".replace("{0}", TMP) + command)
        # Without the first a program may not play the fingers, and the second is for a machine without a GPU.
        more += ["KWIN_WAYLAND_NO_PERMISSION_CHECKS=1", "KWIN_COMPOSE=Q"]
    else:
        command = "openbox & picom --backend xrender & sleep 0.5; " + command
        more += ["GDK_SCALE=%d" % args.scale, "GDK_BACKEND=x11"]
    if args.gpu:
        if not NATIVE or not (os.path.exists(LENT) or os.path.exists("/dev/dri")):
            sys.exit("--gpu: there is no graphics card for this Linux")
        more += ["GSK_RENDERER=" + os.environ.get("GSK_RENDERER", "ngl"), *(["GALLIUM_DRIVER=d3d12"] if os.path.exists(LENT) else [])]
        more = [m for m in more if m != "LIBGL_ALWAYS_SOFTWARE=1"]
    code = inside(command, args.size, more)
    for shot in shots:
        made = os.path.join(out, os.path.basename(shot))
        if os.path.exists(made):
            os.makedirs(os.path.dirname(os.path.abspath(shot)), exist_ok=True)
            shutil.move(made, shot)
    return code


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("what", choices=["check", "test", "run"])
    p.add_argument("dir")
    p.add_argument("--picture")
    p.add_argument("--do", default="")
    p.add_argument("--size", default="560x880")
    p.add_argument("--dark", action="store_true")
    p.add_argument("--scale", type=int, default=1)
    p.add_argument("--wayland", action="store_true")
    p.add_argument("--touch", action="store_true")
    p.add_argument("--desktop", choices=sorted(DESKTOPS))
    p.add_argument("--theme", help="of GTK, on GNOME; each of Ubuntu's has an accent: Yaru-purple")
    p.add_argument("--gpu", action="store_true")
    p.add_argument("--id")
    args, rest = p.parse_known_args()
    if args.what == "run":
        return run(args, [w for w in rest if w != "--"])
    place = sync(args.dir)
    # WebKit makes a sandbox of its own, which a container does not let it. The pages of tests are ours.
    more = [] if NATIVE else ["WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS=1"]
    return inside(patient("blood %s %s" % (args.what, " ".join(shlex.quote(a) for a in [place, *rest]))), more=more)


if __name__ == "__main__":
    sys.exit(main())
