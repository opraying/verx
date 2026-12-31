"""Where the packages of apps are.

    scripts/places.py check    that apps keep to what apps/README.md says, that all of them are in workspace.blood, that no library uses one of a layer above it,
                               and that no script is called like a module of Python

In apps/, e2e/ and probes/ a folder is called by what it is for, such as app or cmd/linux, so a package is found by the name it gives itself."""
import functools
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import sysconfig

#: The folders with apps, and what one may use of them. The entries in cmd/ are for one system each, and nothing uses them but by its place.
TOPS = ("apps", "e2e", "probes")
INSIDE = ("*", "*/*")
#: The folders with libraries for every system, and those whose packages each may use beside its own: docs/LAYERS.md. No package there
#: may lead to a system, not even for its tests: they have a layer that stands for it.
LAYERS = {
    "core": (),
    "graphics": ("core", "vendor"),
    "data": ("core",),
    "fx": ("core",),
    "fx_sys": ("core", "data", "fx"),
    "caps": ("core", "graphics", "data", "fx", "fx_sys"),
    "ui/engine": ("core", "graphics"),
    "ui": ("core", "graphics", "fx", "fx_sys", "ui/engine"),
    "ui/looks": ("core", "graphics", "fx", "fx_sys", "ui/engine", "ui"),
    "ui/parts": ("core", "graphics", "fx", "fx_sys", "ui/engine", "ui"),
    "ui/testing": ("core", "graphics", "fx", "fx_sys", "ui/engine", "ui"),
    "guest": ("core", "graphics", "data", "fx", "fx_sys", "caps", "ui/engine", "ui"),
    "hosts/web": ("core", "graphics", "fx", "fx_sys", "ui/engine", "ui", "guest"),
    "server": ("core", "graphics", "data", "fx", "fx_sys", "ui/engine", "ui", "guest"),
}
#: Where a package is looked for by its name, beside the folders of one system.
#: `fx` and `fx_sys` are packages themselves.
SHELVES = tuple(LAYERS) + ("vendor/bgpu", "vendor/codecs")
SYSTEMS = ("apple", "linux", "windows", "android")


def shelves_of(system):
    """The folders of one system: what shows the interface there, what else the system can do, and its bindings."""
    return (f"hosts/{system}", f"bindings/{system}")


@functools.lru_cache(None)
def on(root, shelf):
    """The packages in a folder: by name, the folder of each. A folder does not say again what the one above it says:
    guest/vm has guest_vm, and hosts/android/clipboard has clipboard_android."""
    homes = sorted(os.path.dirname(p) for inside in ("", "*") for p in glob.glob(os.path.join(glob.escape(root), shelf, inside, "package.blood")))
    return {name_of(h): os.path.relpath(h, root).replace(os.sep, "/") for h in homes}


def place(root, name, system=None):
    """Where the library of this name is, from the root: in the folders of this system, or in those for all. None if there is none."""
    return next((there[name] for shelf in (*(shelves_of(system) if system else ()), *SHELVES) for there in [on(root, shelf)] if name in there), None)


def name_of(folder):
    """The name of the package in a folder."""
    with open(os.path.join(folder, "package.blood"), encoding="utf-8") as f:
        return re.search(r'\bname: "([\w.-]+)"', re.sub(r"(?m)//.*$", "", f.read()))[1]


def libraries(root):
    """The packages in apps/, e2e/ and probes/ that others may use, by name: where each is, from the root."""
    out = {}
    for top in TOPS:
        for inside in INSIDE:
            for path in glob.glob(os.path.join(root, top, inside, "package.blood")):
                home = os.path.dirname(path)
                out.setdefault(name_of(home), os.path.relpath(home, root).replace(os.sep, "/"))
    return out


def entries(root, system):
    """The folders with programs for a system that the workspace itself does not have: "linux", "windows" or "android"."""
    found = [p for top in TOPS for p in glob.glob(os.path.join(root, top, "*", "cmd", system, "package.blood"))] + glob.glob(os.path.join(root, "probes", system, "*", "package.blood"))
    return sorted(os.path.dirname(p) for p in found)


