#!/usr/bin/env python3
"""Blood programs as apps for Android.

    scripts/android.py app FOLDER [--id ID] [--label TEXT] [--activity NAME] [--manifest FILE.xml] [--out DIR]
                           [--link WHERE]... [--icon FILE.png] [--name NAME] [--in WORKSPACE] [--files DIR] [--run] [--picture FILE.png] [--log SECONDS] [--there] [--dev]
        FOLDER is a package that exports `app_main() -> i32`, such as probes/android/hello. It becomes NAME.apk, signed
        with the debug key. The classes that the program answers for are made here from `.stub` files: those of the bindings that
        the program names, and those in FOLDER/stubs. The activity that Android starts is `blood.runtime.BloodActivity`,
        unless --activity says another. A manifest of one's own names `blood.runtime.BloodApplication`. --run installs and starts it, on a device or an emulator that runs here, or with
        --there on the machine that WINDOWS_SSH names, which is the usual way.
        With FOLDER/icon.png, a square of 1024, or --icon FILE.png, the app has that picture. What is in FOLDER/res goes with the app
        as Android's resources: `mipmap-anydpi-v26/ic_launcher.xml` is a picture that takes the form of the others on the phone, and
        `drawable/ic_notice.xml` the white one beside its notifications.
        What is in the folder of --files goes into the app, where Android finds it by name: `AssetManager.open`, `guest_android.installed`. The packages of another workspace
        than this one are found with --in, before those of this one, and --name is another one than that of FOLDER. `scripts/pack.py` uses these three.
        --dev builds it faster and it runs slower. With --link tea, what begins with "tea:" is opened with this app: `u.opened()`.
        With --link https://example.org/tea it is that part of a site, without a question to the user once Android has found at that site what
        is then in NAME.assetlinks.json, as https://example.org/.well-known/assetlinks.json.
        --version 1.2 is what the user reads, --code 12 the number that has to grow with each one. --key FILE signs with a key of one's own, whose password
        ANDROID_KEY_PASSWORD says, and --key-alias which one of the file: nobody can look into such an app while it runs, as one can with the debug key. --store makes what goes to Google's store: NAME.aab, and an APK of the same.
    scripts/android.py test [--there]
        The live tests of the bindings, on a device or an emulator.
    scripts/android.py test libraries [--there]
        The same for those of AndroidX and Google.
    scripts/android.py test ui_android [--only WORDS] [--there]
        Those of the backend of the interface, `hosts/android/ui/live`, in an app of their own. --only takes those with this in
        the name. --walk PAGES goes through these pages of the gallery with a finger instead, tells what did nothing, and saves pictures.
    scripts/android.py test data/database_sqlite [--there]
        The tests of a package that needs no app, as a program for the shell of the device: `blood test` runs only here.
        Those of hosts/android/http and lasting_android need Java and run in an app.
    scripts/android.py check
        `blood check` of the packages for Android and of all programs with them, and the tests of those that run anywhere.

It needs the SDK (ANDROID_HOME) with build-tools, a platform and the NDK, and a JDK for the signature. ANDROID_NDK_HOME names another NDK than the newest one there.
"""
import argparse
import fcntl
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
import zipfile
from xml.sax.saxutils import escape

import android_libraries
import places
import official
import there
import turn
from test_program import as_functions

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.environ.get("ANDROID_WORK", os.path.join(ROOT, ".scratch", "android"))
COPY = os.path.join(WORK, "ws")
# The devices that a program which started this one has to itself.
HELD = "BLOOD_ANDROID_HELD"
# What the tests say once they are not on the screen. Android stops such a program after a while.
BEHIND = "note: another app is in front"
SDK = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT") or "/opt/homebrew/share/android-commandlinetools"
# Blood makes programs for 28 and later. What the app is written for decides how newer systems treat it.
OLDEST, WRITTEN_FOR = 28, 35
WS = ROOT
# Where the packages are that a program may need.
SHELVES = places.shelves_of("android")

MANIFEST = """<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="{id}" android:versionCode="{code}" android:versionName="{version}">
{permissions}  <application android:name="blood.runtime.BloodApplication" android:label="{label}"{icon}{debuggable} android:extractNativeLibs="false" android:enableOnBackInvokedCallback="true" android:supportsRtl="true"{local}
      android:theme="@android:style/Theme.DeviceDefault.DayNight">
    <activity android:name="{activity}" android:exported="true" android:launchMode="singleTask" android:windowSoftInputMode="adjustResize"
        android:configChanges="orientation|screenSize|smallestScreenSize|screenLayout|density|fontScale|keyboard|keyboardHidden|navigation|uiMode|locale|layoutDirection">
      <intent-filter>
        <action android:name="android.intent.action.MAIN"/>
        <category android:name="android.intent.category.LAUNCHER"/>
      </intent-filter>
{links}    </activity>
{parts}  </application>
{asks}</manifest>
"""


PROVIDER = """    <provider android:name="blood.runtime.BloodFiles" android:authorities="{id}.files" android:exported="false" android:grantUriPermissions="true"/>
"""
LINK = """      <intent-filter{verify}>
        <action android:name="android.intent.action.VIEW"/>
        <category android:name="android.intent.category.DEFAULT"/>
        <category android:name="android.intent.category.BROWSABLE"/>
        <data {what}/>
      </intent-filter>
"""
SERVICE = """    <service android:name="blood.sub.android.app.Service" android:exported="false" android:foregroundServiceType="{kinds}"/>
"""
RECEIVER = """    <receiver android:name="blood.sub.android.content.BroadcastReceiver" android:exported="false"/>
"""
#: For an app that wants to be told when Android forgot its alarms or the clock shows another time, which it does by naming the permission
#: for it: `notices_android.ThroughRestarts`. `verx` has the same.
AFTER_RESTART = """    <receiver android:name="blood.sub.android.content.BroadcastReceiver" android:exported="false">
      <intent-filter>
        <action android:name="android.intent.action.BOOT_COMPLETED"/>
        <action android:name="android.intent.action.MY_PACKAGE_REPLACED"/>
        <action android:name="android.intent.action.TIMEZONE_CHANGED"/>
        <action android:name="android.intent.action.TIME_SET"/>
      </intent-filter>
    </receiver>
"""
#: Services of libraries that Android makes itself, by what they are asked for with.
MADE = {
    "com.google.firebase.messaging.FirebaseMessagingService": """    <service android:name="{name}" android:exported="false">
      <intent-filter><action android:name="com.google.firebase.MESSAGING_EVENT"/></intent-filter>
    </service>
""",
    "androidx.media3.session.MediaSessionService": """    <service android:name="{name}" android:exported="true" android:foregroundServiceType="mediaPlayback">
      <intent-filter><action android:name="androidx.media3.session.MediaSessionService"/></intent-filter>
    </service>
""",
}
#: Other apps that a program may talk to by what they do. Android hides them from one that does not say so.
ASKED = (b"android.intent.action.TTS_SERVICE", b"android.speech.RecognitionService")


