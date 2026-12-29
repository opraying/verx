#!/usr/bin/env python3
"""Makes an app and the guests in it: which code becomes Wasm and which stays in the app, and whether they fit together.

    scripts/pack.py guest APP                     # only the guests, checked against the app: what an update over the air needs
    scripts/pack.py guest APP --for FILE.ops      # also against versions that were shipped before; can be given several times
    scripts/pack.py build APP                     # the guests, and the app with them in it
    scripts/pack.py build APP --on ios --release --device --profile FILE.mobileprovision
    scripts/pack.py build APP --on linux          # on Linux, for machines like it: NAME-linux-x64.tar.gz
    scripts/pack.py build APP --on windows        # on Windows: NAME-windows-x64.zip
    scripts/pack.py build APP --on android --release   # on a Mac: NAME.apk; with --run it is installed and started, with --run --there on the machine that WINDOWS_SSH names
    scripts/pack.py test                          # small apps with every mistake that this is to find, in a workspace of their own

APP is a folder with a file app.json:

    {
      "host": "notes_native.main",                the program
      "check": "notes_native.check.main",         a few lines with guest_check, see guest/check
      "guests": { "notes.wasm": "notes_guest" },  file in the app, and the package it is made of
      "on": "program"                             program (a plain one), macos, ios, tvos, visionos, linux, windows or android; --on is stronger
    }

and if wanted "name", "id" and "info" (an Info.plist), as scripts/apple.py takes them, and "needs": operations that a guest has to have though it asks whether they are there. Everything lands in .scratch/pack/NAME: the guests in files/, the app beside it,
and NAME.ops, which says what this app has for guests: keep it with each version that is shipped.

From a Mac the Linux of another machine makes the app for Linux, with there.py: scripts/there.py linux --get .scratch/pack/NAME scripts/pack.py build APP --on linux.
In the archive are bin/NAME, share/NAME/ with the guests and other files (guest_host.installed finds them there), and with an "id" share/applications/ID.desktop. It
runs from wherever it is unpacked.

The same for Windows: scripts/there.py windows --get .scratch/pack/NAME python scripts/pack.py build APP --on windows. In that archive everything lies beside NAME.exe: the guests, what
--with names, and the parts of Microsoft's C++ runtime that the program needs and Windows does not have.

For Android app.json has "android" besides, or in place of, "host": the folder, seen from app.json, of a package that exports app_main, as scripts/android.py takes it. Packages for Android belong to
no workspace of other systems, so the name of one would not do. The guests go into the app as assets, where guest_android.installed finds them. It is signed with the key for debugging.

What becomes Wasm is what the package of a guest reaches. Everything else is the app's, behind services that cross (crossing.Crosses). docs/GUEST_INTERPRETER.md, "To pack an app".
"""
import argparse
import concurrent.futures
import contextlib
import glob
import gzip
import io
import json
import os
import platform
import re
import shlex
import shutil
import struct
import subprocess
import sys
import tarfile
import tempfile
import zipfile

import guest_pack

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = ROOT + '/.scratch/pack'
APPLE = ('macos', 'ios', 'tvos', 'visionos')
SYSTEMS = ('program',) + APPLE + ('linux', 'windows', 'android')
#: Where this runs, and what a program is called there.
LINUX, WINDOWS = sys.platform == 'linux', sys.platform == 'win32'
EXE = '.exe' if WINDOWS else ''
#: As Blood calls them.
ARCHES = {'x86_64': 'x64', 'amd64': 'x64', 'aarch64': 'arm64', 'arm64': 'arm64'}
KEYS = {'host': str, 'android': str, 'check': str, 'guests': dict, 'on': str, 'name': str, 'id': str, 'info': str, 'needs': list}


class Wrong(Exception):
    """Something for whoever wrote the app to put right."""


def blood_program():
    path = os.environ.get('BLOOD') or shutil.which('blood') or os.path.expanduser('~/.blood/bin/blood')
    if not os.path.exists(path):
        raise Wrong('there is no Blood: neither in PATH nor in ~/.blood/bin')
    return path


def linker():
    """Blood writes for the linker of its own LLVM, and an older one may not read that: 23 on a Mac and on Windows, and on Linux the one of the system that it loads, 20."""
    least = 20 if LINUX else 23
    if os.environ.get('BLOOD_WASM_LD'):
        tried = [os.environ['BLOOD_WASM_LD']]
    elif LINUX:
        tried = [shutil.which(n) for n in ['wasm-ld'] + [f'wasm-ld-{n}' for n in range(least, least + 8)]]
    elif WINDOWS:
        tried = [shutil.which('wasm-ld'), installed_llvm('wasm-ld')]
    else:
        tried = ['/opt/homebrew/opt/lld@23/bin/wasm-ld', shutil.which('wasm-ld')]
    said = []
    for path in filter(None, tried):
        try:
            version = subprocess.run([path, '--version'], capture_output=True, text=True).stdout.strip()
        except OSError:
            said.append(f'{path} does not start')
            continue
        found = re.search(r'LLD (\d+)', version)
        if found and int(found[1]) >= least:
            return path
        said.append(f'{path} is {version or "something else"}')
    get = 'sudo apt install lld-20' if LINUX else 'winget install LLVM.LLVM' if WINDOWS else 'brew install lld'
    raise Wrong(f'guests need wasm-ld {least} or newer, for example from "{get}"; BLOOD_WASM_LD says where it is' + ''.join(f'\n  {x}' for x in said))


def installed_llvm(name):
    """Where the installer of LLVM puts it on Windows, which does not change PATH."""
    path = os.path.join(os.environ.get('ProgramFiles', 'C:\\Program Files'), 'LLVM', 'bin', name + '.exe')
    return path if os.path.exists(path) else None


