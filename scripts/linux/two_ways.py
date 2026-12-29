#!/usr/bin/env python3
"""Every page of the gallery drawn by the graphics card and by cairo, and how much the two differ, the most first.

    scripts/there.py linux --get .shots python3 scripts/linux/two_ways.py [--look dark] [--skin NAME] [--dir .shots] [PAGE…]

It wants apps/gallery/cmd/linux as `linux_ui.py run` has built it. For each page that differs there is a picture: the card,
cairo, and between them where they differ. Pages that move differ by themselves.
"""
import argparse, concurrent.futures, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
COPY = os.path.expanduser("~/.cache/blood-linux-ui/" + os.path.basename(ROOT))
WAYS = {"card": {"GSK_RENDERER": os.environ.get("GSK_RENDERER", "ngl"), **({"GALLIUM_DRIVER": "d3d12"} if os.path.exists("/dev/dxg") else {})}, "cairo": {"GSK_RENDERER": "cairo"}}


def drawn(page, way, args):
    to = os.path.join(args.dir, "%s-%s.png" % (page, way))
    run = os.path.join("/tmp", "two-ways-%d-%s-%s" % (os.getpid(), page, way))
    os.makedirs(run, mode=0o700, exist_ok=True)
    env = {k: v for k, v in os.environ.items() if k not in ("DISPLAY", "WAYLAND_DISPLAY")}
    env.update(WAYS[way], XDG_RUNTIME_DIR=run, GTK_A11Y="none", GDK_BACKEND="x11")
    act = "out/ui_pages %s %s %s > %s/said 2>&1 & P=$!; sleep %s; import -window root %s; kill -0 $P 2> /dev/null || echo gone >> %s/said; kill $P 2> /dev/null; grep -E 'gone|CRITICAL|Gsk|OpenGL|shader' %s/said | head -5" % (page, args.look, args.skin, run, args.wait, to, run, run)
    r = subprocess.run(["xvfb-run", "-a", "-s", "-screen 0 %sx24" % args.size, "dbus-run-session", "--", "sh", "-c", act], cwd=COPY, env=env, capture_output=True, text=True)
    subprocess.run(["rm", "-rf", run])
    return to, "\n".join(l for l in r.stdout.splitlines() if "xdg-desktop-portal" not in l and re.search("gone|CRITICAL|Gsk|OpenGL|shader", l))


def both(page, args):
    (a, said), (b, _) = drawn(page, "card", args), drawn(page, "cairo", args)
    if not (os.path.exists(a) and os.path.exists(b)):
        return page, 1e9, "no picture " + said
    to = os.path.join(args.dir, page + "-diff.png")
    # Letters are smoothed a little differently, which is not worth a word: only what is wider than a line counts.
    r = subprocess.run(["convert", a, b, "-compose", "difference", "-composite", "-colorspace", "gray", "-threshold", "4%", "-morphology", "Erode", "Square:1", "-write", to, "-format", "%[fx:mean*w*h]", "info:"], capture_output=True, text=True)
    n = float(r.stdout or 1e9)
    if n > args.least:
        subprocess.run(["convert", a, to, b, "+append", os.path.join(args.dir, page + ".png")])
    for f in (a, b, to):
        os.path.exists(f) and os.remove(f)
    return page, n, said


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("pages", nargs="*")
    p.add_argument("--look", default="light")
    p.add_argument("--skin", default="default")
    p.add_argument("--size", default="1180x900")
    p.add_argument("--wait", default="3")
    p.add_argument("--least", type=float, default=20)
    p.add_argument("--dir", default=".shots")
    args = p.parse_args()
    args.dir = os.path.abspath(args.dir)
    os.makedirs(args.dir, exist_ok=True)
    text = open(os.path.join(ROOT, "apps/gallery/app/catalog.blood")).read()
    pages = args.pages or re.findall(r'Page \{ id: "([\w-]+)"', text)
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        for page, n, said in sorted(pool.map(lambda x: both(x, args), pages), key=lambda x: -x[1]):
            print("%9d  %s  %s" % (n, page, said.replace("\n", " | ")))


if __name__ == "__main__":
    sys.exit(main())