def asked_by(library, identifier):
    """What the manifest has to say for the program: the permissions it names, and the classes that Android makes itself."""
    with open(library, "rb") as f:
        code = f.read()
    names = {n.decode() for n in re.findall(rb"android\.permission\.[A-Z_]+", code)} | {"android.permission.INTERNET"}
    parts = (PROVIDER.format(id=escape(identifier)) if b"blood.runtime.BloodFiles" in code else "") + ((AFTER_RESTART if "android.permission.RECEIVE_BOOT_COMPLETED" in names else RECEIVER) if b"blood.sub.android.content.BroadcastReceiver" in code else "")
    kinds = [n[len("android.permission.FOREGROUND_SERVICE_"):].split("_") for n in sorted(names) if n.startswith("android.permission.FOREGROUND_SERVICE_")]
    if b"blood.sub.android.app.Service" in code and kinds:
        parts += SERVICE.format(kinds="|".join(k[0].lower() + "".join(p.capitalize() for p in k[1:]) for k in kinds))
    parts += "".join(part.format(name="blood.sub." + name) for name, part in MADE.items() if b"blood.sub." + name.encode() in code)
    return {"permissions": "".join(f'  <uses-permission android:name="{n}"/>\n' for n in sorted(names)), "parts": parts,
            "asks": "".join(f'  <queries><intent><action android:name="{n.decode()}"/></intent></queries>\n' for n in ASKED if n in code)}


def link(where):
    """What the manifest has for `--link`."""
    site = re.fullmatch(r"https://([^/]+)(/.*)?", where)
    if not site:
        return LINK.format(verify="", what=f'android:scheme="{escape(where)}"')
    path = f' android:pathPrefix="{escape(site[2])}"' if (site[2] or "/") != "/" else ""
    return LINK.format(verify=' android:autoVerify="true"', what=f'android:scheme="https" android:host="{escape(site[1])}"{path}')


def statement(options, made, identifier):
    """For the sites whose links the app opens: that it is theirs. Android knows an app by the key it is signed with."""
    if not any(w.startswith("https://") for w in options.link):
        return
    key = re.search(r"certificate SHA-256 digest: (\w+)", run(tool("apksigner"), "verify", "--print-certs", made))[1].upper()
    app = {"namespace": "android_app", "package_name": identifier, "sha256_cert_fingerprints": [":".join(key[i:i + 2] for i in range(0, len(key), 2))]}
    path = made[:-len(".apk")] + ".assetlinks.json"
    with open(path, "w") as f:
        json.dump([{"relation": ["delegate_permission/common.handle_all_urls"], "target": app}], f, indent=2)
    print(path, flush=True)


def fail(why):
    sys.exit("android: " + why)


def newest(*parts):
    found = sorted(glob.glob(os.path.join(SDK, *parts)), key=lambda p: [int(n) for n in "".join(c if c.isdigit() else " " for c in os.path.basename(p)).split()])
    return found[-1] if found else fail("there is no " + os.path.join(SDK, *parts))


def tool(name):
    return os.path.join(newest("build-tools", "*"), name)


def run(*command, **options):
    done = subprocess.run(command, capture_output=True, text=True, errors="replace", **options)
    if done.returncode:
        fail(f'{" ".join(command[:4])} ...\n{done.stdout}{done.stderr}')
    return done.stdout


def members(workspace):
    """The packages of a workspace by their names."""
    with open(os.path.join(workspace, "workspace.blood")) as f:
        patterns = re.findall(r'"([^"]+)"', re.search(r"members: \[([^\]]*)\]", f.read())[1])
    homes = [h for p in patterns for h in glob.glob(os.path.join(glob.escape(workspace), p)) if os.path.exists(os.path.join(h, "package.blood"))]
    return {re.search(r'\bname: "(\w+)"', open(os.path.join(h, "package.blood")).read())[1]: h for h in homes}


def needed(wanted, workspace=None):
    """These packages and all they depend on: where each goes in the copy, and where it is."""
    found, waiting = {}, list(wanted.items())
    apps = places.libraries(WS)
    own = members(workspace) if workspace and os.path.realpath(workspace) != os.path.realpath(WS) else {}
    while waiting:
        place, home = waiting.pop()
        if place in found:
            continue
        found[place] = home
        with open(os.path.join(home, "package.blood")) as f:
            names = re.findall(r'Dep \{ name: "(\w+)"', f.read())
        for name in names:
            if name in own:
                # Where it is in its own workspace: a package may name its files by that.
                waiting.append((os.path.relpath(own[name], workspace), own[name]))
                continue
            there = places.place(WS, name, "android")
            if there:
                waiting.append((there, os.path.join(WS, there)))
            elif name in apps:
                waiting.append((apps[name], os.path.join(WS, apps[name])))
    return found


