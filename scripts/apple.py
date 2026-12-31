#!/usr/bin/env python3
"""Blood packages on Apple's systems: libraries for several of them, apps, and the live tests in a simulator.

    scripts/apple.py library ENTRY --name NAME [--on ios,tvos,...] [--out DIR]
        NAME.xcframework with a slice for each device and each simulator, for Swift, Objective-C or C to use. Not for macOS.
    scripts/apple.py app ENTRY --name NAME [--on ios] [--id ID] [--info FILE.plist] [--out DIR] [--run] [--picture FILE.png] [--device] [--files DIR]
        NAME.app for a simulator, or for a device, unsigned. ENTRY exports `app_main() -> i32`. With --on macos it is an
        app for this Mac, and ENTRY has a `main`, as in `ui_demo.main`. FILE.plist adds to Info.plist, such as
        what the microphone is for. What is in DIR is laid beside the program, on macOS in Resources.
    scripts/apple.py test [--on ios] [PACKAGE ...]
        The live tests of the bindings, in a simulator. `blood test` runs them on macOS.
    scripts/apple.py test hosts/apple/ui_uikit [--only WORDS] [--build DIR] [--udid UDID]
        Those of the backend of the interface, in an app of their own. With --build only DIR/BloodTests.app is made, for a
        simulator elsewhere: it writes what does not hold and ends with `all done`.

ENTRY is a package of this workspace with `@export` functions. Blood makes static libraries for these systems; the rest is
Xcode's part.
"""
import argparse
import hashlib
import glob
import json
import os
import plistlib
import re
import shutil
import subprocess
import sys

import in_front
from test_program import as_functions

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORKSPACE = ROOT
SCRATCH = ROOT + '/.scratch/apple'


class System:
    def __init__(self, label, oldest, device, simulator, runtime, family, word):
        self.label = label
        # The systems that came out with macOS 15, as in gen/apple/bindgen/bindgen/merge.blood.
        self.oldest = oldest
        self.device = device
        self.simulator = simulator
        self.runtime = runtime
        self.family = family
        self.word = word


SYSTEMS = {
    'macos': System('macOS', '15.0', ('arm64-apple-macos15.0', 'macosx'), None, None, None, 'objc.MacOs'),
    'ios': System('iOS', '18.0', ('arm64-apple-ios18.0', 'iphoneos'), ('arm64-apple-ios18.0-simulator', 'iphonesimulator'), 'iOS', [1, 2], 'objc.Ios'),
    'tvos': System('tvOS', '18.0', ('arm64-apple-tvos18.0', 'appletvos'), ('arm64-apple-tvos18.0-simulator', 'appletvsimulator'), 'tvOS', [3], 'objc.TvOs'),
    # Watches with a 64-bit system start at 26.
    'watchos': System('watchOS', '11.0', ('arm64-apple-watchos26.0', 'watchos'), ('arm64-apple-watchos11.0-simulator', 'watchsimulator'), 'watchOS', [4], 'objc.WatchOs'),
    'visionos': System('visionOS', '2.0', ('arm64-apple-xros2.0', 'xros'), ('arm64-apple-xros2.0-simulator', 'xrsimulator'), 'xrOS', [7], 'objc.VisionOs'),
}


def run(*command, **options):
    done = subprocess.run(command, capture_output=True, text=True, errors='replace', **options)
    if done.returncode:
        sys.exit(f'{" ".join(command[:6])} ...\n{done.stdout}{done.stderr}')
    return done.stdout


# Bindings that no generator writes, so frameworks.tsv does not have them.
BY_HAND = {'Network': ['macos', 'ios', 'tvos', 'watchos', 'visionos']}


def frameworks():
    """The systems of each framework there are bindings for."""
    with open(ROOT + '/gen/apple/frameworks.tsv') as f:
        return {name: on.split(',') for name, on in (line.rstrip('\n').split('\t') for line in f)} | BY_HAND


# Frameworks of C functions that a package of ours calls itself, without bindings.
CALLED = {'IOSurface': ['ios', 'tvos', 'visionos'], 'ImageIO': ['ios', 'tvos', 'watchos', 'visionos']}


def linked_on(system):
    """What a program may need there. What it does not use is left out of it."""
    return [name for name, on in (frameworks() | CALLED).items() if system in on]


def static_library(entry, target, out, header=None, workspace=WORKSPACE, release=False):
    env = dict(os.environ, BLOOD_CALLS='off', PATH=os.path.expanduser('~/.blood/bin:') + os.environ['PATH'])
    command = ['blood', 'build', entry, '--emit', 'staticlib', '--target', target, '-o', out]
    run(*command, *(['--release'] if release else []), *(['--emit-header', header] if header else []), cwd=workspace, env=env)


