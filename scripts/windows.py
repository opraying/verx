#!/usr/bin/env python3
"""Checks the Windows bindings here, and runs them on a machine with Windows.

    scripts/windows.py metadata          fetches what the bindings are made from into .scratch/windows
    scripts/windows.py check [package…]  blood check, over there; on this machine if WINDOWS_SSH is not set. A folder of a program
                                         counts as well, and all programs for Windows if there is no name
    scripts/windows.py test [package…] [-k TEXT]…  blood test; with -k only the tests that have one of these texts in their name
    scripts/windows.py verify            both for all of them, and the structs against the headers of the SDK
    scripts/windows.py run DIR [PNG]     builds the program in DIR, as probes/windows/d2d_demo, runs it for some seconds with a
                                         window of its own, writes a picture of that, and closes it
    scripts/windows.py run DIR FOLDER WORDS…  the same once for each of the words, which the program is told; a picture for each
    scripts/windows.py act DIR FOLDER FILE  builds it, and does what the file says in its windows. A line is "WORDS | STEP; STEP": what the
                                         program is told, and what a hand does then, as scripts/windows/hands.ps1 has it. "shot NAME"
                                         puts a picture into FOLDER
    scripts/windows.py updates           an app without a window takes newer versions of itself over there, from packing it to going back
    scripts/windows.py libraries         finds out again what gen/windows/libraries.tsv says
    scripts/windows.py sh COMMAND        anything else over there, where the workspace is

WINDOWS_SSH says how to reach the machine, as ssh has it: user@host. It needs an OpenSSH server, rsync of MSYS2, the build
tools of Visual Studio with an SDK, and a clang on its path or llvm-mingw from winget. Blood is what is installed there if it
is the right one, and otherwise put beside the rest. Programs with windows run in the session of whoever is logged in there.
WINDOWS_TAGS picks tests of the packages that need a screen by their tag; "plain" are those without one.

Every checkout has its own folder there, so that nobody writes over the work of another: D:\\Workspace\\verx for the
main one, and .scratch\\NAME in it for a worktree in .scratch/NAME. All this goes to .scratch\\windows in that folder, as here,
and touches nothing else. WINDOWS_DIR names another folder.
"""
import fcntl, glob, hashlib, html, os, re, shutil, subprocess, sys, time, urllib.request, zipfile

import near
import official
import places

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(ROOT, ".scratch", "windows")
# From nuget.org. The licence of the metadata is that of the Windows SDK, so it is no part of the repository.
PACKAGES = [
    ("Microsoft.Windows.SDK.Win32Metadata", "71.0.60-preview", "4ed9996a959a819b6e81b86f6a394319aec0cc4d0e54c216daef12e95694c712", "Windows.Win32.winmd"),
    ("Microsoft.Windows.SDK.Win32Docs", "0.1.42-alpha", "e83bf398dceb1957d698d24daa8a23f986beedb0109727a0ee99b229a525230b", "apidocs.msgpack"),
]
# The metadata of the Windows Runtime and its documentation, and those of the Windows App SDK, which WinUI is part of.
RUNTIME = [
    ("microsoft.windows.sdk.net.ref", "10.0.26100.87", "2c1c57cae573ebca97f41cd257650161d5e610c009ddbd99cfc0774af01f0663"),
    ("microsoft.windowsappsdk.interactiveexperiences", "1.8.260708001", "496eea92d353b5d3601b67353f06dcadd6d2d9b635575acebe6e42587dbfad76"),
    ("microsoft.windowsappsdk.winui", "1.8.260803003", "bdf72c0cbc385ba6e6ab916b17d3aa00950811c9d6372d11ac2f32f1c83f2496"),
    ("microsoft.windowsappsdk.foundation", "1.8.260803002", "b9232041afd605b606c6f78f442d92ead0076453f1f2a3260d2b7f8089bcab0e"),
    # The one that this WinUI was built with.
    ("microsoft.web.webview2", "1.0.3179.45", "70bd381c5d67f97a6a80294001cde125ab5b24b6d36098ad901d8e15efd752d0"),
]


def fail(text):
    sys.exit("windows.py: " + text)


def package_of(name, version, digest):
    low = name.lower()
    return brought(name + ".nupkg", f"https://api.nuget.org/v3-flatcontainer/{low}/{version}/{low}.{version}.nupkg", digest)


def brought(name, url, digest):
    """A file from elsewhere, whose content has to be the known one."""
    os.makedirs(WORK, exist_ok=True)
    path = os.path.join(WORK, name)
    if not os.path.exists(path):
        print("fetching", url, file=sys.stderr)
        urllib.request.urlretrieve(url, path + ".part")
        os.replace(path + ".part", path)
    with open(path, "rb") as f:
        got = hashlib.sha256(f.read()).hexdigest()
    if got != digest:
        fail(f"{path} is not the one that is expected: {got}")
    return path


