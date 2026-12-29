#!/usr/bin/env python3
"""The libraries of AndroidX and Google that there are bindings for.

    scripts/android_libraries.py resolve    after a change of gen/android/libraries.tsv: finds out what each of them needs, of which version,
                                            and writes it with the hash of each file to bindings/android/PACKAGE/maven.tsv
    scripts/android_libraries.py unpack     what gen/android/bindgen reads: the classes and sources, in .scratch/android/libraries

gen/android/libraries.tsv has a line for each package: its name and the artifacts whose classes it has. Which classes is in
gen/android/libraries/PACKAGE.txt. All of them are resolved at once, so an app can have any of them together. As with Gradle, the
highest version that anyone asks for is taken. scripts/android.py packs what the packages of an app name, and takes only files with these hashes.
"""
import hashlib
import os
import re
import shutil
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.environ.get("ANDROID_WORK", os.path.join(ROOT, ".scratch", "android"))
CACHE = os.path.join(WORK, "maven")
BINDINGS = os.path.join(ROOT, "bindings", "android")
LIST = os.path.join(ROOT, "gen", "android", "libraries.tsv")
SHOPS = {"google": "https://dl.google.com/dl/android/maven2/", "central": "https://repo.maven.apache.org/maven2/"}
# These are in Android itself, or only for those who compile Java.
NOT_PACKED = {"org.jspecify:jspecify", "com.google.code.findbugs:jsr305", "com.google.errorprone:error_prone_annotations", "org.checkerframework:checker-qual", "com.google.j2objc:j2objc-annotations"}


def fail(why):
    sys.exit("android_libraries: " + why)


def fetch(shop, path):
    """A file of a repository, from the cache if it was there before. None if there is no such file."""
    kept = os.path.join(CACHE, shop, path)
    if os.path.exists(kept):
        return kept
    if os.path.exists(kept + ".none"):
        return None
    os.makedirs(os.path.dirname(kept), exist_ok=True)
    try:
        with urllib.request.urlopen(SHOPS[shop] + path, timeout=60) as answer, open(kept + ".part", "wb") as f:
            shutil.copyfileobj(answer, f)
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
        open(kept + ".none", "w").close()
        return None
    os.replace(kept + ".part", kept)
    return kept


def path_of(group, name, version, ending):
    return f"{group.replace('.', '/')}/{name}/{version}/{name}-{version}{ending}"


def find(group, name, version, ending):
    """Google's repository is asked first, then the general one. Which one has it, and the file."""
    for shop in SHOPS:
        got = fetch(shop, path_of(group, name, version, ending))
        if got:
            return shop, got
    return None, None


def order(version):
    """For comparing versions as Gradle does: 1.0-alpha < 1.0-rc < 1.0 < 1.0.1."""
    parts = []
    for p in re.findall(r"\d+|[a-zA-Z]+", version):
        parts.append((2, int(p), "") if p.isdigit() else (0, 0, p.lower()) if p.lower() not in ("jre", "android", "ga", "final", "release") else (1, 0, p.lower()))
    return parts + [(1, 0, "")]


def for_android(key, version):
    """Of a Kotlin library for several platforms Maven's file names the part for any Java. Where there is one for Android, Gradle takes that."""
    base = key[:-len("-jvm")]
    if key.endswith("-jvm") and find(*(base + "-android").split(":"), version, ".pom")[1]:
        return base + "-android"
    return key