def simulated_entitlements(identifier, sdk, out):
    """What lets an app have a keychain. A device goes by the signature, a simulator by a section of the program."""
    if 'simulator' not in sdk:
        return []
    with open(out + '.xcent', 'wb') as f:
        plistlib.dump({'application-identifier': identifier}, f)
    return [f'-Wl,-sectcreate,__TEXT,__entitlements,{out}.xcent']


def link(library, sources, system, target, sdk, out, identifier=None):
    linked = [x for name in linked_on(system) for x in ('-framework', name)]
    linked += simulated_entitlements(identifier, sdk, out) if identifier else []
    if sdk == 'iphoneos':
        # The main thread of an iPhone has 1 MB otherwise, and 8 MB everywhere else, also in the simulator.
        linked += ['-Wl,-stack_size,0x800000']
    run('xcrun', '-sdk', sdk, 'clang', '-target', target, '-fobjc-arc', '-Wall', '-Werror', *sources, library, *linked,
        '-lobjc', '-Wl,-dead_strip', '-Wl,-dead_strip_dylibs', '-o', out)
    if os.path.isdir(f'{ROOT}/.scratch/bindgen-ir/{system}'):
        run(ROOT + '/scripts/oldest_system.sh', out)


def library(entry, name, systems, out):
    work = f'{SCRATCH}/{name}'
    shutil.rmtree(work, ignore_errors=True)
    parts = []
    for system in systems:
        s = SYSTEMS[system]
        for target, sdk in filter(None, (s.device, s.simulator)):
            folder = f'{work}/{sdk}'
            os.makedirs(folder + '/include')
            static_library(entry, target, f'{folder}/lib{name}.a', f'{folder}/include/{name}.h')
            links = ''.join(f'  link framework "{f}"\n' for f in linked_on(system))
            with open(folder + '/include/module.modulemap', 'w') as f:
                f.write(f'module {name} {{\n  header "{name}.h"\n{links}  export *\n}}\n')
            parts += ['-library', f'{folder}/lib{name}.a', '-headers', folder + '/include']
            print(f'{name}: {sdk}', flush=True)
    os.makedirs(out, exist_ok=True)
    whole = f'{out}/{name}.xcframework'
    shutil.rmtree(whole, ignore_errors=True)
    run('xcodebuild', '-create-xcframework', *parts, '-output', whole)
    print(whole)


def mac_info(name, identifier):
    return {
        'CFBundleDevelopmentRegion': 'en', 'CFBundleExecutable': name, 'CFBundleIdentifier': identifier, 'CFBundleInfoDictionaryVersion': '6.0',
        'CFBundleName': name, 'CFBundlePackageType': 'APPL', 'CFBundleShortVersionString': '0.1.0', 'CFBundleVersion': '1',
        'LSMinimumSystemVersion': SYSTEMS['macos'].oldest, 'NSHighResolutionCapable': True, 'NSPrincipalClass': 'NSApplication',
        # Without it malloc keeps what was freed: a gigabyte after a few hundred photos, for the 100 MB that are used.
        'LSEnvironment': {'MallocSpaceEfficient': '1'},
    }


def mac_app(options, identifier):
    """An app for this Mac. macOS shows notifications, and asks for the microphone, only for a signed app; signing it
    for this machine alone is enough."""
    work = f'{SCRATCH}/{options.name}-macosx'
    os.makedirs(work, exist_ok=True)
    env = dict(os.environ, BLOOD_CALLS='off', PATH=os.path.expanduser('~/.blood/bin:') + os.environ['PATH'])
    run('blood', 'build', options.entry, *(['--release'] if options.release else []), '-o', work + '/program', cwd=options.workspace, env=env)
    app = f'{options.out}/{options.name}.app'
    shutil.rmtree(app, ignore_errors=True)
    os.makedirs(app + '/Contents/MacOS')
    shutil.copy(work + '/program', f'{app}/Contents/MacOS/{options.name}')
    with open(app + '/Contents/Info.plist', 'wb') as f:
        plistlib.dump({**mac_info(options.name, identifier), **more_info(options)}, f)
    if options.files:
        shutil.copytree(options.files, app + '/Contents/Resources')
    run('codesign', '--force', '--sign', '-', '--timestamp=none', app)
    print(app, flush=True)
    if options.run:
        run('open', '-n', app)


def more_info(options):
    if not options.info:
        return {}
    with open(options.info, 'rb') as f:
        return plistlib.load(f)