def fetch(name, version, digest, wanted):
    """Takes one file out of a package."""
    there = os.path.join(WORK, wanted)
    if os.path.exists(there):
        return there
    package = package_of(name, version, digest)
    with zipfile.ZipFile(package) as z:
        [inside] = [n for n in z.namelist() if n.split("/")[-1] == wanted]
        with z.open(inside) as src, open(there + ".part", "wb") as to:
            while block := src.read(1 << 20):
                to.write(block)
    os.replace(there + ".part", there)
    return there


def web_pages():
    """What an app with web pages has beside it: the Windows App SDK needs this one, and does not have it from 1.6 on."""
    name = "Microsoft.Web.WebView2.Core.dll"
    to = os.path.join(WORK, name)
    if not os.path.exists(to):
        with zipfile.ZipFile(package_of(*RUNTIME[-1])) as z, open(to + ".part", "wb") as out:
            out.write(z.read("runtimes/win-x64/native_uap/" + name))
        os.replace(to + ".part", to)
    return to


def unpack(data):
    """MessagePack, as far as the documentation uses it."""
    at = 0

    def take(n):
        nonlocal at
        at += n
        return data[at - n : at]

    def number(n):
        return int.from_bytes(take(n), "big")

    def value():
        c = number(1)
        if c < 0x80:
            return c
        if c < 0x90:
            return {value(): value() for _ in range(c & 15)}
        if c < 0xA0:
            return [value() for _ in range(c & 15)]
        if c < 0xC0:
            return take(c & 31).decode("utf-8", "replace")
        if c == 0xC0:
            return None
        if c in (0xC2, 0xC3):
            return c == 0xC3
        if 0xCC <= c <= 0xCF:
            return number(1 << (c - 0xCC))
        if 0xD9 <= c <= 0xDB:
            return take(number(1 << (c - 0xD9))).decode("utf-8", "replace")
        if c in (0xDC, 0xDD):
            return [value() for _ in range(number(2 if c == 0xDC else 4))]
        if c in (0xDE, 0xDF):
            return {value(): value() for _ in range(number(2 if c == 0xDE else 4))}
        fail(f"byte {c:#x} at {at} of the documentation")

    return value()


def said(text, name=""):
    """The first sentence, without HTML and Markdown."""
    text = re.sub(r"^\s*Type:.*?(\n\n|$)", "", text or "", flags=re.S)
    text = re.split(r"<(?:div|table|dl|ul|h\d|img|pre)\b|\n\s*\n|```", text.strip())[0]
    text = re.sub(r"<[^>]*>", "", text)
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)*", r"\1", text)
    text = html.unescape(text).replace("\\_", "_").replace("**", "").replace("\u00a0", " ")
    text = re.sub(r"\s+", " ", text).strip()
    # What tells pages of one title apart is no part of the sentence.
    text = re.sub(r"\s*\((?:Unicode|ANSI|overload \d+/\d+|[\w.:]+(?: (?:function|structure|macro|enumeration))?|\w+\.h)\)$", "", text)
    end = re.search(r"(?<!e\.g)(?<!i\.e)(?<!etc)(?<! vs)\.(?=\s+[A-Z`])", text)
    if end:
        text = text[: end.end()]
    text = text.strip()
    if len(text) < 4 or text.lower().rstrip(".") in ("reserved", "tbd", "not supported") or text.startswith(("Learn more", "This topic")):
        return ""
    if len(text) > 400:
        text = text[:400].rsplit(" ", 1)[0] + "…"
    return text


# How the documentation puts it that a pointer may be left out; the metadata does not have all of these.
MAY = re.compile(r"\b(?:can|may) (?:also )?be (?:set to |specified as |a |either )?(?:NULL|nullptr)\b|^(?:\[in[^\]]*\] )?(?:Optional\b|An optional\b)|\bThis parameter is optional\b|\b(?:set|pass|specify|use) (?:this parameter |this value |this )?(?:to |as )?(?:NULL|nullptr)\b|\bIf (?:this|the) (?:parameter|value|pointer|argument) is (?:set to )?(?:NULL|nullptr)\b|Meaning NULL\b", re.I)
MAY_NOT = re.compile(r"\b(?:must not|cannot|can't|may not|should not) be (?:set to )?(?:NULL|nullptr)\b", re.I)


def may_be_missing(text):
    text = re.sub(r"^\s*Type:.*?(\n\n|$)", "", text or "", flags=re.S)
    text = html.unescape(re.sub(r"<[^>]*>", " ", text)).replace("*", "").replace("`", "")
    text = re.sub(r"\s+", " ", text).strip()
    return bool(MAY.search(text)) and not MAY_NOT.search(text)