class Pom:
    """What a file of Maven says: how the artifact is packed, and what it needs."""

    def __init__(self, group, name, version):
        _, path = find(group, name, version, ".pom")
        if not path:
            fail(f"there is no {group}:{name}:{version}")
        tree = ET.parse(path).getroot()
        for e in tree.iter():
            e.tag = e.tag.split("}")[-1]
        self.words = {"project.groupId": group, "project.version": version, "project.artifactId": name, "pom.version": version}
        self.managed = {}
        parent = tree.find("parent")
        if parent is not None:
            above = Pom(parent.findtext("groupId").strip(), parent.findtext("artifactId").strip(), parent.findtext("version").strip())
            self.words = {**above.words, **self.words, "project.parent.version": parent.findtext("version").strip()}
            self.managed = dict(above.managed)
        for e in tree.findall("properties/*"):
            self.words[e.tag] = (e.text or "").strip()
        self.packing = self.text(tree.findtext("packaging")) or "jar"
        for e in tree.findall("dependencyManagement/dependencies/dependency"):
            key, version_ = self.key(e), self.text(e.findtext("version"))
            if self.text(e.findtext("scope")) == "import":
                self.managed = {**Pom(*key.split(":"), version_).managed, **self.managed}
            else:
                self.managed[key] = version_
        self.needs = []
        for e in tree.findall("dependencies/dependency"):
            if (self.text(e.findtext("scope")) or "compile") not in ("compile", "runtime") or self.text(e.findtext("optional")) == "true":
                continue
            version_ = self.text(e.findtext("version")) or self.managed.get(self.key(e))
            if not version_:
                fail(f"{group}:{name}:{version} does not say which {self.key(e)}")
            without = {self.text(x.findtext("groupId")) + ":" + self.text(x.findtext("artifactId")) for x in e.findall("exclusions/exclusion")}
            # [1.5.1] is that one and no other; of a range the lowest will do, for others ask for more.
            exact = re.split(r"[,\]]", version_.strip("[("))[0]
            self.needs.append((for_android(self.key(e), exact), exact, without))

    def text(self, s):
        s = (s or "").strip()
        return re.sub(r"\$\{([^}]+)\}", lambda m: self.text(self.words.get(m[1], m[0])) if m[1] in self.words else m[0], s)

    def key(self, e):
        return self.text(e.findtext("groupId")) + ":" + self.text(e.findtext("artifactId"))


def libraries():
    """The packages and their artifacts, in the order of the file."""
    out = []
    with open(LIST) as f:
        for line in f:
            if line.strip() and not line.startswith("#"):
                name, *artifacts = line.split()
                out.append((name, artifacts))
    return out


def resolve():
    chosen, poms = {}, {}

    def pom(key):
        at = (key, chosen[key])
        if at not in poms:
            poms[at] = Pom(*key.split(":"), chosen[key])
        return poms[at]

    def reached(roots):
        """All that these need, with what is chosen now."""
        found, waiting = [], list(roots)
        while waiting:
            key = waiting.pop(0)
            if key in found or key in NOT_PACKED:
                continue
            found.append(key)
            waiting += [k for k, _, _ in pom(key).needs]
        return found

    roots = {}
    for name, artifacts in libraries():
        roots[name] = []
        for a in artifacts:
            group, artifact, version = a.split(":")
            roots[name].append(group + ":" + artifact)
            chosen[group + ":" + artifact] = max(version, chosen.get(group + ":" + artifact, "0"), key=order)
    # A newer version of one may need more of others, so again until nothing changes.
    while True:
        before = dict(chosen)
        waiting, seen = [k for keys in roots.values() for k in keys], set()
        while waiting:
            key = waiting.pop(0)
            if key in seen or key in NOT_PACKED:
                continue
            seen.add(key)
            for k, version, _ in pom(key).needs:
                chosen[k] = max(version, chosen.get(k, "0"), key=order)
                waiting.append(k)
        for key in seen:
            # What it says of its brothers holds for those that are there anyway.
            for k, version in pom(key).managed.items():
                if k in seen and version and "$" not in version:
                    chosen[k] = max(re.split(r"[,\]]", version.strip("[("))[0], chosen[k], key=order)
        if chosen == before:
            break

    for name, keys in roots.items():
        lines = []
        for key in sorted(reached(keys)):
            group, artifact = key.split(":")
            packing = "aar" if pom(key).packing == "aar" else "jar"
            shop, path = find(group, artifact, chosen[key], "." + packing)
            if not path:
                # One that only names others: of a Kotlin library for several platforms, or a list of versions.
                continue
            with open(path, "rb") as f:
                digest = hashlib.sha256(f.read()).hexdigest()
            lines.append(f"{key}:{chosen[key]}\t{packing}\t{shop}\t{digest}\n")
        os.makedirs(os.path.join(BINDINGS, name), exist_ok=True)
        with open(os.path.join(BINDINGS, name, "maven.tsv"), "w") as f:
            f.write("# Written by scripts/android_libraries.py from gen/android/libraries.tsv. What an app with this package has in it\n" + "".join(lines))
        print(f"{name}: {len(lines)} artifacts")