def info(name, identifier, system, sdk):
    s = SYSTEMS[system]
    out = {
        'CFBundleDevelopmentRegion': 'en', 'CFBundleExecutable': name, 'CFBundleIdentifier': identifier, 'CFBundleInfoDictionaryVersion': '6.0',
        'CFBundleName': name, 'CFBundlePackageType': 'APPL', 'CFBundleShortVersionString': '0.1.0', 'CFBundleVersion': '1',
        'CFBundleSupportedPlatforms': [{'iphoneos': 'iPhoneOS', 'iphonesimulator': 'iPhoneSimulator', 'appletvos': 'AppleTVOS',
                                        'appletvsimulator': 'AppleTVSimulator', 'xros': 'XROS', 'xrsimulator': 'XRSimulator'}[sdk]],
        'MinimumOSVersion': s.oldest, 'UIDeviceFamily': s.family,
        # Which class answers for a scene, the program says when it is asked.
        'UIApplicationSceneManifest': {'UIApplicationSupportsMultipleScenes': system == 'visionos', 'UISceneConfigurations': {}},
    }
    if system == 'ios':
        # Without this the app gets a small screen with black bars.
        out['UILaunchScreen'] = {}
        # An iPhone shows no more than 60 frames in a second without it.
        out['CADisableMinimumFrameDurationOnPhone'] = True
        out['UISupportedInterfaceOrientations'] = ['UIInterfaceOrientationPortrait', 'UIInterfaceOrientationLandscapeLeft', 'UIInterfaceOrientationLandscapeRight']
        # An iPad shows only an app that turns every way beside another one.
        out['UISupportedInterfaceOrientations~ipad'] = [*out['UISupportedInterfaceOrientations'], 'UIInterfaceOrientationPortraitUpsideDown']
    return out


def bundle(name, identifier, system, sdk, program, out, more={}, files=None):
    app = f'{out}/{name}.app'
    shutil.rmtree(app, ignore_errors=True)
    os.makedirs(app)
    if files:
        shutil.copytree(files, app, dirs_exist_ok=True)
    shutil.copy(program, f'{app}/{name}')
    with open(app + '/Info.plist', 'wb') as f:
        plistlib.dump({**info(name, identifier, system, sdk), **more}, f)
    if 'simulator' in sdk:
        run('codesign', '--force', '--sign', '-', '--timestamp=none', app)
    return app


def sign(app, profile):
    """For the devices in a provisioning profile, with the certificate it names. Xcode makes one for an empty app with the same
    identifier: `xcodebuild -allowProvisioningUpdates`, and it is `embedded.mobileprovision` in what comes out."""
    shutil.copy(profile, app + '/embedded.mobileprovision')
    says = plistlib.loads(subprocess.run(['security', 'cms', '-D', '-i', profile], check=True, capture_output=True).stdout)
    may = app + '.xcent'
    with open(may, 'wb') as f:
        plistlib.dump(says['Entitlements'], f)
    run('codesign', '--force', '--sign', hashlib.sha1(says['DeveloperCertificates'][0]).hexdigest(), '--entitlements', may, '--timestamp=none', app)


def simulator(system, udid=None):
    """A running simulator with that system, started if need be: the one with that `udid`, or else one that runs already."""
    s = SYSTEMS[system]
    devices = json.loads(run('xcrun', 'simctl', 'list', 'devices', 'available', '-j'))['devices']
    found = [d for runtime, all_ in sorted(devices.items(), reverse=True) if f'SimRuntime.{s.runtime}-' in runtime for d in all_]
    if not found:
        sys.exit(f'no simulator with {s.label}: get one with `xcodebuild -downloadPlatform {s.label}`')
    if udid and not any(d['udid'] == udid for d in found):
        sys.exit(f'no simulator with {s.label} is {udid}')
    device = next((d for d in found if (d['udid'] == udid if udid else d['state'] == 'Booted')), found[0])
    if device['state'] != 'Booted':
        # "Invalid argument" now and then, right after another one was started. The second time it works.
        if subprocess.run(['xcrun', 'simctl', 'boot', device['udid']], capture_output=True).returncode:
            subprocess.run(['sleep', '3'])
            run('xcrun', 'simctl', 'boot', device['udid'])
    try:
        run('xcrun', 'simctl', 'bootstatus', device['udid'], timeout=240)
    except subprocess.TimeoutExpired:
        sys.exit(f'the {s.label} simulator is not ready after four minutes')
    if system == 'ios':
        # The keyboard of the Mac counts as one of the device, and then the one on the screen does not come: tests wait for it in vain.
        for domain in ('com.apple.Preferences', 'com.apple.keyboard.preferences'):
            subprocess.run(['xcrun', 'simctl', 'spawn', device['udid'], 'defaults', 'write', domain, 'AutomaticMinimizationEnabled', '-bool', 'NO'], capture_output=True)
    return device['udid']


