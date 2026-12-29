#!/usr/bin/env python3
"""Runs the Linux bindings where GTK is, with a screen of their own.

    scripts/linux.py gir DIR           copy the introspection files from there
    scripts/linux.py check [package…]  blood check
    scripts/linux.py test [package…]   blood test
    scripts/linux.py verify            both for all of them, and the structs and symbols against the real libraries
    scripts/linux.py run DIR [arg…]    builds the program in DIR, as probes/linux/gtk_demo, and runs it; what it writes to out/ is in
                                       .scratch/linux/out
    scripts/linux.py sh COMMAND        anything else, where the workspace is
    scripts/linux.py needed            finds out again what gen/linux/needed.txt says, with the introspection files in .scratch/gir

Before all that:

    --on debian-12, …         test, verify and run build as always, but run what they built on that system.
    --arch x86-64 or arm64    for which machine; without it, for one like this. The other kind is emulated, and only in a container.

With either, the tests become a program, for `blood test` runs them where Blood is.

On Linux it needs Ubuntu 24.04 with what scripts/linux/Dockerfile installs, and for --on debootstrap,
debian-archive-keyring and bubblewrap: the other system is then a folder in ~/.cache/blood-on, made once. From a Mac, the Linux of the machine with Windows does all this:

    scripts/there.py linux scripts/linux.py verify
    scripts/there.py linux --get .scratch/linux/out scripts/linux.py run probes/linux/gtk_demo out/demo.png

Without that machine a Mac runs it in a container, which it builds the first time.

The workspace is a copy with only the Linux packages, in ~/.cache/blood-linux, or in .scratch/linux on a Mac: Blood keeps what it
has built beside a workspace, and what it builds for one system is of no use to another.
"""
import os
import platform
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import time

from test_program import as_functions

import places

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# As uname calls them, and Docker.
ARCHES = {"arm64": "arm64", "x86-64": "amd64"}
OWN = "arm64" if platform.machine() in ("arm64", "aarch64") else "x86-64"
ARCH = OWN
IMAGE = "blood-linux"
#: Here and not in a container.
NATIVE = sys.platform == "linux"
#: A disk of Windows is slow from Linux, so there it is in the home, one for each checkout.
COPY = os.path.expanduser("~/.cache/blood-linux/" + os.path.basename(ROOT)) if NATIVE else os.path.join(ROOT, ".scratch", "linux")
PACKAGES = os.path.join(ROOT, "bindings", "linux")
# Systems to run programs on, besides the one they are built on: the oldest that the bindings are for, and a newer one.
SYSTEMS = {"debian-12": "debian:12", "debian-13": "debian:13"}
#: The same for debootstrap.
SUITES = {"debian-12": "bookworm", "debian-13": "trixie"}
ON = None


def docker(*args, **more):
    return subprocess.run(["docker", *args], **more)


def image():
    docker("build", "--platform", "linux/" + ARCHES[ARCH], "-t", IMAGE, os.path.join(ROOT, "scripts", "linux"), check=True)


def have_image():
    if NATIVE:
        return
    if docker("image", "inspect", IMAGE, capture_output=True).returncode != 0:
        image()


def other_system():
    """The folder with the system that programs are to run on: what Dockerfile.run says, without a container."""
    folder = os.path.expanduser("~/.cache/blood-on/" + ON)
    said = open(os.path.join(ROOT, "scripts", "linux", "Dockerfile.run")).read()
    made_of = folder + ".Dockerfile"
    if os.path.exists(folder) and os.path.exists(made_of) and open(made_of).read() == said:
        return folder
    wanted = re.search(r"--no-install-recommends ([^&]*)&&", said)[1].replace("\\\n", " ").split()
    # Only what is complete gets the name.
    half = folder + ".half"
    shutil.rmtree(half, ignore_errors=True)
    os.makedirs(half)
    subprocess.run(["debootstrap", "--force-check-gpg", "--variant=minbase", SUITES[ON], half, "http://deb.debian.org/debian"], check=True)
    command = "apt-get update && apt-get install -y --no-install-recommends %s && apt-get clean" % " ".join(wanted)
    subprocess.run([*within(half), "env", "DEBIAN_FRONTEND=noninteractive", "sh", "-c", command], check=True)
    shutil.rmtree(folder, ignore_errors=True)
    os.rename(half, folder)
    with open(made_of, "w") as f:
        f.write(said)
    return folder