def app(root, name):
    """The folder of an app, a test or a probe: by its place, or by its name in one of the three."""
    for at in [name] + [f"{top}/{name}" for top in TOPS]:
        if os.path.isdir(os.path.join(root, at)):
            return at
    raise SystemExit(f"there is no {name} in {', '.join(TOPS)}")


def sweep(copy, places):
    """Takes out of a copy of the workspace what an earlier program needed and this one does not."""
    for top in TOPS:
        for at, _, files in os.walk(os.path.join(copy, top), topdown=False):
            place = os.path.relpath(at, copy).replace(os.sep, "/")
            if "package.blood" in files and place not in places and not any(place.startswith(p + "/") for p in places):
                inner = [p for p in places if p.startswith(place + "/")]
                if inner:
                    os.remove(os.path.join(at, "package.blood"))
                else:
                    shutil.rmtree(at)

#: Those that break a rule of apps/README.md until what they need has moved. No new ones.
STILL = {
    ("apps/gallery/cmd/ios", "field_common"), ("apps/gallery/cmd/ios", "field_host"), ("apps/gallery/cmd/ios", "field_page"),
}


def needs_of(manifest, tests=False):
    """The packages that one needs, or those that only its tests do."""
    with open(manifest, encoding="utf-8") as f:
        said = re.sub(r"(?m)//.*$", "", f.read())
    start = re.search(r"\btest_deps: \[" if tests else r"\bdeps: \[", said)
    if not start:
        return []
    end, deep = start.end(), 1
    while deep:
        deep += {"[": 1, "]": -1}.get(said[end], 0)
        end += 1
    return re.findall(r'\bname: "([\w.]+)"', said[start.end():end])


def layers(root):
    """Libraries that use one of a layer above them, or are in none."""
    wrong, at = [], {}
    for top in ("core", "graphics", "data", "fx", "fx_sys", "caps", "ui", "guest", "server", "hosts", "vendor", "bindings"):
        for path in glob.glob(os.path.join(root, top, "**", "package.blood"), recursive=True):
            where = os.path.relpath(os.path.dirname(path), root).replace(os.sep, "/")
            if not {".verx", "node_modules"} & set(where.split("/")):
                at.setdefault(name_of(os.path.dirname(path)), []).append(where)
    of_a_system = {shelf: system for system in SYSTEMS for shelf in shelves_of(system)}

    def layer(where):
        shelf = where if where in LAYERS else where.rsplit("/", 1)[0]
        return "vendor" if where.startswith("vendor/") else shelf if shelf in LAYERS or shelf in of_a_system else None

    for name, places in sorted(at.items()):
        for where in places:
            own = layer(where)
            if own is None:
                wrong.append(f"{where} is in no layer: scripts/places.py has them")
                continue
            if own == "vendor" or own.startswith("bindings/"):
                continue
            system, manifest = of_a_system.get(own), os.path.join(root, where, "package.blood")
            # What is for one system may use what is for that system, and all but what stands on the systems.
            may = {own, "vendor", *shelves_of(system), *LAYERS} - {"ui/testing", "hosts/web", "server"} if system else {own, *LAYERS[own]}
            for need in needs_of(manifest):
                there = at.get(need, [])
                if there and not any(layer(t) in may for t in there):
                    wrong.append(f"{where} needs {need}, which is in {there[0]}: {own} may not use {layer(there[0])}")
            for need in [] if system else needs_of(manifest, tests=True):
                there = at.get(need, [])
                if there and all(layer(t) in of_a_system for t in there):
                    wrong.append(f"the tests of {where} need {need}, which is in {there[0]}: give them a layer that stands for the system")
    for top in TOPS:
        for path in glob.glob(os.path.join(root, top, "**", "package.blood"), recursive=True):
            where = os.path.relpath(os.path.dirname(path), root).replace(os.sep, "/")
            if ".verx" not in where.split("/"):
                wrong += [f"{where} needs {need}, which is only for tests: put it in test_deps" for need in needs_of(path) if any(t.startswith("ui/testing/") for t in at.get(need, []))]
    return wrong