def metadata():
    fetch(*PACKAGES[0])
    source = fetch(*PACKAGES[1])
    to = os.path.join(WORK, "docs.tsv")
    if os.path.exists(to):
        return
    with open(source, "rb") as f:
        known = unpack(f.read())
    with open(to + ".part", "w") as out:
        for name, (link, summary, _, args, fields, *_) in sorted(known.items()):
            if text := said(summary):
                out.write(f"{name}\t{text}\t{link or ''}\n")
            for field, about in sorted((fields or {}).items()):
                if text := said(about):
                    out.write(f"{name}.{field}\t{text}\n")
            for arg, about in sorted((args or {}).items()):
                if may_be_missing(about):
                    out.write(f"{name}({arg}\t\n")
    os.replace(to + ".part", to)


def runtime_metadata():
    """All of the metadata into winrt/, and the first sentences of the documentation into winrt.tsv."""
    to = os.path.join(WORK, "winrt.tsv")
    if os.path.exists(to):
        return
    folder = os.path.join(WORK, "winrt")
    shutil.rmtree(folder, ignore_errors=True)
    os.makedirs(folder)
    lines = {}
    for name, version, digest in RUNTIME:
        with zipfile.ZipFile(package_of(name, version, digest)) as z:
            for inside in z.namelist():
                parts = inside.split("/")
                # For the system since build 17763, the oldest that programs run on; it differs in nothing that matters here.
                if parts[0] not in ("winmd", "metadata", "lib") or "10.0.18362.0" in parts:
                    continue
                if (parts[0] != "lib" or len(parts) == 2) and inside.endswith(".winmd"):
                    with z.open(inside) as src, open(os.path.join(folder, parts[-1]), "wb") as out:
                        shutil.copyfileobj(src, out)
                if inside.endswith("Microsoft.Windows.SDK.NET.xml") or parts[0] == "metadata" and inside.endswith(".xml") or inside == "lib/net462/Microsoft.Web.WebView2.Core.xml":
                    read_comments(z.read(inside).decode("utf-8-sig"), lines)
    with open(to + ".part", "w") as f:
        for name in sorted(lines):
            f.write(f"{name}\t{lines[name]}\n")
    os.replace(to + ".part", to)


def read_comments(text, lines):
    """The comments of C#: `T:Namespace.Class`, `P:Namespace.Class.Property`, `M:Namespace.Class.Method(Types)`."""
    for name, body in re.findall(r'<member name="\w:([^"]*)"[^>]*>(.*?)</member>', text, flags=re.S):
        name = name.split("(")[0]
        summary = re.search(r"<summary>(.*?)</summary>", body, flags=re.S)
        plain = re.sub(r'<(?:see|paramref|seealso)[^>]*(?:cref|name|langword)="(?:\w:)?([^"]*)"[^>]*/?>', lambda m: m.group(1).split("(")[0].split(".")[-1], summary.group(1)) if summary else ""
        plain = re.sub(r"<[^>]*>", "", html.unescape(plain))
        if (line := said(plain)) and name not in lines:
            lines[name] = line
        given = " ".join(re.findall(r"<(?:returns|value)>(.*?)</(?:returns|value)>", body, flags=re.S))
        if re.search(r"\bnull\b", given + " " + plain) and not re.search(r"(?:never|not|isn't|cannot be) null", given):
            lines[name + "?"] = ""
        for arg, about in re.findall(r'<param name="([^"]*)">(.*?)</param>', body, flags=re.S):
            if re.search(r"\b(?:can|may) be null\b|\bor null\b|\bnull to\b|\b(?:pass|specify|use|set to) null\b", about):
                lines[f"{name}.{arg}?"] = ""


BLOOD = "0.0.25"
BLOOD_DIGEST = "5a1b0c39c73243f5371d05e60f9f9880255f1d8e3b5069a86c4c77f4bf81b914"
COPY = os.path.join(WORK, "ws")
BINDINGS = os.path.join(ROOT, "bindings", "windows")
# What is made with them, and the packages for every system that this needs.
UPPER = os.path.join(ROOT, "hosts", "windows")
SHARED = [places.place(ROOT, n) for n in ("colors", "platform", "fabric", "reactive", "reconciler", "taffy", "tailwind", "ui_core", "pixels", "ui_motion", "ui_work", "clipboard", "file_panel", "notices", "outward", "playing", "emblem", "webgpu", "device", "formats", "images", "identity", "location", "permissions", "sounds", "spoken", "pads", "around", "ui", "ui_host", "ui_pictures", "ui_windows", "canvas_trial", "http_trial", "lasting_trial", "updates", "app_updates")]
# What is brought over there, and replaced each time.
FOLDERS = ["apps", "e2e", "probes", "bindings", "caps", "core", "data", "fx", "fx_sys", "graphics", "guest", "hosts", "programs", "server", "ui", "vendor", "gen"]


def twin():
    """The folder over there that stands for this checkout."""
    above, name = os.path.split(ROOT)
    return "D:\\Workspace\\verx" + (f"\\.scratch\\{name}" if os.path.basename(above) == ".scratch" else "")