def compiler():
    """The clang for the C in an app for Linux or Windows, and in guests. One before 19 knows no preserve_none, and then guest/vm/kernel.c leaves out the fast loop without a word.
    That of llvm-mingw makes no Wasm."""
    names = ['clang'] + [f'clang-{n}' for n in range(19, 28)]
    tried = [os.environ['BLOOD_CC']] if os.environ.get('BLOOD_CC') else [shutil.which(n) for n in names] + ([installed_llvm('clang')] if WINDOWS else [])
    said = []
    for path in filter(None, tried):
        try:
            done = subprocess.run([path, '-E', '-P', '-x', 'c', '-'], input='__has_attribute(preserve_none)', capture_output=True, text=True)
            targets = subprocess.run([path, '--print-targets'], capture_output=True, text=True).stdout
        except OSError:
            said.append(f'{path} does not start')
            continue
        if done.stdout.strip() in ('', '0', '__has_attribute(preserve_none)') or done.returncode:
            said.append(f'{path} is older')
        elif 'wasm32' not in targets:
            said.append(f'{path} makes no Wasm')
        else:
            return path
    get = 'winget install LLVM.LLVM' if WINDOWS else 'sudo apt install clang-20'
    raise Wrong(f'an app with guests needs clang 19 or newer, for example from "{get}": with an older one guests run on the slow loop. BLOOD_CC says where it is' + ''.join(f'\n  {x}' for x in said))


def with_compiler():
    """What Blood has to know to build C. On a Mac it finds that itself."""
    return {'BLOOD_CC': compiler()} if LINUX or WINDOWS else {}


class Packages:
    """What Blood knows of the packages of a workspace, asked for when it is needed."""

    def __init__(self, workspace):
        self.workspace = workspace
        self.known = {}

    def info(self, name):
        if name not in self.known:
            done = subprocess.run([blood_program(), 'pkg', 'info', '--json', name], cwd=self.workspace, capture_output=True, text=True)
            try:
                self.known[name] = json.loads(done.stdout)
            except ValueError:
                raise Wrong(f'Blood knows no package {name}:\n{(done.stdout + done.stderr).strip()}')
            if not self.known[name].get('ok'):
                raise Wrong(f'Blood knows no package {name}:\n{done.stdout.strip()}')
        return self.known[name]

    def ways(self, name):
        """All packages that this one leads to, each with the shortest way there. Itself first."""
        ways, now = {name: [name]}, [name]
        with concurrent.futures.ThreadPoolExecutor(8) as pool:
            while now:
                after = []
                for of, info in zip(now, pool.map(self.info, now)):
                    for d in info['deps']:
                        if d not in ways:
                            ways[d] = ways[of] + [d]
                            after.append(d)
                now = after
        return ways

    def folder(self, name):
        i = self.info(name)
        if i['source']['kind'] == 'workspace':
            return os.path.realpath(os.path.join(self.workspace, i['source']['path']))
        return os.path.realpath(os.path.join(i['cache_path'], i.get('src', '.'))) if i.get('cache_path') else None

    def sources(self, name):
        folder = self.folder(name)
        for path in glob.glob(glob.escape(folder) + '/**/*.blood', recursive=True) if folder else []:
            with open(path, errors='replace') as f:
                yield path, f.read()

    def services(self, name):
        """Those of a package that can be on the other side of a line."""
        found = set()
        for _, text in self.sources(name):
            found.update(re.findall(r'@derive\([^)]*\bCrosses\b[^)]*\)\s*pub (?:shareable )?service (\w+)', text))
            # Written by hand, as crossing.Offers.
            found.update(re.findall(r'(?m)^pub layer (\w+)\.Far\b', text))
        return sorted(f'{name}.{s}' for s in found)


def arrows(way):
    return ' -> '.join(way)


def instead(packages, name):
    """What a guest does in place of a package that is only for the app: the services that it stands behind."""
    there = [s for d in [name] + packages.info(name)['deps'] for s in packages.services(d)]
    if there:
        far = ', '.join(s + '.Far' for s in there)
        return f'It is for the app itself. In a guest, provide {far} instead, and let the app answer.'
    return 'It is for the app itself. Put what the guest wants of it into a service with @derive(crossing.Crosses), provide its layer Far in the guest, and let the app answer.'


def only_native(packages, package, said):
    """Which packages kept a guest from becoming Wasm, from what the compiler and the linker said; none if it was something else."""
    ways = packages.ways(package)
    out = []
    folders = {packages.folder(p): p for p in ways if packages.folder(p)}
    for path in sorted(set(re.findall(r'(?m)^((?:[A-Za-z]:)?[\\/].*?): clang exited', said))):
        real = os.path.realpath(path)
        owner = max((f for f in folders if real.startswith(f + os.sep)), key=len, default=None)
        if owner:
            p = folders[owner]
            out.append(f'{package} cannot become Wasm: {p} has C in it that is not for Wasm ({os.path.relpath(real, owner).replace(os.sep, "/")}).\n  {arrows(ways[p])}\n  {instead(packages, p)}')
    missing = sorted(set(re.findall(r'undefined symbol: (\S+)', said)))
    if missing:
        of, system = {}, []
        texts = {p: '\n'.join(t for _, t in packages.sources(p)) for p in ways}
        for symbol in missing:
            p = next((p for p, t in texts.items() if f'= "{symbol}"' in t), None)
            if p:
                of.setdefault(p, []).append(symbol)
            else:
                system.append(symbol)
        for p, symbols in of.items():
            out.append(f'{package} cannot become Wasm: {p} calls {", ".join(symbols)}, which no guest has.\n  {arrows(ways[p])}\n  {instead(packages, p)}')
        if system:
            out.append(f'{package} cannot become Wasm: it asks the system for {", ".join(system)}, and a guest has no system. That comes from a layer like std.sys.Host or std.tasks.PoolTasks: '
                       'provide in the guest a service of the app in its place.')
    return out


def asked_for(packages, package, said):
    """A service that nobody provides: Blood says which. Here whether it can come from the app."""
    out = []
    for name in sorted(set(re.findall(r'this call needs .([\w.]+).,', said))):
        if name in packages.services(name.rsplit('.', 1)[0]):
            out.append(f'The app can answer {name}: provide {name}.Far in {package}, and name {name}.ops() in guest_needs.')
    return out