def artifacts(folders):
    """What these packages need, each once: its name and the file, which has the hash it had when the bindings were written."""
    out = {}
    for folder in folders:
        path = os.path.join(folder, "maven.tsv")
        if not os.path.exists(path):
            continue
        with open(path) as f:
            for line in f:
                if line.startswith("#"):
                    continue
                name, packing, shop, digest = line.rstrip("\n").split("\t")
                group, artifact, version = name.split(":")
                file = fetch(shop, path_of(group, artifact, version, "." + packing))
                if not file:
                    fail("there is no " + name)
                with open(file, "rb") as g:
                    if hashlib.sha256(g.read()).hexdigest() != digest:
                        fail(f"{file} is not the file it was: delete it to fetch it again")
                if out.get(group + ":" + artifact, (name,))[0] != name:
                    fail(f"{out[group + ':' + artifact][0]} and {name} are both asked for: run scripts/android_libraries.py resolve")
                out[group + ":" + artifact] = (name, file)
    return sorted(out.values())


def opened(name, file, into):
    """An .aar, unpacked, or a .jar in a folder of its own under the same name: classes.jar."""
    folder = os.path.join(into, name.replace(":", "_"))
    if not os.path.exists(folder):
        os.makedirs(folder + ".part", exist_ok=True)
        if file.endswith(".aar"):
            with zipfile.ZipFile(file) as z:
                z.extractall(folder + ".part")
        else:
            shutil.copy(file, os.path.join(folder + ".part", "classes.jar"))
        os.replace(folder + ".part", folder)
    return folder


def unpack():
    """`own` of a package has the classes that it may have, `sources` what they were made from. `all` has every class there is."""
    into = os.path.join(WORK, "libraries")
    shutil.rmtree(into, ignore_errors=True)
    os.makedirs(os.path.join(into, "all"))
    for name, wanted in libraries():
        folder = os.path.join(BINDINGS, name)
        os.makedirs(os.path.join(into, name, "own"))
        os.makedirs(os.path.join(into, name, "sources"))
        for full, file in artifacts([folder]):
            jar = os.path.join(opened(full, file, os.path.join(WORK, "opened")), "classes.jar")
            if not os.path.exists(jar):
                continue
            shutil.copy(jar, os.path.join(into, "all", full.replace(":", "_") + ".jar"))
            if full.rsplit(":", 1)[0] not in {w.rsplit(":", 1)[0] for w in wanted}:
                continue
            shutil.copy(jar, os.path.join(into, name, "own", full.replace(":", "_") + ".jar"))
            group, artifact, version = full.split(":")
            _, sources = find(group, artifact, version, "-sources.jar")
            if sources:
                with zipfile.ZipFile(sources) as z:
                    for n, entry in enumerate(z.infolist()):
                        if entry.filename.endswith((".java", ".kt")):
                            # In one folder: whose it is, each says itself.
                            with open(os.path.join(into, name, "sources", f"{artifact}-{n:04}-{os.path.basename(entry.filename)}"), "wb") as f:
                                f.write(z.read(entry))