def sync(programs, all_there_is=False, workspace=None):
    """A copy of the packages in a workspace of its own, as for Linux and Windows. What Blood has built beside it stays.
    It has what these programs need, or all there is for Android too."""
    first = {}
    for program in programs:
        home = os.path.abspath(program)
        first["programs/" + places.name_of(home)] = home
    # Those of libraries only where they are used: they make the app larger.
    for pattern in ("bindings/android/*", "hosts/android/*", "ui/testing/canvas_trial") if all_there_is else ("bindings/android/android", "bindings/android/jni"):
        for path in glob.glob(os.path.join(WS, pattern, "package.blood")):
            home = os.path.dirname(path)
            first[os.path.relpath(home, WS)] = home
    wanted = needed(first, workspace)
    places.sweep(COPY, wanted)
    # Where tests write: see AGENTS.md.
    os.makedirs(os.path.join(COPY, "tmp"), exist_ok=True)
    for shelf in {os.path.dirname(p) for p in wanted} | {"programs", *SHELVES, *places.SHELVES}:
        os.makedirs(os.path.join(COPY, shelf), exist_ok=True)
        # What an earlier program needed would be read too.
        for old in os.listdir(os.path.join(COPY, shelf)):
            if shelf + "/" + old not in wanted and os.path.exists(os.path.join(COPY, shelf, old, "package.blood")):
                shutil.rmtree(os.path.join(COPY, shelf, old))
    for place, home in wanted.items():
        # `live` has tests that only an app can run: `tests_to_functions`.
        run("rsync", "-a", "--checksum", "--delete", "--delete-excluded", "--exclude=/live", home + "/", os.path.join(COPY, place) + "/")
    path = os.path.join(COPY, "workspace.blood")
    text = "Workspace { members: [%s], %s%s }\n" % (", ".join('"%s"' % p for p in sorted(wanted)), re.search(r'toolchain: "[^"]*"', open(os.path.join(WS, "workspace.blood")).read())[0], official.grants(wanted.values()))
    if not os.path.exists(path) or open(path).read() != text:
        with open(path, "w") as f:
            f.write(text)

    if official.write_lock(COPY, wanted.values()):
        blood("pkg", "fetch")
    return wanted


def ndk():
    return os.environ.get("ANDROID_NDK_HOME") or newest("ndk", "*")


def blood(*command, cwd=COPY):
    env = dict(os.environ, BLOOD_CALLS="off", ANDROID_NDK_HOME=ndk(), PATH=os.path.expanduser("~/.blood/bin") + ":" + os.environ["PATH"])
    return run("blood", *command, cwd=cwd, env=env)


def hostgen():
    """The program that writes the classes, for this machine."""
    sources = sorted(glob.glob(os.path.join(ROOT, "gen", "android", "hostgen", "*.blood")))
    digest = hashlib.sha256(b"".join(open(p, "rb").read() for p in sources)).hexdigest()[:16]
    out = os.path.join(WORK, "hostgen-" + digest)
    if not os.path.exists(out):
        blood("build", "android_hostgen.main", "-o", out, cwd=os.path.join(ROOT, "gen"))
    return out


def pictures(work, folder, icon):
    """The resources of the app, compiled, or None: its own, without those of libraries, and the icon under the name that MBT's packer gives it."""
    res = os.path.join(work, "res")
    if os.path.isdir(os.path.join(folder, "res")):
        shutil.copytree(os.path.join(folder, "res"), res)
    if icon and not os.path.exists(icon):
        fail("there is no " + icon)
    icon = icon or os.path.join(folder, "icon.png")
    if os.path.exists(icon):
        place = os.path.join(res, "mipmap-xxxhdpi")
        os.makedirs(place, exist_ok=True)
        # 48 points at the finest screens.
        run("sips", "-z", "192", "192", icon, "--out", os.path.join(place, "ic_launcher.png"))
    if not os.path.isdir(res):
        return None, ""
    out = os.path.join(work, "res.zip")
    run(tool("aapt2"), "compile", "--dir", res, "-o", out)
    return out, ' android:icon="@mipmap/ic_launcher"' if glob.glob(os.path.join(res, "mipmap*", "ic_launcher.*")) else ""


def classes(work, stubs, library, manifest, platform, libraries, rules):
    """What the program answers for in Java, and what it needs of the libraries: a folder with `classes.dex`, or several, and what goes beside
    them. The steps and the names are those of MBT's packer, but that has no libraries."""
    host, dex = os.path.join(work, "host-classes"), os.path.join(work, "dex")
    os.makedirs(dex)
    env = dict(os.environ, JNI_HOST_DIR=host, JNI_LIB_NAME="app", JNI_STUBS=" ".join(stubs), JNI_USED_BY=library + " " + manifest)
    print(run(hostgen(), env=env), end="")
    made = glob.glob(os.path.join(host, "*.class")) + glob.glob(os.path.join(host, "stubs", "*.class"))
    if not libraries.folders:
        run(tool("d8"), "--release", "--lib", platform, "--min-api", str(OLDEST), "--output", dex, *made)
        return dex
    # The classes with the numbers of the resources, for the code of each library.
    sources = glob.glob(os.path.join(work, "numbers", "**", "*.java"), recursive=True)
    if sources:
        run("javac", "-nowarn", "--release", "11", "-d", os.path.join(work, "numbers-made"), *sources)
        made += glob.glob(os.path.join(work, "numbers-made", "**", "*.class"), recursive=True)
    own = os.path.join(work, "keep.txt")
    with open(own, "w") as f:
        f.write(libraries.rules(library))
    asked = [w for path in [own, rules, *libraries.files("proguard.txt")] for w in ("--pg-conf", path)]
    packed = os.path.join(work, "classes.zip")
    run("java", "-cp", os.path.join(os.path.dirname(tool("d8")), "lib", "d8.jar"), "com.android.tools.r8.R8", "--release", "--lib", platform, "--min-api", str(OLDEST), *asked, "--output", packed, *made, *libraries.jars())
    with zipfile.ZipFile(packed) as z:
        # Which of its parts a library finds by itself is in META-INF/services.
        z.extractall(dex, [n for n in z.namelist() if n.endswith(".dex") or n.startswith("META-INF/services/") and not n.endswith("/")])
    return dex


def put(z, name, path, how=zipfile.ZIP_DEFLATED):
    """Into the app, always with the same time, so that the same app is the same file."""
    entry = zipfile.ZipInfo(name, (1981, 1, 1, 1, 1, 2))
    entry.compress_type = how
    with open(path, "rb") as f:
        z.writestr(entry, f.read())