THERE = os.environ.get("WINDOWS_DIR", twin()) + "\\.scratch\\windows"


def packages(names=()):
    lists = [os.path.join(ROOT, "gen", "windows", n) for n in ("packages.tsv", "winrt.tsv")]
    return list(names) or [line.split("\t")[0] for name in lists for line in open(name) if not line.startswith("#")] + [places.name_of(p) for p in sorted(glob.glob(os.path.join(UPPER, "*"))) if os.path.exists(os.path.join(p, "package.blood"))]


def member(name):
    """Where a package is in the workspace."""
    there = [places.on(ROOT, shelf).get(name) for shelf in places.shelves_of("windows")]
    return next((t for t in there if t), "bindings/windows/" + name)


def folder_of(name):
    return os.path.join(ROOT, *member(name).split("/"))


def has_tests(name):
    return any(f.endswith("_tests.blood") for f in os.listdir(folder_of(name)))


def asked_by(program):
    """The packages of the workspace, beside those that are always there, that a program needs and those need in turn."""
    out, open_, apps = [], [program], places.libraries(ROOT)
    while open_:
        for name in re.findall(r'Dep \{ name: "(\w+)"', open(os.path.join(open_.pop(), "package.blood")).read()):
            at = places.place(ROOT, name)
            # `shell` is one for the Mac as well.
            if at and at not in SHARED + out and not os.path.isdir(os.path.join(BINDINGS, name)):
                out.append(at)
                open_.append(os.path.join(ROOT, at))
            # A program of another system may be called as a library is: ui_windows and sign_in.
            if not at and name in apps and apps[name] not in out:
                out.append(apps[name])
                open_.append(os.path.join(ROOT, apps[name]))
    return out


def entries():
    """The programs for Windows, of the apps and by themselves."""
    return places.entries(ROOT, "windows")


def sync(*folders, more=()):
    """Brings the copy of the workspace up to date, with these programs, and more packages at their own places."""
    for part in FOLDERS:
        os.makedirs(os.path.join(COPY, part), exist_ok=True)
    # What is always there needs others in turn, too.
    always = [os.path.join(ROOT, *s.split("/")) for s in SHARED] + [os.path.dirname(p) for p in glob.glob(os.path.join(UPPER, "*", "package.blood"))]
    parts = SHARED + sorted({p for f in always + list(folders) for p in asked_by(f) if not p.startswith("hosts/windows/")} | set(more))
    for part in ["bindings/windows", "hosts/windows"] + parts:
        os.makedirs(os.path.join(COPY, part), exist_ok=True)
        subprocess.run(["rsync", "-a", "--checksum", "--delete", os.path.join(ROOT, part) + "/", os.path.join(COPY, part) + "/"], check=True)
    places.sweep(COPY, parts)
    programs = os.path.join(COPY, "programs")
    shutil.rmtree(programs, ignore_errors=True)
    os.makedirs(programs)
    for f in folders:
        shutil.copytree(f, os.path.join(programs, places.name_of(f)), ignore=shutil.ignore_patterns("out"))
    homes = [os.path.join(COPY, p) for p in parts] + [os.path.dirname(p) for above in ("bindings/windows", "hosts/windows", "programs") for p in glob.glob(os.path.join(COPY, above, "*", "package.blood"))]
    official.write_lock(COPY, homes)
    with open(os.path.join(COPY, "workspace.blood"), "w") as f:
        f.write("Workspace { members: [" + ", ".join(f'"{m}"' for m in ["bindings/windows/*", "hosts/windows/*", "programs/*"] + parts) + "]" + official.grants(homes) + " }\n")


def here(command):
    env = dict(os.environ, BLOOD_TOOLCHAIN=BLOOD, BLOOD_CALLS="off", PATH=os.path.expanduser("~/.blood/bin") + ":" + os.environ["PATH"])
    return subprocess.run(command, cwd=COPY, env=env).returncode


def host():
    return os.environ.get("WINDOWS_SSH") or fail("WINDOWS_SSH does not say where a machine with Windows is")


def send(*files):
    subprocess.run(["scp", "-q", "-o", "BatchMode=yes", *files, host() + ":" + THERE.replace("\\", "/") + "/"], check=True)


def ssh(command):
    return subprocess.run(["ssh", "-o", "BatchMode=yes", "-o", "LogLevel=ERROR", host(), command]).returncode