def within(folder):
    """Runs what follows as if this folder was all there is, besides the workspace."""
    for name in ("work", "root"):
        os.makedirs(os.path.join(folder, name), exist_ok=True)
    return [
        "bwrap", "--bind", folder, "/", "--bind", COPY, "/work", "--ro-bind", "/etc/resolv.conf", "/etc/resolv.conf", "--proc", "/proc", "--dev", "/dev",
        "--perms", "1777", "--tmpfs", "/tmp", "--unshare-pid", "--die-with-parent", "--clearenv", "--setenv", "HOME", "/root",
        "--setenv", "PATH", "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "--chdir", "/work",
    ]


def where():
    """The image that programs run in, or the folder with that system."""
    if not ON:
        have_image()
        return IMAGE
    if NATIVE:
        return other_system()
    name = "blood-on-" + ON + ("" if ARCH == OWN else "-" + ARCH)
    if docker("image", "inspect", name, capture_output=True).returncode != 0:
        folder = os.path.join(ROOT, "scripts", "linux")
        docker("build", "--platform", "linux/" + ARCHES[ARCH], "--build-arg", "SYSTEM=" + SYSTEMS[ON], "-t", name, "-f", os.path.join(folder, "Dockerfile.run"), folder, check=True)
    return name


def sync(programs=False):
    """Brings the copy up to date, and clears away programs of before unless they are wanted."""
    if not programs:
        shutil.rmtree(os.path.join(COPY, "programs"), ignore_errors=True)
    os.makedirs(os.path.join(COPY, "bindings"), exist_ok=True)
    shutil.rmtree(os.path.join(COPY, "std"), ignore_errors=True)
    # Only what differs is written, so that Blood does not check everything again.
    subprocess.run(["rsync", "-a", "--checksum", "--delete", PACKAGES + "/", os.path.join(COPY, "bindings/linux") + "/"], check=True)
    path = os.path.join(COPY, "workspace.blood")
    text = 'Workspace { members: ["bindings/linux/*", "programs/*"], %s }\n' % re.search(r'toolchain: "[^"]*"', open(os.path.join(ROOT, "workspace.blood")).read())[0]
    os.makedirs(os.path.join(COPY, "programs"), exist_ok=True)
    if not os.path.exists(path) or open(path).read() != text:
        with open(path, "w") as f:
            f.write(text)


def build(entry, out):
    """The command that builds a program. Blood is one for this machine also in the image for the other, see the Dockerfile."""
    command = "blood build %s -o out/%s" % (entry, out)
    if ARCH != OWN:
        own = {"arm64": "aarch64", "x86-64": "x86_64"}[OWN]
        command = "BLOOD_LIBLLVM=/usr/lib/%s-linux-gnu/libLLVM.so.20.1 %s --target %s" % (own, command, {"arm64": "linux-arm64", "x86-64": "linux-x64"}[ARCH])
    return "mkdir -p out && " + command


def program(folder):
    """The command that builds a program from elsewhere, and its name."""
    name = places.name_of(folder)
    shutil.rmtree(os.path.join(COPY, "programs"), ignore_errors=True)
    shutil.copytree(folder, os.path.join(COPY, "programs", name))
    return "blood check programs/%s && %s" % (name, build(name + ".main", name)), name


def start(name, command, **more):
    """Runs a command in the workspace, on a screen and a bus of its own, where `where` says."""
    said = {"BLOOD_CALLS": "off", "GSK_RENDERER": "cairo", "GTK_A11Y": "test"}
    if NATIVE and name != IMAGE:
        # No sandbox within a sandbox.
        said["WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS"] = "1"
    words = ["xvfb-run", "-a", "dbus-run-session", "--", "sh", "-c", command]
    if not NATIVE:
        env = [w for k, v in said.items() for w in ("-e", k + "=" + v)]
        return docker("run", "--rm", "--init", "--platform", "linux/" + ARCHES[ARCH], "-v", COPY + ":/work", "-w", "/work", *env, name, *words, **more)
    if name != IMAGE:
        return subprocess.run([*within(name), *[w for k, v in said.items() for w in ("--setenv", k, v)], *words], **more)
    # A desktop that is there already is not to be used. GTK looks for one in the runtime folder too.
    env = {k: v for k, v in os.environ.items() if k not in ("DISPLAY", "WAYLAND_DISPLAY", "BLOOD_DB")}
    with tempfile.TemporaryDirectory(prefix="linux-") as run:
        return subprocess.run(words, cwd=COPY, env={**env, **said, "XDG_RUNTIME_DIR": run}, **more)