def app(options):
    package = places.name_of(options.folder)
    name = getattr(options, "name", None) or package
    identifier = options.id or "dev.blood." + package
    activity = options.activity if "." in options.activity else identifier + "." + options.activity
    store, version, code = getattr(options, "store", False), getattr(options, "version", None) or "0.1.0", getattr(options, "code", None) or 1
    signer = signed_with(options)
    if store and (options.dev or options.manifest):
        fail("--store does not go with --dev or --manifest")
    if store and not getattr(options, "key", None):
        fail("--store needs a key of your own: --key FILE")
    if store and not 1 <= code <= 2100000000:
        fail("--code goes from 1 to 2100000000")
    libraries = android_libraries.Packed(sync([options.folder], workspace=getattr(options, "inside", None)).values())
    if getattr(options, "prepare", None):
        options.prepare()
    # hostgen takes several paths in one line, and only the name of a package has no spaces for sure.
    work = os.path.join(WORK, package)
    shutil.rmtree(work, ignore_errors=True)
    os.makedirs(work)
    library = os.path.join(work, "libapp.so")
    blood("build", "programs/" + package, "--dev" if options.dev else "--release", "--emit", "cdylib", "--target", "android-arm64", "-o", library)
    resources, icon = pictures(work, os.path.abspath(options.folder), getattr(options, "icon", None))
    manifest = options.manifest or os.path.join(work, "AndroidManifest.xml")
    if not options.manifest:
        with open(manifest, "w") as f:
            f.write(MANIFEST.format(id=escape(identifier), icon=icon, code=code, version=escape(version, {'"': "&quot;"}), debuggable="" if getattr(options, "key", None) else ' android:debuggable="true"', local=' android:usesCleartextTraffic="true"' if getattr(options, "local", False) else "", **asked_by(library, identifier), links="".join(link(w) for w in options.link), label=escape(options.label or name, {'"': "&quot;"}), activity=escape(activity)))
    more, rules = [], os.path.join(work, "named.txt")
    if libraries.folders:
        libraries.add_to(manifest, identifier) if not options.manifest else fail("--manifest does not go with libraries yet")
        packages = set()
        for n, (package, res) in enumerate(libraries.with_pictures()):
            packages.add(package)
            if os.path.isdir(res):
                compiled = os.path.join(work, f"res-{n}.zip")
                run(tool("aapt2"), "compile", "--dir", res, "-o", compiled)
                more += ["-R", compiled]
        more += ["--auto-add-overlay", "--java", os.path.join(work, "numbers"), "--extra-packages", ":".join(sorted(packages)), "--proguard", rules]
        if resources:
            more, resources = more + ["-R", resources], None
    raw, made = os.path.join(work, "raw.apk"), os.path.join(options.out, name + ".apk")
    platform = os.path.join(newest("platforms", "android-*"), "android.jar")
    run(tool("aapt2"), "link", "-I", platform, "--manifest", manifest, "--min-sdk-version", str(OLDEST), "--target-sdk-version", str(WRITTEN_FOR), "-o", raw, *more, *([resources] if resources else []))
    stubs = sorted(glob.glob(os.path.join(COPY, "bindings/android/*/stubs/*.stub")) + glob.glob(os.path.join(COPY, "programs", package, "stubs/*.stub")))
    with zipfile.ZipFile(raw, "a") as z:
        dex = classes(work, stubs, library, manifest, platform, libraries, rules)
        for path in sorted(glob.glob(os.path.join(dex, "**", "*"), recursive=True)):
            if os.path.isfile(path):
                put(z, os.path.relpath(path, dex), path)
        for path, name_ in libraries.beside():
            put(z, name_, path, zipfile.ZIP_STORED if name_.endswith(".so") else zipfile.ZIP_DEFLATED)
        files = getattr(options, "files", None)
        for file in sorted(os.listdir(files)) if files else []:
            if "assets/" + file in z.namelist():
                fail(f"a library has a file {file} too")
            put(z, "assets/" + file, os.path.join(files, file))
        # Stored, so that Android maps it from here.
        put(z, "lib/arm64-v8a/libapp.so", library, zipfile.ZIP_STORED)
    os.makedirs(options.out, exist_ok=True)
    run(tool("zipalign"), "-f", "-P", "16", "4", raw, made)
    run(tool("apksigner"), "sign", *signer, made)
    print(made, flush=True)
    if store:
        print(bundle(work, raw, made[:-len(".apk")] + ".aab", options), flush=True)
    statement(options, made, identifier)
    if options.run or options.picture or options.log:
        start(options, made, identifier, activity)
    return made, identifier, activity


def test(options):
    if options.package == "libraries":
        # Its manifest is made here, as for any app: the libraries add to it.
        return app(argparse.Namespace(folder=os.path.join(ROOT, "scripts", "android", "libraries"), id="dev.blood.libraries", label=None, activity="blood.runtime.BloodActivity", manifest=None, link=[],
                                      picture=None, out=os.path.join(WORK, "out"), log=None, run=True, dev=True, there=options.there, test=True))
    if options.package:
        return ui_tests(options) if options.package == "ui_android" else plain_tests(options)
    live = os.path.join(ROOT, "scripts", "android", "live")
    app(argparse.Namespace(folder=live, id=None, label=None, activity="blood.runtime.BloodActivity", manifest=os.path.join(live, "AndroidManifest.xml"), link=[],
                           picture=None, out=os.path.join(WORK, "out"), log=None, run=True, dev=True, there=options.there, test=True))


# The tests of `ui_android` need the window of an app. One program does them all, one after the other in the same activity.
LIVE = '''namespace ui_android

service Tally {
    fn held(line: u64, ok: bool)
    fn missed() -> u64
}

fn no_misses() -> std.sync.Mutex<u64> { std.sync.Mutex.new(0u64) }

layer Count: Tally needs { std.sys.Stdio } {
    let bad: std.sync.Mutex<u64> = no_misses()
    fn held(line: u64, ok: bool) {
        if ok { return }
        std.sys.Stdio.eprintln("note: line $line does not hold")
        bad.with(|mut b: u64| -> () { b += 1 })
    }
    fn missed() -> u64 { bad.with(|mut b: u64| -> u64 { std.mem.replace(mut b, 0u64) }) }
}

fn come(name: str) needs { Tally, std.sys.Stdio } {
    let bad = Tally.missed()
    std.sys.Stdio.eprintln(if bad == 0 { "live: $name" } else { "live: FAILED $name" })
}

/// The activity, once Android has made it.
fn first_activity() -> jni.Ref needs { Kit, std.sys.Stdio } {
    provide { Android } {
        let app = pages("")
        let at = try { raise(mut app)? } catch { jni.Thrown { what } => { std.sys.Stdio.eprintln("note: no activity: $what"); Desk { beat: jni.nothing() } } }
        while Views.activity() is .None { turn(mut app, mut at, 100u32) }
        jni.keep<android.app.Activity>(Views.activity() ?? jni.nothing()).into_ref()
    }
}

pub fn all_live() needs { Kit, std.sys.Stdio, std.tasks.Tasks } {
    let raw = first_activity()
    provide { Here(raw), Count } {
CALLS
    }
    jni.release_ref(raw)
    std.sys.Stdio.eprintln("live: done")
}
'''
LIVE_PACKAGE = '''Package {
    name: "live_ui"
    version: "0.1.0"
    deps: [
        Dep { name: "jni", allow_ffi: true }
        Dep { name: "android", allow_ffi: true }
        Dep { name: "ui_android", allow_ffi: true }
        Dep { name: "ui" }
        Dep { name: "ui_webgpu" }
        Dep { name: "canvas_trial" }
    ]
    caps: [Fs, Env, Stdio, Scheduler, Process]
    ffi: Ffi { symbols: ["app_main"] }
}
'''
LIVE_MAIN = '''namespace live_ui

@export("app_main")
pub fn app_main() -> i32 { provide { ui_android.Kit, std.sys.Host, std.tasks.PoolTasks } { ui_android.all_live() }; 0 }
'''