def app(options):
    identifier = options.id or f'dev.blood.{options.name.lower()}'
    if options.on == 'macos':
        return mac_app(options, identifier)
    s = SYSTEMS[options.on]
    target, sdk = s.device if options.device else s.simulator
    work = f'{SCRATCH}/{options.name}-{sdk}'
    os.makedirs(work, exist_ok=True)
    static_library(options.entry, target, work + '/entry.a', workspace=options.workspace, release=options.release)
    with open(work + '/main.c', 'w') as f:
        f.write('#include <stdint.h>\nextern int32_t app_main(void);\nint main(void) { return app_main(); }\n')
    link(work + '/entry.a', [work + '/main.c'], options.on, target, sdk, work + '/program', identifier)
    made = bundle(options.name, identifier, options.on, sdk, work + '/program', options.out, more_info(options), options.files)
    if options.profile:
        sign(made, options.profile)
    print(made, flush=True)
    if options.device or not (options.run or options.picture):
        return
    device = simulator(options.on, options.udid)
    with in_front.alone(device):
        run('xcrun', 'simctl', 'install', device, made)
        print(run('xcrun', 'simctl', 'launch', '--terminate-running-process', device, identifier).strip(), flush=True)
        if options.picture:
            # Until the app has drawn itself.
            subprocess.run(['sleep', '4'])
            run('xcrun', 'simctl', 'io', device, 'screenshot', options.picture)
            print(options.picture)


# The tests. Blood runs tests on the machine it is on, so for a simulator they become functions of a library.

HOST = '''#import <Foundation/Foundation.h>
extern int32_t blood_test_run(uint64_t);
extern int32_t blood_cdylib_last_trap(void);
extern const char *blood_last_trap_msg(void);

void blood_objc_test_held(uint64_t line, bool ok) { if (!ok) printf("held %llu\\n", line); }

static void run_all(void) {
  setvbuf(stdout, NULL, _IOLBF, 0);
  for (uint64_t i = 1; i <= COUNT; i++) {
    printf("begin %llu\\n", i);
    int32_t r = blood_test_run(i);
    printf("end %llu %s\\n", i, r == 7 ? "ok" : r == 1 ? "failed with an error" : r == 2 ? "waited in vain for an answer" : blood_last_trap_msg());
  }
  printf("all done\\n");
  exit(0);
}
'''
PLAIN_HOST = HOST + '''
int main(void) { @autoreleasepool { run_all(); } }
'''
APP_HOST = '''#import <UIKit/UIKit.h>
''' + HOST + '''
@interface TestScene : UIResponder <UIWindowSceneDelegate>
@end
@implementation TestScene
- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session options:(UISceneConnectionOptions *)options {
  // Not with the main queue, which would then stand still while a test waits.
  [NSTimer scheduledTimerWithTimeInterval:0.5 repeats:NO block:^(NSTimer *t) { run_all(); }];
}
@end
@interface TestApp : UIResponder <UIApplicationDelegate>
@end
@implementation TestApp
- (UISceneConfiguration *)application:(UIApplication *)app configurationForConnectingSceneSession:(UISceneSession *)session options:(UISceneConnectionOptions *)options {
  UISceneConfiguration *c = [UISceneConfiguration configurationWithName:nil sessionRole:session.role];
  c.delegateClass = TestScene.class;
  return c;
}
@end
int main(int argc, char **argv) { @autoreleasepool { return UIApplicationMain(argc, argv, nil, NSStringFromClass(TestApp.class)); } }
'''
FAILS = 'objc.CocoaError, objc.NoAnswer, objc.SubclassError, std.sys.IoError, std.Malformed'
# Blood 0.0.19 fails with "inconsistent instance input" on a program with all tests of Foundation.
AT_ONCE = 60


def functions(code, needs, names, path):
    def head(name, body):
        only = re.search(r'provide \{ Live(On|Not)(\w+) \}', body)
        names.append((name, path, only.groups() if only else None))
        return f'fn run_{len(names)}() needs {{ {needs} }} fails {{ {FAILS} }} {{'
    return re.sub(r'provide \{ (Live\w*|Values) \} \{', 'if true {', as_functions(code, 'objc.Objects.held', head))


def with_tests_own(package, framework, known):
    """The package's bundle, and those of the packages that only its tests use."""
    with open(f'{WORKSPACE}/bindings/apple/{package}/package.blood') as f:
        only = re.search(r'    test_deps: \[\n(.*?)    \]\n', f.read(), re.S)
    others = re.findall(r'name: "(\w+)"', only[1]) if only else []
    return ', '.join([f'{p}.{known[p]}' for p in others] + [framework])