def inside_as_is(command):
    return start(IMAGE, command).returncode


def inside(command, programs=False):
    """Where Blood is, with the packages as they are now."""
    have_image()
    sync(programs)
    return inside_as_is(command)


PROGRAM = """Package {
    name: "NAME"
    version: "0.1.0"
    entry: "NAME.main"
    deps: [
DEPS    ]
    ffi: Ffi { symbols: [] }
}
"""
FAILS = {"glib": "glib.GError, glib.TooOld, std.Malformed", "": "glib.GError, glib.TooOld, gobject.SubclassError, std.Malformed"}


def test_program(package):
    """Makes the package's tests into functions, and a program that runs the one whose number it is given. Their names, by
    number. The program is a package of its own: from within one Blood 0.0.19 does not take that all of it is provided."""
    folder = os.path.join(COPY, "bindings", "linux", package)
    names, arms = [], []

    def head(name, body):
        # What the test provides is for the program to provide: a function only says that it needs it.
        provided = re.match(r"\n    provide \{ ([^}]*) \} \{", body)[1]
        names.append(name)
        theirs = ", ".join("%s.%s" % (package, p) for p in provided.split(", "))
        arms.append("        %d => provide { %s } { try { %s.run_%d()?; 0 } catch { _ => 1 } }\n" % (len(names), theirs, package, len(names)))
        return "pub fn run_%d() needs { %s } fails { %s } {" % (len(names), provided, FAILS.get(package, FAILS[""]))

    for file in sorted(f for f in os.listdir(folder) if f.endswith("_tests.blood")):
        path = os.path.join(folder, file)
        code = as_functions(open(path).read(), "glib.Runtime.held", head)
        os.remove(path)
        code = re.sub(r"(?m)^(pub fn run_\d+\(.*\n)    provide \{ [^}]* \} \{", r"\1    if true {", code)
        with open(path.replace("_tests.blood", "_runs.blood"), "w") as f:
            f.write(re.sub(r"(?m)^extern service", "pub extern service", code))
    path = os.path.join(folder, "package.blood")
    code = open(path).read()
    code = re.sub(r", exclude: \[[^\]]*\]", "", re.sub(r'        Batch \{ name: "tests".*\n', "", code)).replace("    ]\n    test_deps: [\n", "")
    with open(path, "w") as f:
        f.write(code)
    program = "tests_" + package
    folder = os.path.join(COPY, "programs", program)
    shutil.rmtree(os.path.dirname(folder), ignore_errors=True)
    os.makedirs(folder)
    with open(os.path.join(folder, "package.blood"), "w") as f:
        f.write(PROGRAM.replace("NAME", program).replace("DEPS", "".join('        Dep { name: "%s", allow_ffi: true }\n' % p for p in packages([]))))
    with open(os.path.join(folder, "main.blood"), "w") as f:
        f.write("namespace %s\n\npub fn main() -> u8 needs { std.sys.Host } {\n    match std.num.parse_u64(std.os.args()[0]) ?? 0 {\n%s        _ => 2\n    }\n}\n" % (program, "".join(arms)))
    return names


def hold():
    """Gives the copy what the tests report to."""
    folder = os.path.join(COPY, "bindings", "linux", "glib")
    for file, old, new in (
        ("object.blood", "pub extern service Runtime {\n", 'pub extern service Runtime {\n    fn held(line: u64, ok: bool) = "blood_glib_test_held"\n'),
        ("package.blood", "        symbols: [\n", '        symbols: [\n            "blood_glib_test_held"\n'),
        ("runtime.c", "", '#include <stdbool.h>\nextern int printf(const char *, ...);\nvoid blood_glib_test_held(uint64_t line, bool ok) { if (!ok) printf("the assert in line %d does not hold\\n", (int)line); }\n'),
    ):
        path = os.path.join(folder, file)
        text = open(path).read()
        with open(path, "w") as f:
            f.write(text.replace(old, new, 1) if old else text + new)