def tests_to_functions(package, only, walk=None):
    """The tests become functions of the package, in the copy only."""
    home = places.place(WS, package, "android")
    folder = os.path.join(COPY, home)
    names = []

    def head(title, _):
        names.append((title, os.path.basename(path)))
        return f"fn run_{len(names)}() needs {{ Kit, std.sys.Stdio, std.tasks.Tasks, Phone, Tally }} {{"
    paths = sorted(glob.glob(os.path.join(WS, home, "live", "*.blood")))
    if walk:
        paths.append(os.path.join(ROOT, "scripts", "android", "walk.blood"))
        only = "walk.blood"
    for path in paths:
        with open(path) as f:
            code = f.read().replace("PAGES", "\n".join(f'    walk("{page}")' for page in (walk or "").split()))
        code = as_functions(code, "Tally.held", head)
        with open(os.path.join(folder, "live_" + os.path.basename(path)), "w") as f:
            f.write(code)
    chosen = [i for i, (title, file) in enumerate(names, 1) if not only or only in title or only in file]
    if not chosen:
        fail(f'no test has "{only}" in its name')
    with open(os.path.join(folder, "live_main.blood"), "w") as f:
        f.write(LIVE.replace("CALLS", "\n".join(f'        run_{i}()\n        come("{names[i - 1][1]}: {names[i - 1][0]}")' for i in chosen)))
    path = os.path.join(folder, "package.blood")
    with open(path) as f:
        code = f.read()
    more = '        Dep { name: "ui" }\n        Dep { name: "ui_webgpu" }\n        Dep { name: "canvas_trial" }\n        Dep { name: "image", source: .Blood }\n'
    if walk:
        # The gallery makes random numbers, and who has a list of what it may do says all of it.
        more += '        Dep { name: "ui_gallery", caps: [Random] }\n'
        code = code.replace("    deps: [\n", "    caps: [Random, Stdio]\n    deps: [\n", 1)
    with open(path, "w") as f:
        f.write(code.replace("    deps: [\n", "    deps: [\n" + more, 1))
    print(blood("check", home).strip())


def ui_tests(options):
    program = os.path.join(WORK, "live_ui_source", "live_ui")
    os.makedirs(program, exist_ok=True)
    package = LIVE_PACKAGE
    if options.walk:
        package = package.replace('"ui_android", allow_ffi: true', '"ui_android", allow_ffi: true, caps: [Random, Stdio]').replace('"ui" }\n', '"ui" }\n        Dep { name: "ui_gallery", caps: [Random] }\n').replace("Process]", "Process, Random]")
    for name, text in (("package.blood", package), ("main.blood", LIVE_MAIN)):
        with open(os.path.join(program, name), "w") as f:
            f.write(text)
    app(argparse.Namespace(folder=program, id=None, label=None, activity="blood.runtime.BloodActivity", manifest=None, link=[], picture=None, out=os.path.join(WORK, "out"),
                           log=None, run=True, dev=True, there=options.there, test=True, prepare=lambda: tests_to_functions(options.package, options.only, options.walk)))
    if options.walk:
        shots = os.path.join(WORK, "walk")
        os.makedirs(shots, exist_ok=True)
        for page in options.walk.split():
            with open(os.path.join(shots, page + ".png"), "wb") as f:
                f.write(Device(options.there).adb("exec-out", "cat", f"/sdcard/Android/data/dev.blood.live_ui/files/{page}.png", raw=True))
        print(shots)


# The tests of a package that needs nothing of Java, as a program of their own.
PLAIN = '''namespace PACKAGE

service Tally {
    fn held(line: u64, ok: bool)
    fn missed() -> u64
}

fn no_misses() -> std.sync.Mutex<u64> { std.sync.Mutex.new(0u64) }

layer Count: Tally needs { std.sys.Stdio } {
    let bad: std.sync.Mutex<u64> = no_misses()
    fn held(line: u64, ok: bool) {
        if ok { return }
        std.sys.Stdio.eprintln("  line $line does not hold")
        bad.with(|mut b: u64| -> () { b += 1 })
    }
    fn missed() -> u64 { bad.with(|mut b: u64| -> u64 { std.mem.replace(mut b, 0u64) }) }
}

fn came(name: str, ended: bool) needs { Tally, std.sys.Stdio } {
    let bad = Tally.missed()
    std.sys.Stdio.eprintln(if ended && bad == 0 { "ok $name" } else { "FAILED $name" })
}

pub fn all_plain() needs { std.sys.Stdio, ENGINE, SYSTEM } {
    provide { Count } {
CALLS
    }
    std.sys.Stdio.eprintln("done")
}
'''
SYSTEM = "std.sys.Fs, std.sys.Env, std.sys.Clock, std.tasks.Tasks"
#: What the tests of a package fail with, which `blood test` finds out by itself, and the service of the system they use with
#: what provides it: of an extern service only a program or a test may do that, and no function.
PLAINLY = {"database_sqlite": ("sql.Error, fx.store.StoreError, std.sys.IoError, std.Malformed, std.tasks.Cancelled, fx.schema.SchemaError", "database_sqlite.Engine", "database_sqlite.Engine"),
           "dials_link": ("std.sys.IoError", "std.sys.Net", "std.sys.Net.Live"),
           "http_android": ("std.sys.IoError, http.ClientError, http.InvalidHeader, std.Malformed", "std.sys.Net, jni.Runtime", ""),
           "lasting_android": ("std.sys.IoError, lasting.Gone", "std.sys.Net, std.sys.Random, jni.Runtime", "")}