def toolchain():
    """Blood itself: the one installed there, or in blood\\ beside the workspace, with an empty file that says which it is."""
    ssh(f'cmd /c "if not exist {THERE}\\ws\\.git mkdir {THERE}\\ws\\.git"')
    if ssh(f'cmd /c "if exist {THERE}\\blood\\{BLOOD} (exit 0) else (exit 3)"') != 3:
        return
    if ssh(f'cmd /c "(if exist {THERE}\\blood rmdir /s /q {THERE}\\blood) & "%LOCALAPPDATA%\\Programs\\Blood\\bin\\blood.exe" --version 2>nul | findstr /c:"blood {BLOOD} " >nul"') == 0:
        return
    name = f"blood-{BLOOD}-windows-x86_64.zip"
    send(brought(name, f"https://github.com/anomalyco/blood/releases/download/v{BLOOD}/{name}", BLOOD_DIGEST))
    if ssh(f'cmd /c "cd /d {THERE} && (if exist blood rmdir /s /q blood) & mkdir blood && tar -xf {name} -C blood && del {name} && type nul > blood\\{BLOOD}"'):
        fail("Blood could not be unpacked there")


def send_all():
    """The scripts, and the copy of the workspace. What Blood has built there stays."""
    toolchain()
    send(*(os.path.join(ROOT, "scripts", "windows", n) for n in ("env.cmd", "exports.ps1", "show.ps1", "hands.ps1", "test.cmd")), web_pages())
    # MSYS2 calls the drive D /d.
    to = "/" + THERE[0].lower() + THERE[2:].replace("\\", "/") + "/ws/"
    # Now and then rsync there finds the pipe of ssh full and gives up. It goes on where it was.
    for _ in range(20):
        if not subprocess.run(["rsync", "-rtz", "--delete", "--exclude=/.blood", "--exclude=/.git", "--exclude=/out", "--rsync-path=C:/msys64/usr/bin/rsync", "-e", "ssh -o BatchMode=yes -o LogLevel=ERROR", COPY + "/", host() + ":" + to]).returncode:
            return
        time.sleep(1)
    fail("the workspace did not arrive")


def there(command):
    """Runs a command in the workspace there."""
    return ssh(f"{THERE}\\env.cmd cmd /c \"cd /d {THERE}\\ws && {command}\"")


def check(names):
    if not os.environ.get("WINDOWS_SSH"):
        return max(here(["blood", "check", name]) for name in names)
    send_all()
    return there(FETCH + " & ".join(f"(blood check {name} || set BAD=1)" for name in names) + " & if defined BAD exit 1")


# A program may need packages from elsewhere.
FETCH = "(if exist package.lock blood pkg fetch) & "


# WinUI needs a screen, which nobody has over SSH. It can also run only once in a process: each of its tests has a tag, and a process.
ON_SCREEN = {"winui", "ui_winui", "clipboard_win", "file_panel_win", "notices_toast", "outward_win", "playing_smtc", "emblem_win", "device_win", "identity_win", "location_win", "permissions_win", "sounds_win", "spoken_win", "pads_win", "around_win"}
# Only these tags, for whoever works on one of them.
ONLY = set(os.environ.get("WINDOWS_TAGS", "").split())
# With WINDOWS_RELEASE=1 programs are built as users get them, to see how fast they are.
RELEASE = "--release " if os.environ.get("WINDOWS_RELEASE") == "1" else ""


def test(package, only=()):
    titles = titles_of(package)
    if only and not chosen(titles, only):
        return 0
    words = "".join(f' -k "{t}"' for t in only)
    if package not in ON_SCREEN:
        return there(FETCH + "blood test " + member(package) + words)
    tags = [t for t in tags_of(package) if (not ONLY or t in ONLY) and (not only or chosen([x for x in titles if x[0] == t], only))]
    # Those without a tag need no screen, and are over in a moment.
    none = ONLY and "plain" not in ONLY or not has_plain(package) or only and not chosen([x for x in titles if not x[0]], only)
    plain = 0 if none else there(FETCH + f"blood test {member(package)}{words} " + " ".join("--skip-tag " + t for t in tags_of(package)))
    return max([plain] + [ssh(f"powershell -NoProfile -ExecutionPolicy Bypass -File {THERE}\\show.ps1 {THERE}\\test.cmd none 600 {member(package)},{t}") for t in tags])


def tags_of(package):
    folder = folder_of(package)
    return list(dict.fromkeys(t for n in sorted(os.listdir(folder)) if n.endswith("_tests.blood") for t in re.findall(r'^@tag\("(\w+)"\)$', open(os.path.join(folder, n)).read(), re.M)))


def titles_of(package):
    """The tag and the name of each test, and no tag where there is none."""
    folder = folder_of(package)
    return [found for n in sorted(os.listdir(folder)) if n.endswith(".blood") for found in re.findall(r'^(?:@tag\("(\w+)"\)\n)?test "(.*)" \{', open(os.path.join(folder, n)).read(), re.M)]


def chosen(titles, only):
    return [name for _, name in titles if any(t in name for t in only)]


def has_plain(package):
    folder = folder_of(package)
    text = "\n".join(open(os.path.join(folder, n)).read() for n in os.listdir(folder) if n.endswith(".blood"))
    return len(re.findall(r'^test "', text, re.M)) > len(re.findall(r"^@tag\(", text, re.M))