def test_elsewhere(names):
    """The tests of each package as a program, built here and run there."""
    have_image()
    clean = True
    for package in [p for p in packages(names) if has_tests(p)]:
        sync()
        hold()
        tests = test_program(package)
        # Blood refuses to read what was written this very moment, and a folder shared with a container is late now and then.
        for _ in range(5):
            time.sleep(2)
            built = start(IMAGE, build("tests_%s.main" % package, "tests_" + package), capture_output=True, text=True, errors="replace")
            if "changed while it was read" not in built.stdout + built.stderr:
                break
        if built.returncode:
            print(built.stdout + built.stderr)
            return 1
        passed = 0
        for i, name in enumerate(tests, 1):
            said = start(where(), "timeout 300 out/tests_%s %d" % (package, i), capture_output=True, text=True, errors="replace")
            if said.returncode or "does not hold" in said.stdout:
                print('  "%s": exit %d\n%s%s' % (name, said.returncode, said.stdout[-1500:], said.stderr[-1500:]))
            else:
                passed += 1
        print("%s on %s, %s: %d of %d pass" % (package, ON or "ubuntu-24.04", ARCH, passed, len(tests)), flush=True)
        clean = clean and passed == len(tests)
    return 0 if clean else 1


def packages(names):
    return names or sorted(d for d in os.listdir(PACKAGES) if os.path.exists(os.path.join(PACKAGES, d, "package.blood")))


def has_tests(name):
    return any(f.endswith("_tests.blood") for f in os.listdir(os.path.join(PACKAGES, name)))


SIZES = {"u8": 1, "i8": 1, "u16": 2, "i16": 2, "u32": 4, "i32": 4, "f32": 4, "u64": 8, "i64": 8, "f64": 8, "simd<f32, 4>": 16}


def structs():
    """The structs that go by value: their name in C, and their fields."""
    out = {}
    for package in packages([]):
        folder = os.path.join(PACKAGES, package, "sdk")
        for name in sorted(os.listdir(folder)):
            text = open(os.path.join(folder, name)).read()
            head = re.match(r"/// The struct `(\w+)`", text)
            body = re.search(r"@repr\(C\)\npub struct (\w+) \{\n(.*?)\n\}", text, re.S)
            if head and body:
                fields = re.findall(r"^    (pub|priv) (\w+): (.+),$", body[2], re.M)
                out[package + "." + body[1]] = (head[1], package, fields)
    return out


def layout(ty, package, all_structs):
    """Size and alignment as C has them."""
    if ty in SIZES:
        return SIZES[ty], SIZES[ty]
    if ty.startswith("["):
        of, count = ty[1:-1].rsplit("; ", 1)
        size, align = layout(of, package, all_structs)
        return size * int(count), align
    name = ty if "." in ty else package + "." + ty
    _, owner, fields = all_structs[name]
    return whole(fields, owner, all_structs)[:2]


def whole(fields, package, all_structs):
    at, most, offsets = 0, 1, []
    for _, name, ty in fields:
        size, align = layout(ty, package, all_structs)
        at = (at + align - 1) // align * align
        offsets.append((name, at))
        at, most = at + size, max(most, align)
    return (at + most - 1) // most * most, most, offsets


def places(oldest=False):
    """Where the functions of classes and interfaces are, by the generated files, and what our own C counts on. For the
    `oldest` system only those that ask for no newer one."""
    out = set()
    for folder, _, names in os.walk(PACKAGES):
        for name in names:
            text = open(os.path.join(folder, name)).read()
            if name.endswith(".c"):
                if not (oldest and name == "needed.c"):
                    out.update(re.findall(r"^ *// ABI: offsetof\((\w+), (\w+)\) == (\d+)$", text, re.M))
            elif os.path.basename(folder) == "sdk":
                if oldest and re.search(r"\.gtype\(\) -> u64 needs \{[^}]*Gnome", text):
                    continue
                for c, field, needs, at in re.findall(r"^/// `(\w+)\.(\w+)`.*\n(?:///.*\n)*@inline\npub fn \w+\.on_\w+\([^{]*\{([^{]*)\{\s*c\.note\(\w+\.\w+\(c\.plan\(\), (\d+),", text, re.M):
                    if not (oldest and "Gnome" in needs):
                        out.add((c, field, at))
                # The end of a call that takes time goes with its beginning.
                for c, body in re.findall(r"^/// `(\w+)\.\w+`.*\n(?:///.*\n)*@inline\n(pub fn \w+\.on_(?:.*\n)*?\})", text, re.M):
                    if not (oldest and "Gnome" in body):
                        out.update((c, field, at) for at, field in re.findall(r"Answers\.finish_\w+\(c\.plan\(\), (\d+), .*\), \.AnsweredTwice, \"(\w+)\"\)", body))
    return sorted(out)


