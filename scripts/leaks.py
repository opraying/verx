#!/usr/bin/env python3
"""Runs every live test of the bindings many times over and asks `leaks` what is still there and out of reach.

    scripts/leaks.py [PACKAGE ...]

`blood test` runs the tests inside itself, where `leaks` cannot look. So this writes them as functions of a program,
in a copy of the workspace under .scratch/leaks. Whether an `assert` holds is not asked here: that is for `blood test`.
But one that ends with an error did not do everything, so its leaks were not all looked for.
"""
import glob
import os
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = ROOT + '/.scratch/leaks'
TIMES = 20
PACKAGES = {'foundation': 'Foundation', 'coregraphics': 'CoreGraphics', 'quartzcore': 'QuartzCore', 'metal': 'Metal', 'avfaudio': 'AVFAudio', 'corevideo': 'CoreVideo', 'coremedia': 'CoreMedia', 'avfoundation': 'AVFoundation', 'avkit': 'AVKit', 'security': 'Security', 'servicemanagement': 'ServiceManagement', 'speech': 'Speech', 'usernotifications': 'UserNotifications', 'network': 'Network', 'webkit': 'WebKit', 'appkit': 'AppKit', 'uniformtypeidentifiers': 'UniformTypeIdentifiers', 'corelocation': 'CoreLocation', 'corebluetooth': 'CoreBluetooth', 'localauthentication': 'LocalAuthentication', 'mediaplayer': 'MediaPlayer', 'photos': 'Photos', 'pdfkit': 'PDFKit', 'vision': 'Vision', 'corehaptics': 'CoreHaptics', 'gamecontroller': 'GameController', 'quicklookui': 'QuickLookUI'}
FAILS = 'objc.CocoaError, objc.NoAnswer, objc.SubclassError, std.sys.IoError, std.Malformed'
# Blood 0.0.19 fails with "inconsistent instance input" on a program with all tests of Foundation.
AT_ONCE = 50

MAIN = '''namespace PACKAGE

// By name: what two of these have in common is then one and the same.
bundle AllOfThem = { objc.Runtime, objc.DarwinAutoreleasePool, BUNDLE, objc.MacOs, Saying }

extern service Saying { fn puts(line: std.ffi.CStr) -> i32 = "puts" }

pub fn main() {
    provide { AllOfThem } {
        for turn in 0..TIMESu64 {
CALLS            objc.with_autorelease_pool() { let_go() }
        }
    }
}

/// Windows and layers go away for good only when the run loop goes around.
fn let_go() needs { BUNDLE } {
    let soon = foundation.NsDate.date_with_time_interval_since_now(0.02)
    defer soon.release()
    let here = foundation.NsRunLoop.current_run_loop()
    defer here.release()
    here.get().run_until_date(soon.get())
}
'''.replace('TIMES', str(TIMES))


def as_function(code, bundle, names):
    # What only another system has does not compile here.
    code = re.sub(r'(?ms)^test "(?:[^"\\]|\\.)*" \{\n    provide \{ LiveOn(?!Mac)\w+ \} .*?^\}\n?', '', code)
    def head(m):
        names.append(m[1])
        return f'fn run_{len(names)}(turn: u64) needs {{ {bundle}, objc.AutoreleasePool, objc.Runtime, objc.MacOs }} fails {{ {FAILS} }} {{'
    code = re.sub(r'^test "((?:[^"\\]|\\.)*)" \{', head, code, flags=re.M)
    code = re.sub(r'provide \{ (Live\w*|Values) \} \{', 'if true {', code)
    # A class can be made only once by the same name.
    code = re.sub(r'(Subclass\.new\(|load_with\(|\w\((?="Blood))"(\w+)"', r'\1"\2$turn"', code)
    # In a function an `assert` is a way out, on which everything would have to be released.
    code = re.sub(r'=> assert (.*?)( \}|$)', r'=> { let _ = \1 }\2', code, flags=re.M)
    code = re.sub(r'(^|[{;] ?)(\s*)assert ', r'\1\2let _ = ', code, flags=re.M)
    return code.replace(', std.test.Asserts', '')