def test(system, packages):
    s = SYSTEMS[system]
    target, sdk = s.simulator
    known = {name.lower(): name for name, on in frameworks().items() if system in on}
    word = s.word.split('.')[1]
    device = None
    clean = True
    for package in packages or known:
        framework = known.get(package) or sys.exit(f'{package} is not on {s.label}')
        bundles = with_tests_own(package, framework, known)
        work = f'{SCRATCH}/tests-{system}'
        for old in ('/bindings', '/std'):
            shutil.rmtree(work + old, ignore_errors=True)
        os.makedirs(work, exist_ok=True)
        shutil.copytree(WORKSPACE + '/bindings/apple', work + '/bindings/apple')
        with open(work + '/workspace.blood', 'w') as f:
            f.write('Workspace { members: ["bindings/apple/*"], %s }\n' % re.search(r'toolchain: "[^"]*"', open(ROOT + '/workspace.blood').read())[0])
        folder = f'{work}/bindings/apple/{package}'
        path = work + '/bindings/apple/bloodobjc/object.blood'
        with open(path) as f:
            code = f.read()
        with open(path, 'w') as f:
            f.write(code.replace('pub extern service Objects {', 'pub extern service Objects {\n    fn held(line: u64, ok: bool) = "blood_objc_test_held"', 1))
        names = []
        texts = {}
        for path in sorted(glob.glob(folder + '/*_tests.blood')):
            with open(path) as f:
                texts[path] = functions(f.read(), f'{bundles}, objc.AutoreleasePool, objc.Runtime, {s.word}', names, os.path.basename(path))
        # What needs another system does not even compile, or link.
        ours = [i for i, (_, _, only) in enumerate(names, 1) if not only or (only[0] == 'On') == (only[1] == word)]
        for path, code in texts.items():
            os.remove(path)
            for i in set(range(1, len(names) + 1)) - set(ours):
                code = re.sub(rf'(?ms)^fn run_{i}\(.*?^}}\n?', '', code)
            with open(path.replace('_tests.blood', '_runs.blood'), 'w') as f:
                f.write(code)
        path = folder + '/package.blood'
        with open(path) as f:
            code = f.read()
        code = re.sub(r', exclude: \[[^\]]*\]', '', re.sub(r'        Batch \{ name: "tests".*\n', '', code))
        code = code.replace('    ]\n    test_deps: [\n', '')
        with open(path, 'w') as f:
            f.write(code.replace('        symbols: [\n', '        symbols: [\n            "blood_test_run"\n', 1))
        device = device or simulator(system)
        bad = []
        for first in range(0, len(ours), AT_ONCE):
            bad += run_some(package, bundles, s, system, work, device, names, ours[first:first + AT_ONCE])
        for i, why in bad:
            print(f'  {names[i - 1][1]}: "{names[i - 1][0]}": {why}')
        print(f'{package} on {s.label}: {len(ours) - len({i for i, _ in bad})} of {len(ours)} pass, {len(names) - len(ours)} are for other systems', flush=True)
        clean = clean and not bad
    sys.exit(0 if clean else 1)


def heard(command):
    """What it says, for five minutes at most."""
    try:
        said = subprocess.run(command, capture_output=True, text=True, errors='replace', timeout=300).stdout
    except subprocess.TimeoutExpired as e:
        said = (e.stdout or b'').decode(errors='replace')
    return said.replace('\r', '')


def in_the_app(device, made):
    """Installs the app with the tests and hears it to its end, with nobody else in front of it."""
    with in_front.alone(device):
        run('xcrun', 'simctl', 'install', device, made)
        return heard(['xcrun', 'simctl', 'launch', '--console-pty', '--terminate-running-process', device, 'dev.blood.tests'])