def check(root):
    import near
    wrong, places = layers(root), libraries(root)
    known = near.packages()
    light = near.light(known)
    listed = {place for place, _ in known.values()}
    for path in sorted(p for top in TOPS for p in glob.glob(os.path.join(root, top, "**", "package.blood"), recursive=True)):
        home = os.path.dirname(path)
        at = os.path.relpath(home, root).replace(os.sep, "/")
        parts = at.split("/")
        elsewhere = "cmd" in parts and parts[-1] in ("linux", "windows", "android") or parts[0] == "probes" and parts[1] in ("linux", "windows", "android")
        if elsewhere == (at in listed):
            wrong.append(f"{at} is for a system that this workspace is not for: take it out of workspace.blood" if elsewhere else f"{at} is missing in workspace.blood")
        if parts[0] != "apps":
            continue
        with open(path, encoding="utf-8") as f:
            needs = re.findall(r'Dep \{\s*name: "([\w.]+)"', re.sub(r"(?m)//.*$", "", f.read()))
        for name in needs:
            there = places.get(name, "")
            if there and there.split("/")[:2] != parts[:2] and (at, name) not in STILL:
                wrong.append(f"{at} needs {name}, which is in {there}: what several use goes to a library, see docs/LAYERS.md")
        if len(parts) > 2 and parts[2] in ("app", "api", "server") and name_of(home) not in light:
            wrong.append(f"{at} leads to the bindings of a system, and only what is in cmd/ may")
    for home in sorted(glob.glob(os.path.join(root, "apps", "*", ""))):
        if not os.path.exists(home + "verx.jsonc"):
            wrong.append(f"{os.path.relpath(home, root)} has no verx.jsonc")
    return wrong


def scripts(root):
    """Scripts called like a module of the standard library: all that are beside them would get those instead."""
    own = {os.path.basename(p)[:-3]: os.path.relpath(p, root) for p in glob.glob(os.path.join(root, "scripts", "*.py"))}
    # Python 3.9 has no sys.stdlib_module_names.
    home = sysconfig.get_paths()["stdlib"]
    theirs = set(sys.builtin_module_names)
    for shelf in (home, os.path.join(home, "lib-dynload"), sysconfig.get_config_var("DESTSHARED") or home):
        for path in glob.glob(os.path.join(glob.escape(shelf), "*")):
            name, end = os.path.splitext(os.path.basename(path))
            if end in (".py", ".so", ".pyd") or os.path.exists(os.path.join(path, "__init__.py")):
                theirs.add(name.split(".")[0])
    return [f"{at} is called like the module {name} of Python, which other scripts would get it for: give it another name" for name, at in sorted(own.items()) if name in theirs]


def verx(root):
    """The program verx that scripts use: scripts/verx.sh says which."""
    said = subprocess.run(["sh", os.path.join(root, "scripts", "verx.sh")], capture_output=True, text=True)
    if said.returncode:
        sys.exit(said.stderr.strip())
    return said.stdout.strip()


def framework(root):
    """What framework.json tells the workspaces of others has to be what is here."""
    with open(os.path.join(root, "framework.json")) as f:
        said = json.load(f)
    with open(os.path.join(root, "workspace.blood")) as f:
        text = f.read()
    wrong = []
    if f'toolchain: "{said["blood"]}"' not in text:
        wrong.append(f'framework.json says Blood {said["blood"]}, and workspace.blood another')
    # What is only for those who work here.
    ours = ("apps/", "e2e/", "probes/", "gen/", "vendor/pixelmatch", "vendor/picture_diff")
    here = [m for m in re.findall(r'"([^"]+)"', re.sub(r"//.*", "", re.search(r"(?s)members: \[(.*?)\]", text)[1])) if not m.startswith(ours)]
    wrong += [f"framework.json does not name {m}, which is in workspace.blood" for m in here if m not in said["members"]]
    wrong += [f"framework.json names {m}, which is not in workspace.blood" for m in said["members"] if m not in here]
    with open(os.path.join(root, "gen", "apple", "frameworks.tsv")) as f:
        bound = [r[0] for r in (line.strip().split("\t") for line in f) if len(r) == 2 and "ios" in r[1].split(",")]
    return wrong + [f"framework.json lacks {n} in ios_frameworks" for n in bound if n not in said["ios_frameworks"]]


if __name__ == "__main__":
    if sys.argv[1:] != ["check"]:
        sys.exit(__doc__.strip())
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    said = check(root) + framework(root) + scripts(root)
    print("\n".join(said) or "places: all of them are where they belong")
    sys.exit(1 if said else 0)