def bundle_of(package):
    """The bundle of the package, and those of the packages that only its tests use."""
    manifest = open(f'{ROOT}/bindings/apple/{package}/package.blood').read()
    only = re.search(r'    test_deps: \[\n(.*?)    \]\n', manifest, re.S)
    others = re.findall(r'name: "(\w+)"', only[1]) if only else []
    return ', '.join([f'{p}.{PACKAGES[p]}' for p in others] + [PACKAGES[package]])


def prepare(package):
    folder = f'{WORK}/bindings/apple/{package}'
    names = []
    for path in sorted(glob.glob(folder + '/*_tests.blood')):
        code = as_function(open(path).read(), bundle_of(package), names)
        os.remove(path)
        open(path.replace('_tests.blood', '_runs.blood'), 'w').write(code)
    path = folder + '/package.blood'
    manifest = open(path).read().replace('    deps: [', f'    entry: "{package}.main"\n    deps: [', 1)
    manifest = manifest.replace('    ]\n    test_deps: [\n', '')
    manifest = re.sub(r', exclude: \[[^\]]*\]', '', manifest)
    manifest = manifest.replace('        symbols: [\n', '        symbols: [\n            "puts"\n', 1)
    open(path, 'w').write(re.sub(r'        Batch \{ name: "tests".*\n', '', manifest))
    return names


def run(package, names, first, last):
    calls = ''.join(f'            objc.with_autorelease_pool() {{ try {{ run_{i}(turn)? }} catch {{ _ => {{ let _ = Saying.puts(c"failed: {i}") }} }} }}\n' for i in range(first, last + 1))
    open(f'{WORK}/bindings/apple/{package}/leaks_main.blood', 'w').write(MAIN.replace('PACKAGE', package).replace('BUNDLE', bundle_of(package)).replace('CALLS', calls))
    program = f'{WORK}/{package}-{first}'
    env = dict(os.environ, BLOOD_CALLS='off', PATH=os.path.expanduser('~/.blood/bin:') + os.environ['PATH'])
    built = subprocess.run(['blood', 'build', f'{package}.main', '-o', program], cwd=WORK, env=env, capture_output=True, text=True)
    if built.returncode:
        sys.exit(built.stdout + built.stderr)
    checked = subprocess.run([ROOT + '/scripts/oldest_system.sh', program])
    done = subprocess.run(['leaks', '--atExit', '--', program], env=dict(env, MallocStackLogging='1'), capture_output=True, text=True, errors='replace')
    open(program + '.txt', 'w').write(done.stdout + done.stderr)
    found = re.search(r'(\d+) leaks for (\d+) total', done.stdout)
    if not found:
        sys.exit(f'{package}: leaks said nothing; see {program}.txt')
    print(f'{package}: tests {first} to {last}, {TIMES} times each: {found[0]}', flush=True)
    failed = re.findall(r'(?m)^failed: (\d+)$', done.stdout)
    for i in sorted(set(failed), key=int):
        print(f'  "{names[int(i) - 1]}" ended with an error {failed.count(i)} times')
    return checked.returncode == 0 and found[1] == '0' and not failed


def main():
    for old in ('/bindings', '/std'):
        shutil.rmtree(WORK + old, ignore_errors=True)
    os.makedirs(WORK, exist_ok=True)
    shutil.copytree(ROOT + '/bindings', WORK + '/bindings')
    open(WORK + '/workspace.blood', 'w').write('Workspace { members: ["bindings/apple/*"], %s }\n' % re.search(r'toolchain: "[^"]*"', open(ROOT + '/workspace.blood').read())[0])
    clean = True
    # All of them first: one package is built with the others beside it.
    names = {p: prepare(p) for p in PACKAGES}
    for package in sys.argv[1:] or PACKAGES:
        count = len(names[package])
        for first in range(1, count + 1, AT_ONCE):
            clean = run(package, names[package], first, min(first + AT_ONCE - 1, count)) and clean
    sys.exit(0 if clean else f'Reports with the stacks are in {WORK}.')


main()