#: Those that need Java too, and run in an app, on a thread that may wait. Its manifest allows `http://` for the server they bring along.
IN_APP = ("http_android", "lasting_android")
APP_MAIN = """namespace plain_%s

@export("app_main")
pub fn app_main() -> i32 {
    provide { jni.Android, std.sys.Host, std.tasks.PoolTasks } {
        let over = std.sync.Atomic.new<u64>(0)
        scope {
            let all = fork { %s.all_plain(); over.store(1, .Release) }
            // Who joins a job may do it itself, and this thread may not ask the network.
            while over.load(.Acquire) == 0 { std.sys.Clock.sleep(std.time.millis(20)) }
            all.join_ok()
        }
    }
    0
}
"""


def plain_tests(options):
    home = os.path.join(WS, options.package)
    package = places.name_of(home)
    if package not in PLAINLY:
        fail(f"PLAINLY in scripts/android.py does not say what the tests of {options.package} need")
    fails, engine, layer = PLAINLY[package]
    in_app = package in IN_APP
    program = os.path.join(WORK, "plain_source", "plain_" + package)
    os.makedirs(program, exist_ok=True)
    with open(os.path.join(home, "package.blood")) as f:
        code = f.read()
    # What the tests may do and need, the package may and needs.
    caps = ",".join(re.findall(r"\n    (?:test_)?caps: \[([^\]]*)\]", code))
    caps = ", ".join(sorted({c.strip(" .") for c in caps.split(",") if c.strip()} | {"Fs", "Env", "Stdio", "Scheduler", "Clock"}))
    if in_app:
        sources = (("package.blood", 'Package {\n    name: "plain_%s"\n    version: "0.1.0"\n    deps: [Dep { name: "jni", allow_ffi: true }, Dep { name: "%s", allow_ffi: true, caps: [%s] }]\n    caps: [%s, Process]\n    ffi: Ffi { symbols: ["app_main"] }\n}\n' % (package, package, caps, caps.replace(", Process", ""))),
                   ("main.blood", APP_MAIN % (package, package)))
    else:
        sources = (("package.blood", 'Package {\n    name: "plain_%s"\n    version: "0.1.0"\n    deps: [Dep { name: "%s", allow_ffi: true, caps: [%s] }]\n    caps: [%s]\n    ffi: Ffi { symbols: [], common: Link { c_sources: ["uname.c"] } }\n}\n' % (package, package, caps, caps)),
                       ("main.blood", f"namespace plain_{package}\n\npub fn main() needs {{ std.sys.Stdio, std.sys.Fs, std.sys.Env, std.sys.Clock }} {{ provide {{ std.tasks.PoolTasks, {layer} }} {{ {package}.all_plain() }} }}\n"))
    for name, text in sources:
        with open(os.path.join(program, name), "w") as f:
            f.write(text)
    if in_app:
        app(argparse.Namespace(folder=program, id=None, label=None, activity="blood.runtime.BloodActivity", manifest=None, link=[], picture=None, out=os.path.join(WORK, "out"),
                               log=None, run=True, dev=True, there=options.there, test=True, local=True, prepare=lambda: plain_functions(home, package, code, caps, fails, engine)))
        return
    shutil.copy(os.path.join(WS, "bindings/android/jni/uname.c"), program)
    sync([program])
    names = plain_functions(home, package, code, caps, fails, engine)
    made = os.path.join(WORK, "out", "plain_" + package)
    os.makedirs(os.path.dirname(made), exist_ok=True)
    blood("build", f"plain_{package}.main", "--dev", "--target", "android-arm64", "-o", made)
    device, there_is = Device(options.there), "/data/local/tmp/plain_" + package
    device.push(made, there_is)
    # As a file, for the shells on the way there read signs of their own in it.
    with open(made + ".sh", "w") as f:
        f.write(f"cd /data/local/tmp\nchmod 755 {there_is}\nTMPDIR=/data/local/tmp {there_is} 2>&1\nrm {there_is} {there_is}.sh\n")
    device.push(made + ".sh", there_is + ".sh")
    said = device.adb("shell", "sh", there_is + ".sh")
    if "FAILED" in said or not said.strip().endswith("done"):
        fail(f"the tests of {package}:\n{said}")
    print(f"{package}: {len(names)} held")


def plain_functions(home, package, code, caps, fails, engine):
    """The tests of a package become functions of it, in the copy only."""
    in_app = package in IN_APP
    # Of the environment only one thread may ask.
    system = "std.sys.Clock, std.tasks.Tasks" if in_app else SYSTEM
    folder = os.path.join(COPY, os.path.relpath(home, WS))
    more = re.search(r"\n    test_deps: \[(.*)\]\n", code)
    if more:
        code = code.replace(more[0], "\n").replace("    deps: [\n", "    deps: [\n        " + more[1].strip() + "\n", 1)
    code = re.sub(r"\n    test_caps:.*", "", re.sub(r"\n    caps: \[[^\]]*\]", f"\n    caps: [{caps}]", code, count=1))
    # Without its batches all files belong to it.
    code = re.sub(r"(?s)\n    batches: \[.*?\n    \]", "", code)
    names = []

    def head(title, _):
        names.append(title)
        return f"fn run_{len(names)}() needs {{ {engine}, Tally, {system} }} fails {{ {fails} }} {{"
    for path in sorted(glob.glob(os.path.join(home, "*_tests.blood"))):
        with open(path) as f:
            text = as_functions(f.read(), "Tally.held", head)
        # What only a program may provide is around them.
        text = re.sub(r"(?m)^(    provide \{) jni\.Runtime, std\.sys\.Host, std\.tasks\.PoolTasks,", r"\1", text) if in_app else re.sub(rf"(?m)^(    provide \{{.*?)(?:\b{engine}, |, {engine}\b)", r"\1", text)
        os.remove(os.path.join(folder, os.path.basename(path)))
        with open(os.path.join(folder, os.path.basename(path).replace("_tests.blood", "_runs.blood")), "w") as f:
            f.write(text)
    # What went wrong, of the errors that say it.
    why = 'http.ClientError.Request { method, url, kind } => { std.sys.Stdio.eprintln("note: ${http.ClientError.describe(http.ClientError.Request { method, url, kind })}"); false }, ' if package == "http_android" else ""
    calls = "\n".join(f'        came("{name}", try {{ run_{i}()?; true }} catch {{ WHY_ => false }})'.replace("WHY", why) for i, name in enumerate(names, 1))
    main = PLAIN.replace("PACKAGE", package).replace("ENGINE", engine).replace("SYSTEM", system).replace("CALLS", calls)
    if in_app:
        # As `start` reads it.
        for old, new in (('"ok $name"', '"live: $name"'), ('"FAILED $name"', '"live: FAILED $name"'), ('"  line ', '"note: line '), ('"done"', '"live: done"')):
            main = main.replace(old, new)
    with open(os.path.join(folder, "plain_main.blood"), "w") as f:
        f.write(main)
    with open(os.path.join(folder, "package.blood"), "w") as f:
        f.write(code)
    print(blood("check", os.path.relpath(folder, COPY)).strip())
    return names