def tests(names=(), only=()):
    if wrong := [n for n in names if n not in packages()]:
        fail("no package for Windows is called " + " ".join(wrong))
    if any(set(t) & set('"%^&|<>') for t in only):
        fail("-k does not take these signs there: \" % ^ & | < >")
    if only and not any(chosen(titles_of(p), only) for p in packages(names)):
        fail("no test has this in its name: " + ", ".join(only))
    if missing := ONLY - {"plain"} - {t for p in packages(names) if p in ON_SCREEN for t in tags_of(p)}:
        fail("no test is tagged " + " ".join(sorted(missing)))
    failed = [p for p in packages(names) if has_tests(p) and test(p, only)]
    if failed:
        print("failed:", *failed)
    return 1 if failed else 0


def built(folder):
    """Checks and builds the program in a folder over there. Its name, or none if that failed."""
    name = places.name_of(folder)
    sync(folder)
    if check(["programs/" + name]):
        return None
    send_all()
    if there(f"(if not exist out mkdir out) & copy /y ..\\{os.path.basename(web_pages())} out >nul & {FETCH}blood build {name}.main {RELEASE}-o out/{name}.exe"):
        return None
    return name


def act(folder, pictures, what):
    """What hands.ps1 does in the windows of a program, for each line of a file."""
    if not (name := built(folder)):
        return 1
    shots, worst = THERE + "\\ws\\out\\shots", 0
    ssh(f"cmd /c \"(if exist {shots} rmdir /s /q {shots}) & mkdir {shots}\"")
    for line in open(what):
        if not line.strip() or line.startswith("#"):
            continue
        words, steps = (part.strip() for part in line.split("|", 1))
        print(f"== {words}", flush=True)
        path = os.path.join(WORK, "steps.txt")
        with open(path, "w") as f:
            f.write("\n".join(s.strip() for s in steps.split(";")) + "\n")
        send(path)
        worst = max(worst, ssh(f"powershell -NoProfile -ExecutionPolicy Bypass -File {THERE}\\show.ps1 {THERE}\\ws\\out\\{name}.exe {shots} 2 -Words \"{words}\" -Steps {THERE}\\steps.txt"))
    os.makedirs(pictures, exist_ok=True)
    fetch_back("ws/out/shots/*", pictures)
    return worst


def run(folder, picture=None, *words):
    """With words, one after the other: each is what the program is told once, and the pictures are called after them."""
    if not (name := built(folder)):
        return 1
    out = THERE + "\\ws\\out\\" + name
    shot = out + ".png" if picture else "none"
    worst = 0
    for word in words or [""]:
        if word:
            print(f"== {word}", flush=True)
        code = ssh(f"powershell -NoProfile -ExecutionPolicy Bypass -File {THERE}\\show.ps1 {out}.exe {shot} 3" + (f' -Words "{word}"' if word else ""))
        worst = max(worst, code)
        if picture and code == 0:
            to = os.path.join(picture, word.replace(" ", "-") + ".png") if word else picture
            os.makedirs(os.path.dirname(os.path.abspath(to)), exist_ok=True)
            fetch_back(f"ws/out/{name}.png", to)
    return worst


def fetch_back(name, to):
    subprocess.run(["scp", "-q", "-r", "-o", "BatchMode=yes", host() + ":" + THERE.replace("\\", "/") + "/" + name, to], check=True)


def verx_there():
    """verx for Windows: the program that VERX_WINDOWS names, or that of the newest release of verx-toolchain."""
    if os.environ.get("VERX_WINDOWS"):
        return os.environ["VERX_WINDOWS"]
    to = os.path.join(WORK, "verx")
    shutil.rmtree(to, ignore_errors=True)
    os.makedirs(to)
    subprocess.run(["gh", "release", "download", "--repo", "opraying/verx-toolchain", "--pattern", "verx-windows-x64.tar.gz", "--dir", to], check=True)
    subprocess.run(["tar", "-xzf", os.path.join(to, "verx-windows-x64.tar.gz"), "-C", to, "verx.exe"], check=True)
    return os.path.join(to, "verx.exe")


def updates():
    """verx over there makes the versions of e2e/updates, and scripts/windows/updates.ps1 has the app go through them."""
    trial, verx = "e2e/updates", verx_there()
    sync(more=[trial + "/app", trial + "/cmd/windows"])
    # verx looks whether all that verx.jsonc names is there, and packs only what it is asked for.
    os.makedirs(os.path.join(COPY, trial, "cmd", "macos"), exist_ok=True)
    for name in ("verx.jsonc", "updates.keys", "cmd/macos/package.blood"):
        shutil.copy(os.path.join(ROOT, trial, name), os.path.join(COPY, trial, name))
    send_all()
    send(os.path.join(ROOT, "scripts", "windows", "updates.ps1"), verx)
    return there(FETCH + f"powershell -NoProfile -ExecutionPolicy Bypass -File {THERE}\\updates.ps1")


