#!/usr/bin/env python3
"""The panel for photos, in a simulator of an iPhone: what the user chooses arrives, without the place where it was taken.

    scripts/photos.py [--on UDID] [--app FILE.app]

It makes e2e/photos/cmd/ios, or takes FILE.app, installs it anew, puts one more photo into the library of the simulator, chooses with real
touches (scripts/touch.py), and looks at the copies the app has kept. A few minutes. There is no camera in a simulator: only that this is said.
"""
import argparse, json, pathlib, re, struct, subprocess, sys, time, zlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
ID = "dev.blood.photostrial"
WORK = ROOT / ".scratch" / "photos"


def sim(*words):
    return subprocess.run(["xcrun", "simctl", *words], capture_output=True, text=True, check=True).stdout.strip()


def booted():
    all = json.loads(sim("list", "devices", "booted", "-j"))["devices"]
    ids = [d["udid"] for name, some in all.items() if "iOS" in name for d in some]
    return ids[0] if ids else sys.exit("no iPhone or iPad simulator is booted")


def facts(file):
    """Size and orientation as the system reads them, and whether it says anything of a place."""
    said = subprocess.run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", "-g", "orientation", "-g", "format", str(file)], capture_output=True, text=True, check=True).stdout
    get = lambda name: (re.search(name + r": (\S+)", said) or [None, None])[1]
    return int(get("pixelWidth")), int(get("pixelHeight")), get("orientation"), get("format")


def exif(file):
    """The numbers of the tags in the first list of its Exif."""
    b = file.read_bytes()
    at = b.find(b"Exif\0\0")
    if at < 0:
        return []
    t = b[at + 6:]
    e = "<" if t[:2] == b"II" else ">"
    first = struct.unpack(e + "I", t[4:8])[0]
    n = struct.unpack(e + "H", t[first:first + 2])[0]
    return [struct.unpack(e + "H", t[first + 2 + i * 12:first + 4 + i * 12])[0] for i in range(n)]