def signed_with(options):
    """What `apksigner` is told: the key of --key, or the one for trying things out. A password is never in a command, which others on the machine could read."""
    own = getattr(options, "key", None)
    if not own:
        return ["--ks", key(), "--ks-pass", "pass:android"]
    if not os.path.exists(own):
        fail("there is no " + own)
    if not os.environ.get("ANDROID_KEY_PASSWORD"):
        fail("ANDROID_KEY_PASSWORD does not say the password of " + own)
    return ["--ks", own, "--ks-pass", "env:ANDROID_KEY_PASSWORD", "--key-pass", "env:ANDROID_KEY_PASSWORD", *(["--ks-key-alias", options.key_alias] if options.key_alias else [])]


#: What makes the file for Google's store. Its sum is that of the version that this was tried with.
BUNDLETOOL = ("https://github.com/google/bundletool/releases/download/1.18.1/bundletool-all-1.18.1.jar", "675786493983787ffa11550bdb7c0715679a44e1643f3ff980a529e9c822595c")


def bundletool():
    own = os.environ.get("BUNDLETOOL")
    if own:
        return own
    path = os.path.join(WORK, "bundletool.jar")
    if not os.path.exists(path):
        with urllib.request.urlopen(BUNDLETOOL[0], timeout=60) as answer:
            data = answer.read()
        if hashlib.sha256(data).hexdigest() != BUNDLETOOL[1]:
            fail("what came from " + BUNDLETOOL[0] + " is something else than before")
        os.makedirs(WORK, exist_ok=True)
        with open(path, "wb") as f:
            f.write(data)
    return path


def bundle(work, raw, made, options):
    """The app as Google's store takes it, of the same parts: the store makes an APK of it for each phone."""
    proto, base, how = os.path.join(work, "proto.apk"), os.path.join(work, "base.zip"), os.path.join(work, "bundle.json")
    run(tool("aapt2"), "convert", "--output-format", "proto", "-o", proto, raw)
    with zipfile.ZipFile(proto) as a, zipfile.ZipFile(base, "w", zipfile.ZIP_DEFLATED) as b:
        for n in a.namelist():
            to = "manifest/" + n if n == "AndroidManifest.xml" else "dex/" + n if n.endswith(".dex") and "/" not in n else n if n == "resources.pb" or n.startswith(("res/", "lib/", "assets/")) else "root/" + n
            entry = zipfile.ZipInfo(to, (1981, 1, 1, 1, 1, 2))
            entry.compress_type = zipfile.ZIP_DEFLATED
            b.writestr(entry, a.read(n))
    # As in the APK: the library is mapped from where it lies, also by phones with large pages.
    with open(how, "w") as f:
        json.dump({"optimizations": {"uncompressNativeLibraries": {"enabled": True, "alignment": "PAGE_ALIGNMENT_16K"}}}, f)
    if os.path.exists(made):
        os.remove(made)
    run("java", "-jar", bundletool(), "build-bundle", "--modules=" + base, "--config=" + how, "--output=" + made)
    alias = options.key_alias or first_alias(options.key)
    run("jarsigner", "-keystore", options.key, "-storepass:env", "ANDROID_KEY_PASSWORD", "-keypass:env", "ANDROID_KEY_PASSWORD", made, alias)
    return made


def first_alias(store):
    said = run("keytool", "-list", "-keystore", store, "-storepass:env", "ANDROID_KEY_PASSWORD")
    names = re.findall(r"(?m)^([^,\n]+), .*PrivateKeyEntry", said)
    if len(names) != 1:
        fail("--key-alias has to say which of these: " + ", ".join(names))
    return names[0]


def key():
    path = os.path.expanduser("~/.android/debug.keystore")
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        run("keytool", "-genkeypair", "-keystore", path, "-storepass", "android", "-keypass", "android", "-alias", "androiddebugkey",
            "-dname", "CN=Android Debug,O=Android,C=US", "-keyalg", "RSA", "-keysize", "2048", "-validity", "10000")
    return path


def there_place():
    return there.place() + "/.scratch/android"