def layout_check(oldest=False):
    """A C file that only compiles if the headers agree with the generated structs and tables. An older system has to have a
    place for each function that asks for nothing newer: what is written there would lie in something else."""
    all_structs = {} if oldest else structs()
    # Some classes are only for those who write a backend, and say so.
    out = ["#define G_SETTINGS_ENABLE_BACKEND", "#define GDK_PIXBUF_ENABLE_BACKEND", "#define PANGO_ENABLE_BACKEND"]
    out += ["#include <gio/gio.h>", "#include <gio/gsettingsbackend.h>", "#include <gio/gdesktopappinfo.h>", "#include <gio/gfiledescriptorbased.h>", "#include <gdk-pixbuf/gdk-pixbuf-animation.h>", "#include <adwaita.h>", "#include <gio/gunixmounts.h>", "#include <gtk/gtkunixprint.h>", "#include <glib-unix.h>", "#include <graphene.h>", "#include <pango/pangocairo.h>", "#include <libsoup/soup.h>", "#include <jsc/jsc.h>", "#include <webkit/webkit.h>", "#include <stddef.h>"]
    for name, (c, package, fields) in sorted(all_structs.items()):
        size, align, offsets = whole(fields, package, all_structs)
        out.append('_Static_assert(sizeof(%s) == %d && _Alignof(%s) == %d, "%s");' % (c, size, c, align, name))
        for (visible, field, _), (_, at) in zip(fields, offsets):
            if visible == "pub":
                out.append('_Static_assert(offsetof(%s, %s) == %d, "%s.%s");' % (c, field.rstrip("_"), at, name, field))
    slots = places(oldest)
    for c, field, at in slots:
        out.append('_Static_assert(offsetof(%s, %s) == %s, "%s.%s");' % (c, field, at, c, field))
    with open(os.path.join(COPY, "layout.c"), "w") as f:
        f.write("\n".join(out) + "\n")
    print("%d structs, %d functions of classes" % (len(all_structs), len(slots)), flush=True)
    return "cc -fsyntax-only -w $(pkg-config --cflags libadwaita-1 gtk4-unix-print gio-unix-2.0 webkitgtk-6.0) layout.c"


def symbol_check():
    """Prints each symbol of a manifest that no library has, but for those of our own C. Those that came later than the oldest
    system are in `newer.c`, and only looked for where they should be."""
    names, libs = set(), set()
    for package in packages([]):
        text = open(os.path.join(PACKAGES, package, "package.blood")).read()
        libs.update(re.findall(r'"([^"]+)"', re.search(r"libs: \[([^\]]*)\]", text)[1]))
        names.update(s for s in re.findall(r'^            "(\w+)"$', text, re.M) if not s.startswith("blood_"))
        newer = os.path.join(PACKAGES, package, "sdk", "newer.c")
        if ON != "debian-12" and os.path.exists(newer):
            names.update(re.findall(r"^NEWER\((\w+)\)$", open(newer).read(), re.M))
    with open(os.path.join(COPY, "symbols.txt"), "w") as f:
        f.write("\n".join(sorted(names)) + "\n")
    print("%d symbols" % len(names), flush=True)
    files = " ".join("/usr/lib/*/lib%s.so.*" % l for l in sorted(libs))
    return (
        "nm -D --defined-only %s /usr/lib/*/libc.so.6 | awk 'NF == 3 { print $3 }' | sed 's/@.*//' | LC_ALL=C sort -u > have.txt; "
        "LC_ALL=C sort -u symbols.txt | LC_ALL=C comm -23 - have.txt > missing.txt; cat missing.txt; test ! -s missing.txt" % files
    )