def photo():
    """600 by 400, to be turned to the right, taken in the sea at 1 degree north and 2 degrees west in the year 2030, so it is the newest."""
    WORK.mkdir(parents=True, exist_ok=True)
    chunk = lambda name, body: struct.pack(">I", len(body)) + name + body + struct.pack(">I", zlib.crc32(name + body))
    rows = b"".join(b"\0" + b"\xff\0\0" * 300 + b"\0\0\xff" * 300 for _ in range(400))
    png, jpg = WORK / "sea.png", WORK / "sea.jpg"
    png.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 600, 400, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))
    subprocess.run(["sips", "-s", "format", "jpeg", str(png), "--out", str(jpg)], capture_output=True, check=True)
    entry = lambda tag, kind, count, value: struct.pack(">HHI", tag, kind, count) + value
    # The first list at 8 has three entries, that of the photo two, that of the place four; then their long values.
    photo_at, place_at = 8 + 2 + 36 + 4, 8 + 2 + 36 + 4 + 2 + 12 + 4
    long_at = place_at + 2 + 48 + 4
    degrees = lambda d: struct.pack(">6I", d, 1, 0, 1, 0, 1)
    tiff = b"MM\0\x2a" + struct.pack(">I", 8)
    tiff += struct.pack(">H", 3) + entry(0x0112, 3, 1, struct.pack(">HH", 6, 0)) + entry(0x8769, 4, 1, struct.pack(">I", photo_at)) + entry(0x8825, 4, 1, struct.pack(">I", place_at)) + bytes(4)
    tiff += struct.pack(">H", 1) + entry(0x9003, 2, 20, struct.pack(">I", long_at + 48)) + bytes(4)
    tiff += struct.pack(">H", 4) + entry(1, 2, 2, b"N\0\0\0") + entry(2, 5, 3, struct.pack(">I", long_at)) + entry(3, 2, 2, b"W\0\0\0") + entry(4, 5, 3, struct.pack(">I", long_at + 24)) + bytes(4)
    tiff += degrees(1) + degrees(2) + b"2030:01:02 03:04:05\0"
    body = b"Exif\0\0" + tiff
    jpg.write_bytes(b"\xff\xd8\xff\xe1" + struct.pack(">H", len(body) + 2) + body + jpg.read_bytes()[2:])
    assert 0x8825 in exif(jpg) and facts(jpg)[:2] == (600, 400)
    return jpg


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--on", metavar="UDID")
    p.add_argument("--app", metavar="FILE.app")
    a = p.parse_args()
    on = a.on or booted()
    app = a.app
    if not app:
        subprocess.run([sys.executable, ROOT / "scripts/apple.py", "app", "e2e/photos/cmd/ios", "--name", "PhotosTrial", "--id", ID, "--on", "ios", "--out", WORK], check=True)
        app = WORK / "PhotosTrial.app"
    subprocess.run(["xcrun", "simctl", "uninstall", on, ID], capture_output=True)
    sim("install", on, str(app))
    sim("addmedia", on, str(photo()))
    home = pathlib.Path(sim("get_app_container", on, ID, "data"))
    news = home / "Documents" / "news.txt"
    wrong = []

    def trial(name, steps, right):
        """Starts the app and touches it. `right` is asked about the lines it wrote."""
        for old in (home / "Documents").glob("*"):
            old.unlink()
        subprocess.run(["xcrun", "simctl", "terminate", on, ID], capture_output=True)
        sim("launch", on, ID)
        time.sleep(2)
        done = subprocess.run([sys.executable, ROOT / "scripts/touch.py", ID, *steps, "--on", on], capture_output=True, text=True)
        said = news.read_text().splitlines() if news.exists() else []
        left = [f.name for f in (home / "tmp").glob("photo_panel-*")]
        try:
            ok = done.returncode == 0 and said.count("start") == 1 and said[-1] == "ended" and not left and right(said)
        except (IndexError, FileNotFoundError, subprocess.CalledProcessError):
            ok = False
        print("ok  " if ok else "FAIL", name, flush=True)
        if not ok:
            wrong.append(name)
            print("\n".join([done.stdout + done.stderr, *said, *left]))

    copy = lambda n: home / "Documents" / f"copy-photo-{n}.jpg"
    # What the picker calls the photo of 2030.
    newest = "part Photo, January 02, 2030"

    def whole(said):
        return "photos 1 missed 0" in said and facts(copy(1))[:2] == (600, 400) and exif(copy(1)) == [0x0112] and "6" in str(orientation(copy(1)))

    def orientation(file):
        b = file.read_bytes()
        return b[b.find(b"Exif\0\0") + 6 + 8 + 2 + 9]

    trial("one photo keeps its pixels and which way is up, and loses its place and its time", ["find One", "wait 4", newest, "wait 5"], whole)
    trial("several come in the order they were touched, smaller and upright", ["find Small ones", "wait 4", "part Photo, March 31, 2018", newest, "find Add", "wait 12"],
          lambda s: "photos 2 missed 0" in s and max(facts(copy(1))[:2]) == 300 and facts(copy(2))[:2] == (200, 300) and not any(0x8825 in exif(copy(n)) or 0x0112 in exif(copy(n)) for n in (1, 2)))
    trial("who leaves has chosen nothing", ["find One", "wait 4", "find Cancel", "wait 2"], lambda s: "not: It was left without an answer" in s)
    trial("who draws the sheet down has left it too", ["find One", "wait 4", "swipe 200 70 200 860", "wait 2"], lambda s: "not: It was left without an answer" in s)
    trial("one panel comes after another", ["find One", "wait 4", "find Cancel", "find One", "wait 4", "find Cancel", "wait 2"], lambda s: s.count("ended") == 2)
    subprocess.run(["xcrun", "simctl", "uninstall", on, ID], capture_output=True)
    sys.exit(1 if wrong else 0)


main()