# Libraries that stand for many others, and need a newer Windows or another kind of program.
UMBRELLAS = re.compile(r"^(onecore|windowsapp|windowscore|mincore|gdi32full|user32p|kernelbase|ntstc|wdmsec|.*_downlevel|.*_apiset)")
USUAL = ["kernel32", "user32", "gdi32", "advapi32", "ole32", "oleaut32", "shell32", "shlwapi", "shcore", "comctl32", "synchronization", "version", "powrprof", "psapi", "dbghelp", "userenv"]


# Libraries that Microsoft has for one processor only. A package that asks for one cannot be linked for the other, so what is in them stays out.
NOT_ON_ARM = ("d3dcsx", "infocardapi")


def libraries():
    """Where the metadata names a library that programs cannot be linked with, the one that has the symbol, or none."""
    sync()
    send_all()
    if ssh(f"{THERE}\\env.cmd powershell -NoProfile -ExecutionPolicy Bypass -File {THERE}\\exports.ps1"):
        fail("the libraries could not be read")
    fetch_back("exports.txt", os.path.join(WORK, "exports.txt"))
    have, now = {}, None
    for line in open(os.path.join(WORK, "exports.txt")):
        line = line.strip()
        if line.startswith("lib "):
            now = have.setdefault(line[4:], set())
        else:
            now.add(line)
    asked = [line.rstrip("\n").split("\t") for line in open(os.path.join(WORK, "asked.tsv"))]
    order = [n for n in USUAL if n in have] + sorted(n for n in have if n not in USUAL and not UMBRELLAS.match(n))
    out = []
    for symbol, library in sorted(set(map(tuple, asked))):
        if library in NOT_ON_ARM:
            out.append(symbol + "\t")
        elif symbol not in have.get(library, ()):
            out.append(symbol + "\t" + next((n for n in order if symbol in have[n]), ""))
    with open(os.path.join(ROOT, "gen", "windows", "libraries.tsv"), "w") as f:
        f.write("# Symbols that are not in the library the metadata names: the one that has them, or none at all.\n# Written by scripts/windows.py libraries.\n")
        f.write("\n".join(out) + "\n")
    print(f"{len(asked)} symbols, {len(out)} elsewhere, {sum(1 for o in out if o.endswith(chr(9)))} nowhere")


SIZES = {"u8": 1, "i8": 1, "u16": 2, "i16": 2, "u32": 4, "i32": 4, "f32": 4, "u64": 8, "i64": 8, "f64": 8}


def structs():
    """By package and name: what C calls it, whether it is a union, and the fields with their names in C."""
    out = {"win32.Guid": ("GUID", False, [("Data1", "u32"), ("Data2", "u16"), ("Data3", "u16"), ("Data4", "[u8; 8]")]), "win32.Ref": ("void*", False, [("", "u64")])}
    for package in sorted(os.listdir(BINDINGS)):
        folder = os.path.join(BINDINGS, package, "sdk")
        if not os.path.isdir(folder):
            continue
        for name in sorted(os.listdir(folder)):
            if not name.endswith("structs.blood"):
                continue
            text = open(os.path.join(folder, name)).read()
            for c, label, base in re.findall(r"^/// `(\w+)`.*\n(?:///.*\n)*@derive.*\n@repr\(transparent\)\npub struct (\w+) \{ pub raw: (\w+) \}", text, re.M):
                out[f"{package}.{label}"] = (c, False, [("", base)])
            for c, kind, label, body in re.findall(r"^/// `([\w/]+)`[^\n]*\n(?:///[^\n]*\n)*@derive[^\n]*\n@repr\((C|C, union)\)\npub struct (\w+) \{\n(.*?)^\}", text, re.M | re.S):
                fields, said = [], ""
                for line in body.splitlines():
                    if m := re.match(r"    /// `(\w+)`$", line):
                        said = m[1]
                    elif m := re.match(r"    pub (\w+): (.+),$", line):
                        fields.append((said or m[1], m[2]))
                        said = ""
                out[f"{package}.{label}"] = (c, kind != "C", fields)
    return out


def layout(ty, package, known):
    """Size, alignment and offsets as Blood has them."""
    if ty in SIZES:
        return SIZES[ty], SIZES[ty], []
    if ty.startswith("["):
        of, count = ty[1:-1].rsplit("; ", 1)
        size, align, _ = layout(of, package, known)
        return size * int(count), align, []
    name = ty if "." in ty else package + "." + ty
    _, is_union, fields = known[name]
    at, most, offsets = 0, 1, []
    for _, of in fields:
        size, align, _ = layout(of, name.split(".")[0], known)
        most = max(most, align)
        if is_union:
            offsets.append(0)
            at = max(at, size)
        else:
            at = (at + align - 1) // align * align
            offsets.append(at)
            at += size
    return (at + most - 1) // most * most, most, offsets