class Device:
    """What adb talks to, here or on the machine with Windows. That one's address is only in WINDOWS_SSH."""

    def __init__(self, there):
        self.host = (os.environ.get("WINDOWS_SSH") or fail("WINDOWS_SSH does not say where the machine with Windows is")) if there else None
        # As here: the same checkout, and in that what git ignores.
        self.folder = there_place() if there else None
        # Which of several, as adb itself wants it told.
        self.serial = os.environ.get("ANDROID_SERIAL", "")
        self.take()

    # What this program, or one that it started, has to itself.
    TAKEN = {}

    def take(self):
        """One program at a time, among all checkouts on this machine, until it ends: what installs another app, or presses the button for the
        first screen, takes the one that is tested from the screen."""
        name = ("there" if self.host else "here") + "-" + (self.serial or "only")
        if name in Device.TAKEN or name in os.environ.get(HELD, "").split(" "):
            return
        f = open(os.path.join(turn.folder(), "android-" + re.sub(r"[^A-Za-z0-9-]", "_", name)), "a")
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print("android: another program has the device, waiting for it", file=sys.stderr, flush=True)
            fcntl.flock(f, fcntl.LOCK_EX)
        Device.TAKEN[name] = f
        os.environ[HELD] = (os.environ.get(HELD, "") + " " + name).strip()

    def adb(self, *words, raw=False):
        if self.host:
            command = ["ssh", "-o", "BatchMode=yes", "-o", "LogLevel=ERROR", self.host,
                       # Its server ends with the connection, so each command waits for the device again. It looks for no phones
                       # in the network, or else Windows asks over the whole screen whether it may.
                       'cmd /c "set ADB_MDNS=0&& ' + (f"set ANDROID_SERIAL={self.serial}&& " if self.serial else "") + '%LOCALAPPDATA%\\Android\\Sdk\\platform-tools\\adb.exe wait-for-device ' + " ".join(words) + '"']
        else:
            command = [os.path.join(SDK, "platform-tools", "adb"), *words]
        done = subprocess.run(command, capture_output=True)
        if done.returncode:
            fail("adb " + " ".join(words) + "\n" + (done.stdout + done.stderr).decode(errors="replace"))
        return done.stdout if raw else done.stdout.decode(errors="replace").replace("\r\n", "\n")

    def log(self):
        """The program's own lines, and why it ended if it did. The emulator's graphics write to the same place."""
        lines = self.adb("logcat", "-d", "-v", "brief", "-s", "blood:V", "AndroidRuntime:E", "DEBUG:F", "libc:F", "linker:E").strip().split("\n")
        return "\n".join(line for line in lines if "s_glBind" not in line)

    def push(self, path, to):
        self.adb("push", self.carried(path), to)

    def install(self, apk):
        self.adb("install", "-r", self.carried(apk))

    def carried(self, apk):
        """Where adb finds the file."""
        if self.host:
            folder = self.folder.replace("/", chr(92))
            subprocess.run(["ssh", "-o", "BatchMode=yes", self.host, f'cmd /c "if not exist {folder} mkdir {folder}"'], check=True)
            # The shells on the way there would take a name with spaces apart.
            there_is = self.folder + "/" + os.path.basename(apk).replace(" ", "-")
            subprocess.run(["scp", "-q", "-o", "BatchMode=yes", apk, f"{self.host}:{there_is}"], check=True)
            apk = there_is
        return apk


def start(options, apk, identifier, activity):
    device = Device(options.there)
    device.install(apk)
    device.adb("shell", "am", "force-stop", identifier)
    device.adb("logcat", "-c")
    # Android ends what has not come up in ten seconds, which happens where memory is short. The next time it is faster.
    for _ in range(5):
        said = device.adb("shell", "am", "start", "-W", "-n", identifier + "/" + activity).strip()
        if "Error" in said:
            fail(said)
        if device.log() or device.adb("shell", "pidof " + identifier + " || true").strip():
            break
    if options.test:
        # Two minutes, for a machine that is slow.
        for _ in range(300):
            time.sleep(2)
            log = device.log()
            if "live: done" in log or "beginning of crash" in log or BEHIND in log:
                break
        if BEHIND in log:
            fail("another app came in front of the tests, which then say nothing about ours: run them again\n" + log)
        lines = [line.split("live: ", 1)[1] for line in log.split("\n") if "live: " in line]
        failed = [line for line in lines if line.startswith("FAILED")]
        if failed:
            # What they noted comes before.
            failed = [line.split("): ", 1)[-1] for line in log.split("\n") if "note: " in line or "live: " in line or "ui: " in line]
        if "done" not in lines:
            fail("the tests did not come to their end\n" + log)
        if failed:
            fail("\n".join(failed))
        notes = [line.split("note: ", 1)[1] for line in log.split("\n") if "note: " in line and any(w in line for w in (" pressed, ", " leads to ", ": too wide: ", "note: runs on "))]
        if notes:
            print("\n".join(notes))
        print(f"{len(lines) - 1} held")
        return
    time.sleep(options.log or 2)
    print(device.log(), flush=True)
    if options.picture:
        with open(options.picture, "wb") as f:
            f.write(device.adb("exec-out", "screencap", "-p", raw=True))
        print(options.picture)


def pretend_log():
    """Android's library for its log, with nothing in it: what is tested on the machine that builds never writes there."""
    folder = os.path.join(WORK, "nolog")
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, "none.c"), "w") as f:
        f.write("int blood_no_log;\n")
    subprocess.run(["cc", "-c", "none.c", "-o", "none.o"], cwd=folder, check=True)
    subprocess.run(["ar", "rc", "liblog.a", "none.o"], cwd=folder, check=True)
    os.environ["LIBRARY_PATH"] = folder


def check(options):
    gen = os.path.join(ROOT, "gen")
    print(blood("check", "android/hostgen", cwd=gen).strip())
    print(blood("test", "android/hostgen", cwd=gen).strip())
    # The tests build only what they use, and the programs use the rest.
    sync(places.entries(ROOT, "android") + [os.path.join(ROOT, "scripts", "android", n) for n in ("live", "libraries")], all_there_is=True)
    print(blood("check").strip())
    pretend_log()
    for folder in sorted(glob.glob(os.path.join(COPY, "bindings/android/*")) + [os.path.join(COPY, "hosts/android", n) for n in ("ui", "assets", "notices")]):
        if glob.glob(os.path.join(folder, "*_tests.blood")):
            print(blood("test", os.path.relpath(folder, COPY)).strip())
    # Last, as it changes the copy.
    tests_to_functions("ui_android", None)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(required=True)
    a = commands.add_parser("app")
    a.add_argument("folder")
    for name, default in (("--id", None), ("--label", None), ("--activity", "blood.runtime.BloodActivity"), ("--manifest", None), ("--icon", None), ("--picture", None), ("--name", None), ("--files", None), ("--out", os.path.join(WORK, "out"))):
        a.add_argument(name, default=default)
    a.add_argument("--in", dest="inside", metavar="WORKSPACE")
    a.add_argument("--link", action="append", default=[])
    a.add_argument("--log", type=float)
    a.add_argument("--version")
    a.add_argument("--code", type=int)
    a.add_argument("--key")
    a.add_argument("--key-alias")
    a.add_argument("--store", action="store_true")
    a.add_argument("--run", action="store_true")
    a.add_argument("--dev", action="store_true")
    a.add_argument("--there", action="store_true")
    a.set_defaults(does=app, test=False)
    t = commands.add_parser("test")
    t.add_argument("package", nargs="?")
    t.add_argument("--only")
    t.add_argument("--walk")
    t.add_argument("--there", action="store_true")
    t.set_defaults(does=test)
    commands.add_parser("check").set_defaults(does=check)
    options = parser.parse_args()
    options.does(options)


if __name__ == "__main__":
    main()