def run_some(package, bundles, s, system, work, device, names, some):
    target, sdk = s.simulator
    calls = ''.join(f'                {n} => try {{ run_{i}()?; 7 }} catch {{ objc.NoAnswer {{ .. }} => 2, _ => 1 }}\n' for n, i in enumerate(some, 1))
    with open(f'{work}/bindings/apple/{package}/tests_main.blood', 'w') as f:
        f.write(f'''namespace {package}

bundle AllOfThem = {{ objc.Runtime, objc.DarwinAutoreleasePool, {bundles}, {s.word} }}

@export("blood_test_run")
pub fn blood_test_run(i: u64) -> i32 {{
    provide {{ AllOfThem }} {{
        objc.with_autorelease_pool() {{
            match i {{
{calls}                _ => 1
            }}
        }}
    }}
}}
''')
    static_library(package, target, work + '/tests.a', workspace=work)
    # Notifications are for apps only, and so are the processes that web pages run in. On a watch there is no UIKit app to be.
    needs_app = package in ('uikit', 'usernotifications', 'webkit') and system != 'watchos'
    with open(work + '/host.m', 'w') as f:
        f.write((APP_HOST if needs_app else PLAIN_HOST).replace('COUNT', str(len(some))))
    link(work + '/tests.a', [work + '/host.m'], system, target, sdk, work + '/program', 'dev.blood.tests' if needs_app else None)
    if needs_app:
        made = bundle('BloodTests', 'dev.blood.tests', system, sdk, work + '/program', work)
        said = in_the_app(device, made)
    else:
        said = heard(['xcrun', 'simctl', 'spawn', device, work + '/program'])
    with open(work + '/said.txt', 'w') as f:
        f.write(said)
    bad = []
    at = 0
    for line in said.splitlines():
        if m := re.fullmatch(r'begin (\d+)', line):
            at = int(m[1])
        elif m := re.fullmatch(r'held (\d+)', line):
            bad.append((some[at - 1], f'the assert in line {m[1]} does not hold'))
        elif (m := re.fullmatch(r'end (\d+) (.*)', line)) and m[2] != 'ok':
            bad.append((some[int(m[1]) - 1], m[2]))
    if 'all done' not in said:
        bad.append((some[max(at, 1) - 1], f'the program ended here, see {work}/said.txt'))
    return bad


# The tests of `ui_uikit` need the window of an app and the loop of its thread. They start as every app of it does, and one
# program does them all.
PAGE = '''namespace ui_uikit

service Tally {
    fn begin(name: str)
    fn held(line: u64, ok: bool)
    fn close(all: u64)
}

struct Score { bad: u64 = 0, now: bool = false }

fn no_score() -> std.sync.Mutex<Score> { std.sync.Mutex.new(Score {}) }

/// Writes what does not hold.
layer Count: Tally needs { std.sys.Stdio } {
    let bad: std.sync.Mutex<Score> = no_score()
    fn begin(name: str) {
        std.sys.Stdio.eprintln("begin $name")
        bad.with(|mut b: Score| -> () { b.now = false })
    }
    fn held(line: u64, ok: bool) {
        if ok { return }
        std.sys.Stdio.eprintln("  line $line does not hold")
        bad.with(|mut b: Score| -> () { if !b.now { b.bad += 1 }
            b.now = true })
    }
    fn close(all: u64) {
        let n = bad.with(|mut b: Score| -> u64 { b.bad })
        std.sys.Stdio.eprintln("all done: ${all - n} of $all hold")
    }
}

extern service Leave { fn leave(code: i32) = "exit" }

fn run_all() needs { Kit, photo_panel_uikit.Parts, ui_pictures.Errands, std.Unsafe, std.sys.Stdio, std.tasks.Tasks, WakeSys, bell.Ringing, webgpu_bgpu.Engine, webgpu.Gpu } {
    provide { Count } {
CALLS
        Tally.close(COUNT)
    }
}

/// What `app_opens` in `main.c` calls. A function in C, for only such a one may have the GPU itself: see `start_opens`.
@c_fn("tests_open")
fn opens(_this: Option<std.ffi.Ptr<u8>>, _name: Option<std.ffi.Ptr<u8>>, _window: Option<std.ffi.Ptr<u8>>) {
    provide { std.Unsafe, Kit, std.sys.Host, std.tasks.PoolTasks, WakeSys, bell.Ringing, Leave } { provide { std.Log.Null, webgpu_bgpu.Kit, photo_panel_uikit.Parts, ui_pictures.Errands } { provide { webgpu_bgpu.Native } {
        run_all()
        Leave.leave(0)
    } } }
}

@export("app_main")
pub fn app_main() -> i32 { provide { std.Unsafe, Kit, objc.ClassRuntime, Entry } { start_opens() } }
'''


# Where a check or a bound in the code itself does not hold, Blood goes back to whoever called from C and says nothing. That is here, and else the
# app would stay as it is until the time is up.
TESTS_MAIN = '''#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
extern int32_t app_main(void);
extern void tests_open(void *, void *, void *);
void app_opens(void *self, void *name, void *window) {
    tests_open(self, name, window);
    fprintf(stderr, "STOPPED\\n");
    exit(3);
}
int main(void) { return app_main(); }
'''
STOPPED = 'STOPPED: a check or a bound in the code that this test calls does not hold; what comes after it did not run'