#: Starts another program with some words more, and the rest of the line as it is.
STARTS = r'''#include <windows.h>
static const wchar_t before[] = { %s, 0 };
int main(void) {
    const wchar_t *rest = GetCommandLineW();
    int quoted = 0;
    while (*rest && (quoted || (*rest != ' ' && *rest != '\t'))) quoted ^= *rest++ == '"';
    size_t a = lstrlenW(before), b = lstrlenW(rest);
    wchar_t *line = HeapAlloc(GetProcessHeap(), 0, (a + b + 1) * sizeof *line);
    if (!line) return 126;
    lstrcpyW(line, before);
    lstrcpyW(line + a, rest);
    STARTUPINFOW how = { sizeof how };
    PROCESS_INFORMATION it;
    if (!CreateProcessW(0, line, 0, 0, TRUE, 0, 0, 0, &how, &it)) return 127;
    WaitForSingleObject(it.hProcess, INFINITE);
    DWORD code = 125;
    GetExitCodeProcess(it.hProcess, &code);
    return (int)code;
}
'''


def linker_for(allowed, folder):
    """A linker that lets these functions be missing, which the host has. Any other one is an error."""
    os.makedirs(folder, exist_ok=True)
    names, path = folder + '/host.names', folder + ('/linker.exe' if WINDOWS else '/linker.sh')
    with open(names, 'w') as f:
        f.write(''.join(n + '\n' for n in sorted(allowed)))
    words = [linker(), '--error-limit=0', '--allow-undefined-file=' + names]
    if WINDOWS:
        # Blood starts programs only, no scripts. No path there has a quote in it.
        before = ''.join(f'"{w}" ' for w in words).encode('utf-16-le')
        with open(folder + '/linker.c', 'w') as f:
            f.write(STARTS % ', '.join(str(n) for n in struct.unpack(f'<{len(before) // 2}H', before)))
        done = subprocess.run([compiler(), '-w', '-o', path, folder + '/linker.c'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        if done.returncode:
            raise Wrong(f'{compiler()} could not make a program; are the build tools of Visual Studio there, and was vcvars64.bat run?\n{done.stdout.strip()}')
        return path
    with open(path, 'w') as f:
        f.write(f'#!/bin/sh\nexec {shlex.join(words)} "$@"\n')
    os.chmod(path, 0o755)
    return path


def line_to_host(packages, package):
    """The functions that a guest has of its host: those of guest_side."""
    if 'guest_side' not in packages.ways(package):
        raise Wrong(f'{package} does not use guest_side, so no host can talk to it: see guest/side')
    return {n for _, text in packages.sources('guest_side') for n in re.findall(r'= "(host_\w+)"', text)}


def make_guest(packages, package, work, allowed=None, small=False):
    """Compiles a package to Wasm and packs it. Its bytes, the build with all names, and which functions the loop runs itself. `small`: for a browser, which loads it over a line and has an engine of its own."""
    if allowed is None:
        allowed = line_to_host(packages, package)
    os.makedirs(work, exist_ok=True)
    built = f'{work}/{package}.symbols.wasm'
    if os.path.exists(built):
        os.remove(built)
    # Another build in this checkout may take over what both need, and Blood then ends the one that began before: what it says is not about the package.
    for _ in range(3):
        done = subprocess.run([blood_program(), '--no-color', 'build', package, '--cdylib', '--target', 'wasm32-unknown-unknown', '--symbols', *(['--opt=z'] if small else []), '-o', built], cwd=packages.workspace,
                              env=dict(os.environ, BLOOD_WASM_LD=linker_for(allowed, f'{work}/{package}'), **with_compiler()), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors='replace')
        if not done.returncode or 'superseded by a newer owner' not in done.stdout:
            break
    if done.returncode:
        why = only_native(packages, package, done.stdout)
        raise Wrong('\n'.join(why) if why else '\n'.join([done.stdout.strip()] + asked_for(packages, package, done.stdout)))
    with open(built, 'rb') as f:
        whole = f.read()
    if small:
        return guest_pack.bare(whole), whole, []
    data, found = guest_pack.pack(whole)
    return data, whole, found


def shares(packages, package, whole):
    """How many bytes of code each package has in the Wasm. What belongs to none of them, like the allocator, is the standard library's."""
    known = sorted((p for p in packages.ways(package)), key=len, reverse=True)
    named, codes, first = guest_pack.functions(whole)
    out = {}
    for name, i in named.items():
        # blood$PACKAGE_... or blood$PACKAGE.SPACE_...
        p = next((p for p in known if re.match(re.escape('blood$' + p) + r'[._]', name)), 'std')
        if i >= first:
            out[p] = out.get(p, 0) + len(codes[i - first])
    return out


def signed(n):
    """A constant of 64 bits as it stands in the code."""
    n = n - (1 << 64) if n >> 63 else n
    out = bytearray()
    while True:
        byte = n & 127
        n >>= 7
        if n == 0 and not byte & 64 or n == -1 and byte & 64:
            return bytes(out + bytes([byte]))
        out.append(byte | 128)


def forgotten(packages, package, whole, needs, has):
    """What a guest asks for though its guest_needs does not say so: a host that lacks it would let it in, and it would end at the first question."""
    _, codes, _ = guest_pack.functions(whole)
    code = b'\0'.join(codes)
    # Every question begins with its number, which is as good as unique.
    out = {name for i, name in has.items() if i not in needs and b'\x42' + signed(i) in code}
    # The app may not have it either, and then nobody knows its number: but the guest says where it gets the service.
    said = {name.rsplit('.', 1)[0] for name in list(needs.values()) + list(out)}
    for path, text in packages.sources(package):
        if not path.endswith('_tests.blood'):
            out.update(s for s in re.findall(r'\b(\w[\w.]*)\.Far\b', re.sub(r'//.*', '', text)) if s not in said)
    return sorted(out)


# As in core/crossing: S.Has.operation() and S.Try.operation() have the number of the operation, changed by this.
ASKED = 0x5a3c96e10f7bd248


def asked(whole, needs):
    """Which of these operations the code cannot do without, which it only tries (S.Try) or asks about (S.Has), and which of the first it does that with too. guest_needs names whole services, but the compiler leaves out what
    is never called: then the number of the operation stands only where the list of all is made. What is not certain counts as asked for."""
    named, codes, first = guest_pack.functions(whole)
    services = {name.rsplit('.', 1)[0] for name in needs.values()}
    lists = {i - first for name, i in named.items() if name == 'guest_needs' or re.match(r'blood\$.*\.guest_needs\$', name)
             or any(re.match(r'blood\$.*\b' + re.escape(s) + r'\.ops_[0-9a-f]+\$', name) for s in services)}
    code = b'\0'.join(c for i, c in enumerate(codes) if i not in lists)
    data = b'\0'.join(body for kind, _, _, body in guest_pack.sections(whole) if kind == 11)

    def stands(n):
        # As a constant, or as bytes that are copied.
        return b'\x42' + signed(n) in code or struct.pack('<Q', n) in code or struct.pack('<Q', n) in data

    must = {i: name for i, name in needs.items() if stands(i)}
    tried = {i: name for i, name in needs.items() if stands(i ^ ASKED)}
    if tried:
        # Whoever answers those has this one too.
        must.update((i, name) for i, name in needs.items() if name == 'crossing.Offers.has')
    return must, {i: name for i, name in tried.items() if i not in must}, [name for i, name in tried.items() if i in must]


def places(packages, package, operation):
    """Where the source calls an operation without S.Try, in the packages of a guest. Also places that the compiler left out."""
    of, service, name = operation.rsplit('.', 2)
    out = []
    for p in packages.ways(package):
        # In its own package it goes by its short name.
        call = re.compile(r'(?<![\w.])' + (f'(?:{re.escape(of)}\\.)?' if p == of else re.escape(of) + r'\.') + re.escape(service) + r'\.' + re.escape(name) + r'\s*\(')
        for path, text in packages.sources(p):
            if not path.endswith('_tests.blood'):
                out += [f'{os.path.relpath(path, os.path.realpath(packages.workspace)).replace(os.sep, "/")}:{i}' for i, line in enumerate(text.splitlines(), 1) if call.search(re.sub(r'//.*', '', line))]
    return out


def windows_program(data):
    """Of a program or library for Windows: for which machine, whether it is for a terminal, and which libraries it wants, with nobody who wanted them before."""
    try:
        head, = struct.unpack_from('<I', data, 0x3c)
        if data[:2] != b'MZ' or data[head:head + 4] != b'PE\0\0':
            raise ValueError
        machine, sections = struct.unpack_from('<HH', data, head + 4)
        size, = struct.unpack_from('<H', data, head + 20)
        start = head + 24
        if struct.unpack_from('<H', data, start)[0] != 0x20b:
            raise ValueError
        subsystem, = struct.unpack_from('<H', data, start + 68)
        places, = struct.unpack_from('<I', data, start + 108)
        rows = [struct.unpack_from('<IIII', data, start + size + 40 * i + 8) for i in range(sections)]

        def at(address):
            return next(address - virtual + raw for _, virtual, length, raw in rows if virtual <= address < virtual + length)

        wanted = []
        # What is loaded at the start, and what only when it is first called.
        for which, step, name in ((1, 20, 12), (13, 32, 4)):
            table = struct.unpack_from('<I', data, start + 112 + 8 * which)[0] if which < places else 0
            while table and (found := struct.unpack_from('<I', data, at(table) + name)[0]):
                text = at(found)
                wanted.append((data[text:data.index(b'\0', text)].decode('ascii'), None))
                table += step
        return {0x8664: 'x64', 0xaa64: 'arm64'}[machine], subsystem == 3, wanted
    except (ValueError, KeyError, StopIteration, struct.error):
        raise Wrong('this is no program for a Windows of 64 bits') from None


def of_windows(name):
    """Whether a library is a part of Windows, and not something that was installed into its folder."""
    try:
        with open(os.path.join(os.environ.get('SystemRoot', 'C:\\Windows'), 'System32', name), 'rb') as f:
            return 'Microsoft\u00ae Windows\u00ae Operating System'.encode('utf-16-le') in f.read()
    except OSError:
        return False


#: What people call the versions that apps can be made for.
ANDROIDS = {28: '9', 29: '10', 30: '11', 31: '12', 33: '13', 34: '14', 35: '15'}


def android_compiler():
    """That of the NDK, which Blood takes for an app. One before 19 leaves out the fast loop of guests, as in compiler()."""
    import android
    if not os.path.isdir(android.SDK):
        raise Wrong(f'an app for Android needs the SDK of Android, and there is none in {android.SDK}: ANDROID_HOME says where it is')
    get = 'sdkmanager "ndk;30.0.16248370"'
    if not os.environ.get('ANDROID_NDK_HOME') and not glob.glob(glob.escape(android.SDK) + '/ndk/*'):
        raise Wrong(f'an app for Android needs the NDK, for example from {get}')
    ndk = android.ndk()
    path = next(iter(glob.glob(glob.escape(ndk) + '/toolchains/llvm/prebuilt/*/bin/clang')), None)
    if not path:
        raise Wrong(f'{ndk} is no NDK')
    done = subprocess.run([path, '--target=aarch64-linux-android28', '-E', '-P', '-x', 'c', '-'], input='__has_attribute(preserve_none)', capture_output=True, text=True)
    if done.returncode or done.stdout.strip() != '1':
        raise Wrong(f'an app with guests needs an NDK with clang 19 or newer, for example from {get}: with an older one guests run on the slow loop. {ndk} is older; ANDROID_NDK_HOME names another')


def android_needs(apk, ndk, oldest):
    """Which libraries of the system the code in an app wants. It is wrong if that Android lacks one, or something in one: then the app would end as soon as it is started."""
    tools = next(iter(glob.glob(glob.escape(ndk) + '/toolchains/llvm/prebuilt/*')))
    system = f'{tools}/sysroot/usr/lib/aarch64-linux-android/{oldest}'
    there = set(os.listdir(system))

    def symbols(path, *words):
        rows = [r.split() for r in subprocess.run([tools + '/bin/llvm-nm', '-D', *words, path], capture_output=True, text=True).stdout.splitlines()]
        # Some have the version of a library behind them.
        return {(r[-1].split('@')[0], r[-2]) for r in rows if len(r) > 1}

    with tempfile.TemporaryDirectory(dir=os.path.dirname(apk)) as work, zipfile.ZipFile(apk) as z:
        own = {os.path.basename(n): z.extract(n, work) for n in z.namelist() if n.startswith('lib/arm64-v8a/')}
        wants, known = {}, set()
        for name, path in own.items():
            told = subprocess.run([tools + '/bin/llvm-readelf', '-dlW', path], capture_output=True, text=True).stdout
            wants[name] = re.findall(r'\(NEEDED\).*\[(.+?)\]', told)
            # Newer devices have pages of 16 KB, and load nothing that is laid out for 4.
            if any(int(a, 16) < 0x4000 for a in re.findall(r'(?m)^ *LOAD .* (0x[0-9a-f]+)$', told)):
                raise Wrong(f'{name} is laid out for pages of 4 KB, and Android 15 has devices with 16: link it with -Wl,-z,max-page-size=16384')
            known |= {n for n, _ in symbols(path, '--defined-only')}
        used = sorted({n for of in wants.values() for n in of if n not in own})
        alien = [n for n in used if n not in there]
        if alien:
            raise Wrong(f'the app needs {", ".join(alien)}, which is neither in it nor a part of Android {ANDROIDS.get(oldest, "")}. Build it into the program')
        for name in used:
            known |= {n for n, _ in symbols(f'{system}/{name}', '--defined-only')}
        for name, path in own.items():
            missing = sorted(n for n, kind in symbols(path, '--undefined-only') if kind == 'U' and n not in known)
            if missing:
                raise Wrong(f'{name} uses {", ".join(missing[:8])}{" and others" if len(missing) > 8 else ""}, which Android {ANDROIDS.get(oldest, "")} does not have, or no library that {name} names')
    return used


def lacks(needs, has):
    """What a guest needs and a host does not have, in words."""
    names = set(has.values())
    return [f'{n} (there is one, but with other types)' if n in names else n for i, n in needs.items() if i not in has]


def read_ops(path):
    try:
        with open(path) as f:
            rows = [line.rstrip('\n').split(' ', 1) for line in f if line.strip() and not line.startswith('#')]
        return {int(i): name for i, name in rows}
    except (OSError, ValueError):
        raise Wrong(f'{path} does not say what an app has: it is the .ops that pack.py wrote when that app was built')


class App:
    def __init__(self, folder):
        self.folder = os.path.realpath(folder)
        path = self.folder + '/app.json'
        try:
            with open(path) as f:
                told = json.load(f)
        except OSError:
            raise Wrong(f'there is no {path}: it says what the app is made of, see scripts/pack.py -h')
        except ValueError as e:
            raise Wrong(f'{path}: {e}')
        if not isinstance(told, dict):
            raise Wrong(f'{path}: not an object')
        for key, value in told.items():
            if key not in KEYS:
                raise Wrong(f'{path}: "{key}" means nothing here; there are {", ".join(KEYS)}')
            if not isinstance(value, KEYS[key]):
                raise Wrong(f'{path}: "{key}" is of another kind')
        for key in ('host', 'check', 'guests'):
            if not told.get(key) and not (key == 'host' and told.get('android')):
                raise Wrong(f'{path}: "{key}" is missing')
        for name, package in told['guests'].items():
            if not re.fullmatch(r'\w[\w.-]*\.wasm', name) or not isinstance(package, str) or not re.fullmatch(r'\w[\w.-]*', package):
                raise Wrong(f'{path}: a guest is "FILE.wasm": "package", not "{name}": {json.dumps(package)}')
        # Operations that guests cannot do without, though they, or a package they use, also ask whether they are there.
        self.needs = told.get('needs', [])
        self.host, self.check, self.guests = told.get('host'), told['check'], told['guests']
        self.android = os.path.realpath(os.path.join(self.folder, told['android'])) if told.get('android') else None
        if self.android and not os.path.isfile(self.android + '/package.blood'):
            raise Wrong(f'{path}: there is no package in {self.android}, which "android" names')
        self.on = told.get('on', 'program')
        if self.on not in SYSTEMS:
            raise Wrong(f'{path}: "on" is one of {", ".join(SYSTEMS)}; apps for other systems cannot be packed yet')
        self.name = told.get('name', os.path.basename(self.folder))
        if not re.fullmatch(r'\w[\w. -]*', self.name):
            raise Wrong(f'{path}: "{self.name}" cannot be the name of a file')
        self.id = told.get('id')
        if self.id is not None and not re.fullmatch(r'[A-Za-z][\w-]*(\.[A-Za-z0-9_][\w-]*)+', self.id):
            raise Wrong(f'{path}: "{self.id}" is no id: it is like org.example.notes')
        self.info = os.path.join(self.folder, told['info']) if told.get('info') else None
        if self.info and not os.path.isfile(self.info):
            raise Wrong(f'{path}: there is no {self.info}')
        self.workspace = self.folder
        while not os.path.exists(self.workspace + '/workspace.blood'):
            if self.workspace == '/':
                raise Wrong(f'{self.folder} is in no workspace of Blood')
            self.workspace = os.path.dirname(self.workspace)
        self.out = f'{OUT}/{self.name}'
        self.files = self.out + '/files'
        self.packages = Packages(self.workspace)

    def blood(self, *words, **env):
        done = subprocess.run([blood_program(), '--no-color', *words], cwd=self.workspace, env=dict(os.environ, **env), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors='replace')
        if done.returncode:
            raise Wrong(done.stdout.strip())

    def make_guests(self, shipped=()):
        """Compiles the guests, and lets them into files/ only if all of them are well."""
        before = [(path, read_ops(path)) for path in shipped]
        # Nothing of an earlier time stays: neither a guest that is wrong now nor one that the app no longer has.
        shutil.rmtree(self.files, ignore_errors=True)
        work = self.out + '/work'
        os.makedirs(work + '/new', exist_ok=True)
        wrong, made = [], {}
        for file, package in self.guests.items():
            try:
                made[file] = make_guest(self.packages, package, work)
                with open(f'{work}/new/{file}', 'wb') as f:
                    f.write(made[file][0])
            except Wrong as e:
                wrong.append(f'{file}: {e}')
        if wrong:
            raise Wrong('\n'.join(wrong))
        self.has, seen = self.look([f'{work}/new/{file}' for file in made])
        # Whatever the guests need: the app says that it has it, also in NAME.ops, to guests that come later.
        wrong += [f'the app says that it has {n}, and does not answer it: hand it to {n.rsplit(".", 1)[0]}.reply where {self.check} answers, or leave it out of what that says it has' for n in self.silent]
        asks = {}
        for file, (all_of_them, _, troubles) in zip(made, seen):
            needs, may, both = asked(made[file][1], all_of_them)
            asks[file] = needs, may
            for n in both:
                if n not in self.needs:
                    service, name = n.rsplit('.', 1)
                    at = ''.join(f'\n  {x}' for x in places(self.packages, self.guests[file], n))
                    wrong.append(f'{file} asks whether there is {n}, and uses it without asking too, so no app that lacks it could open this guest. Use {service}.Try.{name} everywhere, '
                                 f'or put {n} under "needs" in app.json if the guest cannot do without it. Used without asking:{at or " somewhere in its code"}')
            wrong += [f'{file}: our interpreter cannot run it: {t}' for t in troubles]
            wrong += [f'{file} needs {n}, which the app does not have: name it in what {self.check} gives to guest_check, and answer it' for n in lacks(needs, self.has)]
            wrong += [f'{file} asks for {n}, but its guest_needs does not say so' for n in ([] if troubles else forgotten(self.packages, self.guests[file], made[file][1], all_of_them, self.has))]
            for path, has in before:
                wrong += [f'{file} cannot go to the app of {path}: that has no {n}' for n in lacks(needs, has)]
        if wrong:
            raise Wrong('\n'.join(wrong))
        # Now the files as they are shipped, and once more what the app makes of them.
        for file in made:
            with open(f'{work}/new/{file}', 'wb') as f:
                f.write(guest_pack.with_needs(made[file][0], *(sorted(ops.items()) for ops in asks[file])))
        for file, (needs, may, troubles) in zip(made, self.look([f'{work}/new/{file}' for file in made], build=False)[1]):
            if troubles or (needs, may) != asks[file]:
                raise Wrong(f'{file} is not read as it was written: {troubles or (needs, may)}')
        os.makedirs(self.files)
        self.inside = set()
        for (file, (_, whole, _)), (all_of_them, _, _) in zip(made.items(), seen):
            os.replace(f'{work}/new/{file}', f'{self.files}/{file}')
            parts = sorted(shares(self.packages, self.guests[file], whole).items(), key=lambda x: -x[1])
            self.inside.update(p for p, _ in parts)
            print(f'{file}: {os.path.getsize(self.files + "/" + file)} bytes, of {", ".join(f"{p} {n}" for p, n in parts)}\n  it asks for {sum(map(len, asks[file]))} of the {len(all_of_them)} operations of its services', flush=True)
            may = asks[file][1]
            if may:
                print(f'  it can do without {", ".join(may.values())}')
            for where, has in [('this app', self.has)] + [(f'the app of {path}', has) for path, has in before]:
                if lacks(may, has):
                    print(f'  in {where} it does without {", ".join(lacks(may, has))}', flush=True)
        return made

    def look(self, paths, build=True):
        """What the app says of the guests, by the program that it has for that."""
        program = self.out + '/work/check' + EXE
        if build:
            self.blood('build', self.check, '-o', program, **with_compiler())
        done = subprocess.run([program, *paths], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors='replace')
        lines = done.stdout.splitlines()
        if 'early' in lines:
            at = [line.split(' ', 2)[2] for line in lines[:lines.index('early')] if line.startswith('look ')]
            raise Wrong(f'{self.check}: whoever answers {at[-1] if at else "a guest"} uses a service before the question is with S.reply, so it cannot be looked at without doing something. Hand it to S.reply first')
        if done.returncode or not lines or lines[-1] != 'done':
            raise Wrong(f'{self.check} did not come to its end; is it guest_check.run?\n{done.stdout.strip()}')
        if 'loop slow' in lines:
            raise Wrong('the fast loop of guest_vm is not in what this C compiler makes, so guests would run slowly')
        has, seen, self.silent = {}, [], []
        for line in lines:
            word, _, rest = line.partition(' ')
            if word == 'guest':
                seen.append(({}, {}, []))
            elif word == 'wrong':
                seen[-1][2].append(rest)
            elif word == 'silent':
                self.silent.append(rest.partition(' ')[2])
            elif word in ('has', 'needs', 'may'):
                number, _, name = rest.partition(' ')
                (has if word == 'has' else seen[-1][word == 'may'])[int(number)] = name
        return has, seen

    def make(self, on, more=(), extra=()):
        """The app with its guests, after make_guests. Where it lies."""
        for path in extra:
            if os.path.basename(path) in self.guests:
                raise Wrong(f'{path} has the name of a guest')
            shutil.copy(path, self.files)
        if on in ('program', 'linux', 'windows'):
            made = f'{self.out}/{self.name}{EXE}'
            if on != 'program':
                made = f'{self.out}/work/{self.name}{EXE}'
                os.makedirs(self.out + '/work', exist_ok=True)
            self.blood('build', self.host, '--release', '-o', made, **with_compiler())
            if on != 'program':
                made = self.for_linux(made) if on == 'linux' else self.for_windows(made)
        elif on == 'android':
            made = self.for_android(more)
        else:
            words = [ROOT + '/scripts/apple.py', 'app', self.host, '--name', self.name, '--on', on, '--in', self.workspace, '--files', self.files, '--out', self.out]
            words += (['--id', self.id] if self.id else []) + (['--info', self.info] if self.info else []) + list(more)
            if subprocess.run(words, cwd=self.workspace).returncode:
                raise Wrong(f'scripts/apple.py could not make {self.name}')
            made = f'{self.out}/{self.name}.app'
        ops = f'{self.out}/{self.name}.ops'
        with open(ops, 'w', newline='\n') as f:
            f.write(''.join(f'{i} {name}\n' for i, name in self.has.items()))
        if on == 'android':
            import android
            # The app was built in a workspace of its own.
            packages, host = Packages(android.COPY), os.path.basename(self.android)
        else:
            packages, host = self.packages, self.host.split('.')[0]
        native = sorted(p for p in packages.ways(host) if p not in self.inside and p != host and packages.info(p).get('allow_ffi'))
        print(f'only in the app, for they call C or the system: {", ".join(native) or "none"}')
        print(f'{made}\n{ops}', flush=True)
        return made

    def for_windows(self, program):
        """An archive with the program, its files and the libraries that it brings along, and what it asks of a machine."""
        if re.search(r'[. ]$', self.name) or re.fullmatch(r'(?i)(con|prn|aux|nul|com\d|lpt\d)(\..*)?', self.name):
            raise Wrong(f'Windows has no files that are called "{self.name}"')
        with open(program, 'rb') as f:
            data = f.read()
        machine, console, wanted = windows_program(data)
        beside = {n.lower(): f'{self.files}/{n}' for n in os.listdir(self.files)}
        folders = glob.glob(os.path.join(glob.escape(os.environ.get('VCToolsRedistDir', '')), machine, 'Microsoft.VC*.CRT')) if os.environ.get('VCToolsRedistDir') else []
        redist = {n.lower(): os.path.join(d, n) for d in folders for n in os.listdir(d)}
        system, brought, seen = [], [], set()
        while wanted:
            name, by = wanted.pop(0)
            low = name.lower()
            if low in seen:
                continue
            seen.add(low)
            if low in beside:
                # What it wants itself has to be there too.
                with open(beside[low], 'rb') as f:
                    wanted += [(n, name) for n, _ in windows_program(f.read())[2]]
            elif re.fullmatch(r'(vcruntime|msvcp|concrt|vccorlib|vcomp|mfc|ucrtbase)[\d_a-z]*d\.dll', low):
                raise Wrong(f'{by or self.name} needs {name}, which is for debugging and may not be given to others')
            elif re.fullmatch(r'(vcruntime|msvcp|concrt|vccorlib)\d[\w]*\.dll', low):
                # It may be on this machine, but not on every one. Microsoft lets apps bring it.
                if low not in redist:
                    raise Wrong(f'{by or self.name} needs {name}, which not every Windows has, and it is not here to be put beside the app: the build tools of Visual Studio have it, in the folder that VCToolsRedistDir names (run vcvars64.bat first)')
                brought.append(redist[low])
                with open(redist[low], 'rb') as f:
                    wanted += [(n, name) for n, _ in windows_program(f.read())[2]]
            elif re.match(r'(api|ext)-ms-', low):
                # Names for parts of Windows, not files.
                continue
            elif of_windows(low):
                system.append(name)
            else:
                raise Wrong(f'{by or self.name} needs {name}, which is no part of Windows. Build it into the program, or put it beside with --with')
        name = f'{self.name}-windows-{machine}'
        rows = [(self.name + '.exe', program)] + [(n, f'{self.files}/{n}') for n in sorted(os.listdir(self.files))] + [(os.path.basename(p).lower(), p) for p in sorted(brought)]
        twice = [n for i, (n, _) in enumerate(rows) if n.lower() in {m.lower() for m, _ in rows[:i]}]
        if twice:
            raise Wrong(f'two files would be called {twice[0]}')
        made = f'{self.out}/{name}.zip'
        # The same app is the same archive: the oldest time that a zip can say.
        with zipfile.ZipFile(made + '.part', 'w') as z:
            for path, source in rows:
                entry = zipfile.ZipInfo(f'{name}/{path}', (1980, 1, 1, 0, 0, 0))
                entry.compress_type, entry.create_system = zipfile.ZIP_DEFLATED, 0
                with open(source, 'rb') as f:
                    z.writestr(entry, f.read(), compresslevel=9)
        os.replace(made + '.part', made)
        if brought:
            print(f'it brings along {", ".join(os.path.basename(p) for p in sorted(brought))}')
        print(f'it needs of Windows: {", ".join(system) or "nothing"}')
        if console:
            print('it is a program for a terminal, and opens one when it is started otherwise; "-Wl,/SUBSYSTEM:WINDOWS" in ld_flags of its package is for apps with windows')
        return made

    def for_android(self, more):
        """NAME.apk, and whether the oldest Android that it is for can load it."""
        import android
        with contextlib.redirect_stdout(io.StringIO()):
            made, _, _ = android.app(argparse.Namespace(folder=self.android, name=self.name, label=self.name, id=self.id, inside=self.workspace, files=self.files, out=self.out, dev='--release' not in more, activity='blood.runtime.BloodActivity',
                                                        manifest=None, link=[], run=False, picture=None, log=None, test=False, there=False))
        needs = android_needs(made, android.ndk(), android.OLDEST)
        print(f'it needs Android {ANDROIDS.get(android.OLDEST, "")} (API {android.OLDEST}) or newer on arm64, and of the system: {", ".join(needs)}')
        print('it is signed with the key for debugging: that will do to try it, but not for a store')
        return made

    def start(self, made, there):
        """Installs the app that for_android made, and starts it."""
        import android
        android.start(argparse.Namespace(there=there, test=False, log=None, picture=None), made, self.id or 'dev.blood.' + os.path.basename(self.android), 'blood.runtime.BloodActivity')

    def for_linux(self, program):
        """An archive with the program and its files, and what it asks of a machine."""
        told = subprocess.run(['readelf', '-dVW', program], capture_output=True, text=True).stdout
        libraries = re.findall(r'\(NEEDED\).*\[(.+?)\]', told)
        # Those of the C library itself, by the one version they share.
        plain = [n for n in libraries if not re.match(r'(libc|libm|libdl|libpthread|librt|ld-linux[\w-]*)\.so', n)]
        glibc = max(([int(x) for x in v.split('.')] for v in re.findall(r'Name: GLIBC_(\d+(?:\.\d+)+)', told)), default=None)
        if glibc is None:
            raise Wrong(f'{program} is no program for Linux that readelf can read')
        found = dict(re.findall(r'(\S+) => (/\S+|not found)', subprocess.run(['ldd', program], capture_output=True, text=True).stdout))
        alien = [f'{n} ({found.get(n, "not found")})' for n in plain if not re.match(r'/(usr/)?lib(32|64)?/', found.get(n, ''))]
        if alien:
            raise Wrong(f'{self.name} needs libraries that no other machine has: {", ".join(alien)}. Build them into the program')
        name = f'{self.name}-linux-{ARCHES[platform.machine().lower()]}'
        rows = [(f'{name}/bin/{self.name}', program, None, 0o755)]
        rows += [(f'{name}/share/{self.name}/{file}', f'{self.files}/{file}', None, 0o644) for file in sorted(os.listdir(self.files))]
        if self.id:
            # self.name has only letters, spaces, dots and dashes.
            entry = f'[Desktop Entry]\nType=Application\nName={self.name}\nExec="{self.name}"\nTerminal=false\nStartupWMClass={self.id}\n'
            rows.append((f'{name}/share/applications/{self.id}.desktop', None, entry.encode(), 0o644))
        made = f'{self.out}/{name}.tar.gz'
        # The same app is the same archive: no times, no names of people, and not the rights that a disk of Windows says.
        with open(made + '.part', 'wb') as f, gzip.GzipFile('', 'wb', 9, f, 0) as packed, tarfile.open(fileobj=packed, mode='w', format=tarfile.PAX_FORMAT) as tar:
            for path, source, data, mode in rows:
                if data is None:
                    with open(source, 'rb') as g:
                        data = g.read()
                entry = tarfile.TarInfo(path)
                entry.size, entry.mode = len(data), mode
                tar.addfile(entry, io.BytesIO(data))
        os.replace(made + '.part', made)
        print(f'it needs glibc {".".join(map(str, glibc))} or newer, and of the system: {", ".join(plain) or "nothing"}')
        return made


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest='command', required=True)
    p = commands.add_parser('guest')
    p.add_argument('app')
    p.add_argument('--for', dest='shipped', action='append', default=[], metavar='FILE.ops')
    p = commands.add_parser('build')
    p.add_argument('app')
    p.add_argument('--on', choices=SYSTEMS)
    p.add_argument('--with', dest='extra', action='append', default=[], metavar='FILE', help='another file to put beside the guests')
    p.add_argument('--release', action='store_true', help='apps; a plain program always is')
    p.add_argument('--device', action='store_true', help='as in scripts/apple.py')
    p.add_argument('--profile', help='as in scripts/apple.py')
    p.add_argument('--run', action='store_true', help='as in scripts/apple.py; for Android on a device or an emulator')
    p.add_argument('--there', action='store_true', help='for Android: --run on the machine that WINDOWS_SSH names')
    commands.add_parser('test')
    o = parser.parse_args()
    if o.command == 'test':
        import pack_test
        sys.exit(pack_test.main())
    try:
        app = App(o.app)
        if o.command == 'guest':
            app.make_guests(o.shipped)
            print(app.files)
            return
        on = o.on or app.on
        more = [w for w in ('release', 'device', 'run') if getattr(o, w)]
        if on == 'program' and (o.device or o.run or o.profile):
            raise Wrong('--device, --profile and --run are for apps: give --on, or "on" in app.json')
        if on == 'android':
            if o.device or o.profile:
                raise Wrong('--device and --profile are for the systems of Apple')
            if not app.android:
                raise Wrong(f'{app.folder}/app.json: "android" is missing, the folder of the program for Android')
            if sys.platform != 'darwin':
                raise Wrong('an app for android is made on a Mac')
            if app.id and not re.fullmatch(r'[A-Za-z]\w*(\.[A-Za-z]\w*)+', app.id, re.ASCII):
                raise Wrong(f'Android takes no "{app.id}" as an id: there each part begins with a letter and has only letters, digits and _')
            android_compiler()
        elif not app.host:
            raise Wrong(f'{app.folder}/app.json: "host" is missing, the program for {on}')
        if o.there and not (on == 'android' and o.run):
            raise Wrong('--there goes with --on android --run')
        if on in ('linux', 'windows'):
            if o.device or o.run or o.profile:
                raise Wrong('--device, --profile and --run are for the systems of Apple')
            if not (LINUX if on == 'linux' else WINDOWS):
                here, python = os.path.relpath(app.folder, os.path.realpath(ROOT)).replace(os.sep, '/'), 'python ' if on == 'windows' else ''
                raise Wrong(f'an app for {on.capitalize()} is made on {on.capitalize()}, for it needs the libraries there: scripts/there.py {on} --get {shlex.quote(".scratch/pack/" + app.name)} '
                            f'{python}scripts/pack.py build {shlex.quote(here)} --on {on}')
        if on in APPLE and sys.platform != 'darwin':
            raise Wrong(f'an app for {on} is made on a Mac')
        # Before the work begins.
        with_compiler()
        for path in o.extra + ([o.profile] if o.profile else []):
            if not os.path.isfile(path):
                raise Wrong(f'there is no {path}')
        app.make_guests()
        made = app.make(on, ['--' + w for w in more] + (['--profile', os.path.abspath(o.profile)] if o.profile else []), o.extra)
        if on == 'android' and o.run:
            app.start(made, o.there)
    except Wrong as e:
        sys.exit(str(e))


if __name__ == '__main__':
    if WINDOWS and not sys.flags.utf8_mode:
        # Otherwise files and what programs say are read in the letters of the country.
        sys.exit(subprocess.run([sys.executable, '-X', 'utf8', *sys.argv], env=dict(os.environ, PYTHONUTF8='1')).returncode)
    main()