def layout_check():
    """Compares the structs with the headers of the SDK, on the other machine."""
    known = structs()
    out = [open(os.path.join(ROOT, "scripts", "windows", "headers.h")).read(), "#define SIZE(t, n) static_assert(sizeof(t) == n, \"size of \" #t);", "#define AT(t, f, n) static_assert(offsetof(t, f) == n, \"place of \" #t \".\" #f);"]
    count = 0
    for name, (c, _, fields) in sorted(known.items()):
        if "/" in c or c == "void*":
            continue
        size, _, offsets = layout(name, "", known)
        out.append(f"SIZE({c}, {size})")
        count += 1
        out += [f"AT({c}, {f}, {at})" for (f, _), at in zip(fields, offsets) if f and not re.match(r"Anonymous\d*$|_bitfield", f)]
    path = os.path.join(WORK, "layout.cpp")
    with open(path, "w") as f:
        f.write("\n".join(out) + "\n")
    send(path)
    r = subprocess.run(["ssh", "-o", "BatchMode=yes", "-o", "LogLevel=ERROR", host(), f"{THERE}\\env.cmd clang --target=x86_64-pc-windows-msvc -std=c++20 -fms-compatibility -fsyntax-only -w -ferror-limit=0 -fno-caret-diagnostics {THERE}\\layout.cpp 2>&1"], capture_output=True)
    text = r.stdout.decode("utf-8", "replace").replace("\r", "")
    with open(os.path.join(WORK, "layout.log"), "w") as f:
        f.write(text)
    wrong = re.findall(r"error: static assertion failed.*?: (.*)", text)
    # C has nothing where the metadata has one item, at the end of a struct with any number of them.
    open_ends = {c for c, _, fields in known.values() if fields and fields[-1][1].endswith("; 1]")}
    wrong = [w for w in wrong if not (w.startswith("size of ") and w[8:] in open_ends)]
    # The metadata has names of its own for some, and some headers want others.
    unknown = {m for m in re.findall(r"error: (?:unknown type name|use of undeclared identifier|no type named|no member named) '(\w+)'", text)}
    print(f"{count} structs, {len(unknown)} names that the headers do not have, {len(wrong)} wrong")
    for w in wrong:
        print("  " + w)
    if wrong:
        path = os.path.join(ROOT, "gen", "windows", "wrong.txt")
        names = {line.strip() for line in open(path) if not line.startswith("#")} | {re.match(r"\w+ of (\w+)", w)[1] for w in wrong}
        with open(path, "w") as f:
            f.write("# Structs that the metadata has other than the headers do. Added to by scripts/windows.py layout.\n" + "\n".join(sorted(names - {""})) + "\n")
        print("they are in gen/windows/wrong.txt now: generate again")
    if "fatal error" in text:
        fail("the headers were not found: see .scratch/windows/layout.log")
    return 1 if wrong else 0


def main():
    what, rest = (sys.argv[1] if len(sys.argv) > 1 else ""), sys.argv[2:]
    if what == "metadata":
        metadata()
        runtime_metadata()
    elif what == "check":
        folders = [r for r in rest if "/" in r] if rest else entries()
        sync(*folders)
        return check(([member(p) for p in packages([r for r in rest if "/" not in r])] if not rest or len(folders) < len(rest) else []) + ["programs/" + places.name_of(f) for f in folders])
    elif what == "test":
        names, only = [], []
        while rest:
            word = rest.pop(0)
            if word == "-k" and rest:
                only.append(rest.pop(0))
            elif word.startswith("-"):
                fail(f"test does not know {word}")
            else:
                names.append(word)
        sync()
        send_all()
        return tests(names, only)
    elif what == "layout":
        return layout_check()
    elif what == "verify":
        sync(*entries())
        if check([member(p) for p in packages()] + ["programs/" + places.name_of(f) for f in entries()]):
            return 1
        send_all()
        return layout_check() or tests()
    elif what == "run" and rest:
        return run(*rest)
    elif what == "act" and len(rest) == 3:
        return act(*rest)
    elif what == "updates":
        return updates()
    elif what == "libraries":
        libraries()
    elif what == "sh" and rest:
        return there(" ".join(rest))
    else:
        print(__doc__, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    # What is over there is one folder for each checkout: whoever comes second waits.
    os.makedirs(WORK, exist_ok=True)
    with open(os.path.join(WORK, "busy"), "w") as busy:
        if sys.argv[1:2] != ["metadata"]:
            try:
                fcntl.flock(busy, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                print("windows.py: waits for another run in this checkout", flush=True)
                fcntl.flock(busy, fcntl.LOCK_EX)
        sys.exit(main())