def where_it_stopped(device):
    """Runs the app again in the debugger, up to where Blood gives up, for it does not say where that was. Empty if that cannot be found out."""
    if 'enabled' not in subprocess.run(['DevToolsSecurity', '-status'], capture_output=True, text=True).stdout:
        return ''
    with in_front.alone(device):
        said = subprocess.run(['xcrun', 'simctl', 'launch', '--wait-for-debugger', '--terminate-running-process', device, 'dev.blood.tests'],
                              capture_output=True, text=True).stdout
        if not (pid := re.search(r': (\d+)', said)):
            return ''
        stops = 'assertion_failed|bounds|bounds_check|division_by_zero|integer_overflow|shift_out_of_bounds|utf8_boundary|requires_violation|ensures_violation|arena_out_of_memory'
        try:
            seen = subprocess.run(['xcrun', 'lldb', '-b', '-p', pid[1], '-o', f'breakpoint set -r ^__blood_trap_({stops})$', '-o', 'continue', '-o', 'bt 16', '-o', 'kill'],
                                  capture_output=True, text=True, errors='replace', timeout=300, stdin=subprocess.DEVNULL).stdout
        except subprocess.TimeoutExpired:
            return ''
        finally:
            subprocess.run(['xcrun', 'simctl', 'terminate', device, 'dev.blood.tests'], capture_output=True)
    # blood$PACKAGE.NAME_HASH$HASH + 44
    seen = seen[seen.rfind('stop reason = breakpoint'):]
    calls = re.findall(r'frame #\d+: 0x\w+ \w+`(?:blood\$)?(.+?)(?:_[0-9a-f]{16,})?(?:\$[0-9a-f]+)?(?: \+ \d+)?$', seen, re.M)
    calls = [c for c in calls if not c.startswith('__blood_trap')]
    return ''.join(f'  in {c}\n' for c in calls[:next((i for i, c in enumerate(calls) if re.search(r'\.run_(\d+|all)$', c)), 16)])


def helpers_that_count(pages):
    """What helps a test may say too what has to hold. Such a function needs `Tally`, and so does whoever calls it."""
    whole = re.compile(r'(?ms)^fn (\w+)[^\n]*\{\n.*?^\}')
    bodies = {m[1]: m[0] for code in pages.values() for m in whole.finditer(code) if not re.match(r'run_\d', m[1])}
    count = {name for name, body in bodies.items() if 'Tally.held' in body}
    while True:
        more = {name for name, body in bodies.items() if name not in count and any(re.search(rf'(?<![\w.]){c}\(', body) for c in count)}
        if not more:
            break
        count |= more
    named = '|'.join(sorted(count)) or '(?!)'
    return {path: re.sub(rf'(?m)^(fn (?:{named})\b.* needs \{{ )', r'\1Tally, ', code) for path, code in pages.items()}