def needed():
    """The functions of interfaces that are called without a look at whether they are there."""
    have_image()
    folder = os.path.join(COPY, "needed")
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, "needed.c"), "w") as f:
        subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "linux", "needed.py"), os.path.join(ROOT, ".scratch", "gir")], stdout=f, check=True)
    command = (
        "cd needed && cc -w needed.c -o needed $(pkg-config --cflags --libs libadwaita-1 gio-unix-2.0) && "
        'i=0; while name=$(./needed $i x); do ./needed $i >/dev/null 2>&1; [ $? = 77 ] && echo "$name"; i=$((i + 1)); done | LC_ALL=C sort > needed.txt'
    )
    if inside_as_is(command):
        return 1
    names = open(os.path.join(folder, "needed.txt")).read().split()
    # What these do by themselves asks the list that they are, and it is that which has nothing to say.
    names = [n for n in names if n.split(".")[0] not in ("GtkSectionModelInterface", "GtkSelectionModelInterface")]
    with open(os.path.join(ROOT, "gen", "linux", "needed.txt"), "w") as f:
        f.write("\n".join(names) + "\n")
    print("%d functions" % len(names))
    return 0


def choose(arch):
    """Each machine has an image and a workspace of its own, for what is built for one is of no use to the other."""
    global ARCH, IMAGE, COPY
    if NATIVE and arch != OWN:
        sys.exit("what is for another machine runs only in a container, on a Mac")
    ARCH = arch
    if arch != OWN:
        IMAGE += "-" + arch
        COPY += "-" + arch


def main():
    global ON
    args = sys.argv[1:]
    while len(args) > 1 and args[0] in ("--arch", "--on"):
        if args[1] not in (ARCHES if args[0] == "--arch" else SYSTEMS):
            sys.exit("no such machine or system: " + args[1])
        if args[0] == "--arch":
            choose(args[1])
        else:
            ON = args[1]
        args = args[2:]
    elsewhere = ON or ARCH != OWN
    what, rest = (args[0] if args else ""), args[1:]
    if what == "image" and not NATIVE:
        image()
    elif what == "gir" and len(rest) == 1:
        have_image()
        out = os.path.abspath(rest[0])
        shutil.rmtree(out, ignore_errors=True)
        os.makedirs(out)
        copy = "cp /usr/share/gir-1.0/*.gir '%s'/ && cp /usr/lib/*/gir-1.0/*.gir '%s'/ 2>/dev/null; true"
        if NATIVE:
            subprocess.run(["sh", "-c", copy % (out, out)], check=True)
        else:
            docker("run", "--rm", "-v", out + ":/out", IMAGE, "sh", "-c", copy % ("/out", "/out"), check=True)
    elif what == "check":
        return inside(" && ".join("blood check " + p for p in packages(rest)))
    elif what == "test" and elsewhere:
        return test_elsewhere(rest)
    elif what == "test":
        return inside(" && ".join("blood test " + p for p in packages(rest) if has_tests(p)) or "true")
    elif what == "verify" and elsewhere:
        have_image()
        sync()
        steps = [(layout_check(ON is not None), where()), (symbol_check(), where())]
        for command, name in steps:
            if start(name, command).returncode:
                return 1
        return test_elsewhere([])
    elif what == "verify":
        have_image()
        sync()
        steps = [layout_check(), symbol_check()] + ["blood check " + p for p in packages([])] + ["blood test " + p for p in packages([]) if has_tests(p)]
        return inside(" && ".join("{ %s; }" % s for s in steps))
    elif what == "run" and rest:
        os.makedirs(COPY, exist_ok=True)
        command, name = program(rest[0])
        code = inside(command, programs=True) or start(where(), " ".join(["out/" + name] + [shlex.quote(a) for a in rest[1:]])).returncode
        if NATIVE:
            # Where a Mac would have it.
            out = os.path.join(ROOT, ".scratch", "linux", "out")
            os.makedirs(out, exist_ok=True)
            subprocess.run(["rsync", "-r", "--exclude=/" + name, "--exclude=/tests_*", os.path.join(COPY, "out") + "/", out + "/"], check=True)
        return code
    elif what == "needed":
        return needed()
    elif what == "sh" and rest:
        return inside(" ".join(rest))
    else:
        print(__doc__, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
