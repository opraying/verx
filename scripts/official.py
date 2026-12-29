"""What comes with Blood, for a workspace that has only some of our packages: its `package.lock` and its `grants`."""
import glob
import os
import re

WORKSPACE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FETCHED = os.path.expanduser("~/.cache/blood/v1/pkgs")


def read(path):
    with open(path) as f:
        return f.read()


def asked_directly(homes):
    return [name for home in homes for name in re.findall(r'Dep \{ name: "([\w.]+)", source: \.Blood', read(os.path.join(home, "package.blood")))]


def asked_by(homes):
    """What the packages in these folders ask of Blood, and what that asks for in turn, by name with its part of our lock."""
    ours = {m[1]: m[0] for m in re.finditer(r'(?s)    LockedDep \{\n      name: "([\w.]+)"\n.*?\n    \}\n', read(os.path.join(WORKSPACE, "package.lock")))}
    todo = asked_directly(homes)
    direct, found = set(todo), {}
    while todo:
        name = todo.pop()
        if name in found or name not in ours:
            continue
        # Blood writes by which name it was found only for what the workspace itself asks for.
        found[name] = ours[name] if name in direct else re.sub(r"\n      ref: .*", "", ours[name])
        package = os.path.join(FETCHED, re.search(r'hash: "blake3:(\w+)"', ours[name])[1], "package.blood")
        if not os.path.exists(package):
            raise SystemExit("Blood's `%s` is not here yet: run `blood pkg fetch`" % name)
        # Not what only its tests ask for.
        deps = re.search(r"(?s)^    deps: \[(.*?)\]\n", read(package), re.M)
        todo += re.findall(r'name: "([\w.]+)"', deps[1]) if deps else []
    return {name: found[name] for name in ours if name in found}


def write_lock(folder, homes):
    """The lock of the workspace in `folder`, written only if it is another; none if nothing comes from Blood. Whether there is one."""
    path, found = os.path.join(folder, "package.lock"), asked_by(homes)
    if not found:
        if os.path.exists(path):
            os.remove(path)
        return False
    text = "Lock {\n  deps: [\n" + "".join(found.values()) + "  ]\n}\n"
    if not os.path.exists(path) or read(path) != text:
        with open(path, "w") as f:
            f.write(text)
    return True


def grants(homes):
    """What stands after the members in `workspace.blood`: what these packages let the packages of Blood do."""
    found = asked_by(homes)
    kept = [m[0] for m in re.finditer(r'Grant \{ via: \["([\w.]+)".*? \}(?=\n)', read(os.path.join(WORKSPACE, "workspace.blood"))) if m[1] in found]
    # In our workspace others ask for `schedule` themselves, with the clock, so nothing is granted there.
    if "http" in found and "schedule" not in asked_directly(homes):
        kept.append('Grant { via: ["http", "schedule"], caps: [.Clock] }')
    # And `vendor/auth` asks for `tls`.
    if "http" in found and "tls" not in asked_directly(homes):
        kept.append('Grant { via: ["http", "tls"], caps: [.Fs] }')
    return ", grants: [%s]" % ", ".join(kept) if kept else ""