def ui_tests(package, only, build, udid=None):
    """The tests of a package of `ui` as an app. The workspace is ours but for that package, whose tests become functions."""
    s = SYSTEMS['ios']
    target, sdk = s.simulator
    name = os.path.basename(package)
    work = f'{SCRATCH}/tests-{name}'
    shutil.rmtree(work + '/ws', ignore_errors=True)
    os.makedirs(work + '/ws')
    for part in ('workspace.blood', 'package.lock'):
        shutil.copy(f'{WORKSPACE}/{part}', f'{work}/ws/{part}')
    # Only the folders with packages: the generators, the worktrees and git lie beside them.
    with open(WORKSPACE + '/workspace.blood') as f:
        members = re.search(r'members: \[([^\]]*)\]', f.read())[1]
    for part in sorted({m.split('/')[0] for m in re.findall(r'"([^"]+)"', members)}):
        shutil.copytree(f'{WORKSPACE}/{part}', f'{work}/ws/{part}', ignore=shutil.ignore_patterns('.blood', '.zed', 'target'))
    folder = f'{work}/ws/{package}'
    names, pages = [], {}

    def head(title, _):
        names.append((title, os.path.basename(path)))
        return f'fn run_{len(names)}() needs {{ Kit, photo_panel_uikit.Parts, ui_pictures.Errands, std.Unsafe, std.sys.Stdio, std.tasks.Tasks, WakeSys, bell.Ringing, Tally, webgpu_bgpu.Engine, webgpu.Gpu }} {{'
    for path in sorted(glob.glob(folder + '/*_tests.blood')):
        with open(path) as f:
            code = as_functions(f.read(), 'Tally.held', head)
        # A function gets these from its caller.
        code = re.sub(r'provide \{ [^}]*std\.sys\.Host \} \{', 'if true {', code).replace('provide { photo_panel_uikit.Parts } {', 'if true {')
        # Only the root may let anything call C: `app_main` above does.
        code = code.replace('webgpu_bgpu.Kit, ', '').replace('webgpu_bgpu.Native, ', '').replace('std.sys.Random.Live, ', '')
        os.remove(path)
        pages[path.replace('_tests.blood', '_runs.blood')] = code
    for path, code in helpers_that_count(pages).items():
        with open(path, 'w') as f:
            f.write(code)
    chosen = [i for i, (title, file) in enumerate(names, 1) if not only or only in title or only in file]
    if not chosen:
        sys.exit(f'no test of {package} has "{only}" in its name')
    calls = '\n'.join(f'        Tally.begin("{names[i - 1][1]}: {names[i - 1][0]}")\n        run_{i}()' for i in chosen)
    with open(folder + '/tests_main.blood', 'w') as f:
        f.write(PAGE.replace('CALLS', calls).replace('COUNT', str(len(chosen))))
    with open(folder + '/package.blood') as f:
        code = f.read()
    code = re.sub(r', exclude: \[[^\]]*\]', '', re.sub(r'        Batch \{ name: "tests".*\n', '', code))
    more = re.search(r'    test_deps: \[(.*)\]\n', code)
    code = code.replace(more[0], '').replace('    deps: [\n', '    deps: [\n' + ''.join(f'        {d}\n' for d in re.findall(r'Dep \{.*?\}', more[1])), 1)
    with open(folder + '/package.blood', 'w') as f:
        f.write(code.replace('        symbols: [\n', '        symbols: [\n            "app_main"\n            "exit"\n            "tests_open"\n', 1))
    static_library(package + '/', target, work + '/entry.a', workspace=work + '/ws')
    with open(work + '/main.c', 'w') as f:
        f.write(TESTS_MAIN)
    link(work + '/entry.a', [work + '/main.c'], 'ios', target, sdk, work + '/program', 'dev.blood.tests')
    made = bundle('BloodTests', 'dev.blood.tests', 'ios', sdk, work + '/program', os.path.abspath(build) if build else work)
    if build:
        print(made)
        return
    device = simulator('ios', udid)
    said = in_the_app(device, made)
    stopped = re.search(r'(?m)^STOPPED$', said)
    print(said.replace('STOPPED\n', STOPPED + '\n') if stopped else said, end='')
    if stopped:
        print(where_it_stopped(device), end='')
    sys.exit(0 if f'all done: {len(chosen)} of' in said else 1)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest='command', required=True)
    p = commands.add_parser('library')
    p.add_argument('entry')
    p.add_argument('--name', required=True)
    p.add_argument('--on', default='ios')
    p.add_argument('--out', default=SCRATCH)
    p = commands.add_parser('app')
    p.add_argument('entry')
    p.add_argument('--name', required=True)
    p.add_argument('--on', default='ios', choices=['macos', 'ios', 'tvos', 'visionos'])
    p.add_argument('--id')
    p.add_argument('--info')
    p.add_argument('--out', default=SCRATCH)
    p.add_argument('--run', action='store_true')
    p.add_argument('--picture')
    p.add_argument('--device', action='store_true', help='for a real device, unsigned without --profile')
    p.add_argument('--profile', help='with --device: the provisioning profile to sign with')
    p.add_argument('--release', action='store_true')
    p.add_argument('--files', metavar='DIR')
    p.add_argument('--in', dest='workspace', default=WORKSPACE, metavar='DIR', help='the workspace that the entry is in, if not this one')
    p.add_argument('--udid', help='of --run and --picture: this simulator, such as an iPad')
    p = commands.add_parser('test')
    p.add_argument('--udid', help='of the tests of `ui_uikit`: in this simulator, such as an iPad')
    p.add_argument('--on', default='ios', choices=['ios', 'tvos', 'watchos', 'visionos'])
    p.add_argument('--only', help='of the tests of `ui_uikit`: those with this in the name')
    p.add_argument('--build', metavar='DIR', help='of the tests of `ui_uikit`: do not run them')
    p.add_argument('packages', nargs='*')
    options = parser.parse_args()
    if options.command == 'library':
        systems = options.on.split(',')
        for system in systems:
            if system not in SYSTEMS:
                parser.error(f'no such system: {system}')
            if system == 'macos':
                parser.error('for macOS Blood makes programs, but no static library of a package that names frameworks to link')
        library(options.entry, options.name, systems, os.path.abspath(options.out))
    elif options.command == 'app':
        options.out = os.path.abspath(options.out)
        if options.on == 'macos' and (options.picture or options.device):
            parser.error('--picture and --device are for the other systems')
        if options.profile and not options.device:
            parser.error('--profile is for --device')
        app(options)
    elif options.packages[:1] == ['hosts/apple/ui_uikit']:
        ui_tests(options.packages[0], options.only, options.build, options.udid)
    else:
        test(options.on, options.packages)


if __name__ == '__main__':
    main()