A, TOOLS = "{http://schemas.android.com/apk/res/android}", "{http://schemas.android.com/tools}"


class Packed:
    """What the libraries of an app add to it."""

    def __init__(self, folders):
        self.folders = [opened(name, file, os.path.join(WORK, "opened")) for name, file in artifacts(folders)]

    def files(self, name):
        return [p for p in (os.path.join(f, name) for f in self.folders) if os.path.exists(p)]

    def jars(self):
        found = self.files("classes.jar")
        for f in self.files("libs"):
            found += [os.path.join(f, n) for n in sorted(os.listdir(f)) if n.endswith(".jar")]
        return found

    def package(self, folder):
        return ET.parse(os.path.join(folder, "AndroidManifest.xml")).getroot().get("package")

    def with_pictures(self):
        """Those that have resources of their own: the package that their code looks for them in, and the folder."""
        return [(self.package(f), os.path.join(f, "res")) for f in self.folders if os.path.exists(os.path.join(f, "R.txt")) and os.path.getsize(os.path.join(f, "R.txt"))]

    def beside(self):
        """What goes into the app as it is: programs for the processor and other files."""
        for f in self.folders:
            for inner, outer in (("jni/arm64-v8a", "lib/arm64-v8a"), ("assets", "assets")):
                for at, _, names in os.walk(os.path.join(f, inner)):
                    for n in names:
                        yield os.path.join(at, n), os.path.join(outer, os.path.relpath(os.path.join(at, n), os.path.join(f, inner)))

    def rules(self, library):
        """For R8: the program calls Java by names that only it has, and what it names is to stay. The rest goes unless that needs it."""
        with open(library, "rb") as f:
            code = f.read()
        # What it calls an optimization would make one class of two that are alike, and an error would come under the name of another.
        out = ["-dontobfuscate", "-dontoptimize", "-dontwarn **", "-keep class blood.** { *; }", "-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod"]
        for jar in self.jars():
            with zipfile.ZipFile(jar) as z:
                for name in z.namelist():
                    if name.endswith(".class") and name[:-6].encode() + b"\0" in code:
                        out.append(f"-keep class {name[:-6].replace('/', '.')} {{ public protected *; }}")
        return "\n".join(out) + "\n"

    def add_to(self, manifest, identifier):
        """Puts what the manifests of the libraries ask for into that of the app."""
        ET.register_namespace("android", A[1:-1])
        tree = ET.parse(manifest)
        root = tree.getroot()
        app = root.find("application")
        for path in self.files("AndroidManifest.xml"):
            with open(path) as f:
                other = ET.fromstring(f.read().replace("${applicationId}", identifier))
            for e in list(other):
                if e.tag == "application":
                    for part in list(e):
                        add(app, part)
                elif e.tag == "queries":
                    asked = root.find("queries")
                    if asked is None:
                        asked = ET.SubElement(root, "queries")
                    asked.extend(plain(x) for x in e)
                elif e.tag != "uses-sdk":
                    add(root, e)
        ET.indent(tree)
        tree.write(manifest, encoding="utf-8", xml_declaration=True)


def plain(e):
    """Without what is said to the tools that merge."""
    for x in e.iter():
        for key in [k for k in x.attrib if k.startswith(TOOLS)]:
            del x.attrib[key]
    return e


def add(to, e):
    """One of its kind and name is there once; what is in a second one goes into the first."""
    if e.get(TOOLS + "node") == "remove":
        return
    plain(e)
    for old in to.findall(e.tag):
        if old.get(A + "name") == e.get(A + "name"):
            for inner in list(e):
                if not any(o.tag == inner.tag and o.get(A + "name") == inner.get(A + "name") for o in old):
                    old.append(inner)
            return
    to.append(e)


if __name__ == "__main__":
    {"resolve": resolve, "unpack": unpack}.get(sys.argv[1] if len(sys.argv) == 2 else "", lambda: sys.exit(__doc__))()
