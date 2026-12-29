"""scripts/pack.py test: a small app in a workspace of its own, right and then with one mistake at a time. Every mistake has to be found, by name, before there is an app."""
import contextlib
import glob
import io
import os
import re
import shutil
import subprocess
import sys
import tarfile
import zipfile

import guest_pack
import pack as packer
import places

LINUX, WINDOWS, EXE = packer.LINUX, packer.WINDOWS, packer.EXE

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OURS = ROOT
# With a space, as folders of people have.
WORKSPACE = ROOT + '/.scratch/pack test'
MADE = ROOT + '/.scratch/pack/test keeper'

FILES = {
    # A service, and what the app has behind it: C that is not for Wasm.
    'shelf/package.blood': 'Package { name: "shelf", version: "0.1.0", caps: [], deps: [Dep { name: "crossing" }] }\n',
    'shelf/shelf.blood': '''namespace shelf

@derive(crossing.Crosses)
pub shareable service Shelf { fn take(n: u32) -> str; fn put(name: str) -> bool }
''',
    'shelf_c/package.blood': '''Package {
    name: "shelf_c"
    version: "0.1.0"
    caps: []
    deps: [Dep { name: "shelf" }]
    ffi: Ffi { symbols: ["shelf_*"], common: Link { c_sources: ["shelf.c"] } }
}
''',
    'shelf_c/shelf.c': '''#include <stdint.h>
#include <stdio.h>
uint32_t shelf_twice(uint32_t n) { char s[16]; return n * 2 + (snprintf(s, sizeof s, "%u", n) < 0); }
''',
    'shelf_c/shelf.blood': '''namespace shelf_c

pub shareable extern service Wood { fn twice(n: u32) -> u32 = "shelf_twice" }
pub layer Real: shelf.Shelf needs { Wood } {
    fn take(n: u32) -> str { "thing ${Wood.twice(n)}" }
    fn put(name: str) -> bool { !name.is_empty() }
}
''',
    # What the app does, in a guest or not.
    'stock/package.blood': 'Package { name: "stock", version: "0.1.0", caps: [], deps: [Dep { name: "shelf" }] }\n',
    'stock/stock.blood': '''namespace stock

pub fn first(n: u32) -> str needs { shelf.Shelf } { shelf.Shelf.take(n + 1) }
''',
    'keeper_guest/package.blood': '''Package {
    name: "keeper_guest"
    version: "0.1.0"
    caps: []
    deps: [
        Dep { name: "guest_side", allow_ffi: true }
        Dep { name: "crossing" }
        Dep { name: "shelf" }
        Dep { name: "stock" }
    ]
    ffi: Ffi { symbols: ["guest_*"] }
}
''',
    'keeper_guest/guest.blood': '''namespace keeper_guest

@export("guest_needs")
pub fn guest_needs() { provide { guest_side.Host } { guest_side.need([shelf.Shelf.ops()]) } }

@export("guest_call")
pub fn guest_call(n: u32) {
    provide { guest_side.Host } { provide { guest_side.ToHost } { provide { shelf.Shelf.Far } { guest_side.tell(stock.first(guest_side.told(n))) } } }
}
''',
    'keeper/package.blood': '''Package {
    name: "keeper"
    version: "0.1.0"
    entry: "keeper.main"
    deps: [
        Dep { name: "guest_host" }
        Dep { name: "guest_check", caps: [.Env, .Fs, .Stdio] }
        Dep { name: "guest_vm", allow_ffi: true }
        Dep { name: "crossing" }
        Dep { name: "shelf" }
        Dep { name: "shelf_c", allow_ffi: true }
    ]
}
''',
    'keeper/main.blood': '''namespace keeper

pub fn has() -> Vec<crossing.Op> { shelf.Shelf.ops() }

pub fn answer(id: u64, mut ask: crossing.Reader, beside: [u8]) -> Vec<u8> needs { shelf.Shelf } {
    try { if shelf.Shelf.answers(id) { shelf.Shelf.reply(id, mut ask, beside)? } else { [] } } catch { _ => [] }
}

pub fn main() -> u8 {
    provide { std.sys.Host, std.tasks.PoolTasks, guest_vm.Kernel, shelf_c.Wood } { provide { shelf_c.Real } {
        let path = std.sys.Env.arg(0) ?? guest_host.installed(std.sys.Process.self_path() ?? "", "keeper.wasm")
        let file = std.sys.Fs.read(path) ?? []
        try {
            let r = guest_host.Runner.open(move file, has().view_of(), guest_host.Limits {})?
            let said: str = r.tell(20u32, { => true }) { id, mut ask, beside => answer(id, mut ask, beside) }?
            std.sys.Stdio.eprintln("it says $said")
            0
        } catch {
            guest_host.Refused.Needs(what) => { std.sys.Stdio.eprintln("refused, it needs $what"); 1 }
            guest_host.Refused.NotForUs(why) => { std.sys.Stdio.eprintln("refused, $why"); 1 }
            guest_host.End.Crashed { why, .. } => { std.sys.Stdio.eprintln("ended, $why"); 1 }
            _ => 1
        }
    } }
}
''',
    'keeper/check.blood': '''namespace keeper.check

pub fn main() -> u8 {
    provide { std.sys.Host, guest_vm.Kernel, guest_check.Nobody } { provide { shelf.Shelf.Far } {
        guest_check.run(keeper.has().view_of()) { id, mut ask, beside => keeper.answer(id, mut ask, beside) }
    } }
}
''',
    'keeper/app.json': '''{ "name": "test keeper", "id": "dev.blood.test-keeper", "host": "keeper.main", "check": "keeper.check.main", "guests": { "keeper.wasm": "keeper_guest" } }
''',
}

#: The same app for Android. Its packages are in no workspace of other systems.
PHONE = [('../android/keeper_phone/package.blood', None, '''Package {
    name: "keeper_phone"
    version: "0.1.0"
    deps: [
        Dep { name: "jni", allow_ffi: true }
        Dep { name: "guest_android", allow_ffi: true }
        Dep { name: "guest_host" }
        Dep { name: "guest_vm", allow_ffi: true }
        Dep { name: "keeper", allow_ffi: true, caps: [.Env, .Fs, .Stdio] }
        Dep { name: "shelf_c", allow_ffi: true }
    ]
    ffi: Ffi { symbols: ["app_main"] }
}
'''), ('../android/keeper_phone/main.blood', None, '''namespace keeper_phone

@export("app_main")
pub fn app_main() -> i32 {
    provide { jni.Android, std.sys.Host, std.tasks.PoolTasks, guest_vm.Kernel, shelf_c.Wood } { provide { shelf_c.Real } {
        try {
            let r = guest_host.Runner.open(guest_android.installed("keeper.wasm")?, keeper.has().view_of(), guest_host.Limits {})?
            let said: str = r.tell(20u32, { => true }) { id, mut ask, beside => keeper.answer(id, mut ask, beside) }?
            std.sys.Stdio.eprintln("keeper: it says $said, ${if guest_vm.is_fast() { "fast" } else { "slow" }}")
        } catch { _ => std.sys.Stdio.eprintln("keeper: it failed") }
        let missing = try guest_android.installed("other.wasm")
        std.sys.Stdio.eprintln("keeper: ${if missing is .Err(_) { "no other" } else { "another" }}")
        jni.Loop.run { _ => {} }
    } }
    0
}
'''), ('keeper/app.json', '"dev.blood.test-keeper"', '"dev.blood.test_keeper", "android": "../../android/keeper_phone"')]

GUEST, MANIFEST, APP = 'keeper_guest/guest.blood', 'keeper_guest/package.blood', 'keeper/app.json'


def ours(*names):
    """Copies packages of ours with all that they need."""
    names, done = list(names), set()
    while names:
        name = names.pop()
        if name in done:
            continue
        done.add(name)
        where = places.place(OURS, name)
        to = f'{WORKSPACE}/{where}'
        shutil.rmtree(to, ignore_errors=True)
        shutil.copytree(f'{OURS}/{where}', to)
        with open(to + '/package.blood') as f:
            names += [m for m in re.findall(r'Dep \{ name: "([^"]+)"', f.read())]


def fresh(changes):
    """The app as it is right, but for these: file, what stands there, what stands there instead."""
    shutil.rmtree(WORKSPACE + '/apps', ignore_errors=True)
    files = dict(FILES)
    for file, old, new in changes:
        if old is None:
            files[file] = new
            continue
        if files[file].count(old) != 1:
            raise SystemExit(f'pack_test.py: {file} has not exactly one {old!r}')
        files[file] = files[file].replace(old, new)
    for name, text in files.items():
        path = f'{WORKSPACE}/apps/{name}'
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w') as f:
            f.write(text)


def run(program, guest):
    done = subprocess.run([program, guest], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    return done.returncode, done.stdout.strip()


def pack(*words, **env):
    done = subprocess.run([sys.executable, ROOT + '/scripts/pack.py', *words], env=dict(os.environ, **env), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    return done.returncode, done.stdout


FAR = 'provide { shelf.Shelf.Far } {'
NATIVE = (GUEST, FAR, 'provide { shelf_c.Wood } { provide { shelf_c.Real } {')
C_DEP = (MANIFEST, 'Dep { name: "stock" }', 'Dep { name: "stock" }\n        Dep { name: "shelf_c", allow_ffi: true }')
CLOSED = (GUEST, ') } } }\n}', ') } } } }\n}')
NOT_SAID = (GUEST, 'need([shelf.Shelf.ops()])', 'need([])')
HAS_NOTHING = ('keeper/main.blood', '{ shelf.Shelf.ops() }', '{ [] }')
SYSTEM = [(GUEST, 'provide { guest_side.Host } { provide { guest_side.ToHost }', 'provide { guest_side.Host, std.sys.Host } { provide { guest_side.ToHost }'),
          (GUEST, 'guest_side.tell(stock.first(guest_side.told(n)))', 'let a = std.sys.Fs.read("/etc/hosts") ?? []; guest_side.tell("${a.len()} ${stock.first(guest_side.told(n))}")'),
          (MANIFEST, 'caps: []', 'caps: [.Clock, .Db, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio, .Tty]')]

# The next version of the service: an operation more, and another type in one that the guest never calls.
MORE = [('shelf/shelf.blood', 'fn put(name: str) -> bool', 'fn put(name: str, at: u32) -> bool; fn count() -> u32'),
        ('shelf_c/shelf.blood', 'fn put(name: str) -> bool { !name.is_empty() }', 'fn put(name: str, at: u32) -> bool { !name.is_empty() && at > 0 }\n    fn count() -> u32 { 7 }')]
ASKS = [('stock/stock.blood', 'needs { shelf.Shelf } { shelf.Shelf.take(n + 1) }', 'needs { shelf.Shelf, crossing.Offers } { shelf.Shelf.take(n + (shelf.Shelf.Try.count() ?? 1)) }'),
        ('stock/package.blood', 'deps: [', 'deps: [Dep { name: "crossing" }, '),
        ('keeper_guest/guest.blood', 'shelf.Shelf.Far', 'shelf.Shelf.Far, crossing.Offers.Far'),
        ('keeper_guest/guest.blood', 'need([shelf.Shelf.ops()])', 'need([shelf.Shelf.ops(), crossing.Offers.ops()])')]
COUNTS = ('stock/stock.blood', 'shelf.Shelf.take(n + 1)', 'shelf.Shelf.take(n + shelf.Shelf.count())')

# What the app does with questions.
ANSWERS = 'if shelf.Shelf.answers(id) { shelf.Shelf.reply(id, mut ask, beside)? } else { [] }'
def answers(new):
    return ('keeper/main.blood', ANSWERS, new)
# As with guest_host.Front: some questions go on to a second function.
FRONT = [('keeper/main.blood', 'pub fn main()', 'pub fn front(id: u64, mut ask: crossing.Reader, beside: [u8]) -> Vec<u8> needs { shelf.Shelf } { shelf.Shelf.reply(id, mut ask, beside) catch { _ => [] } }\n'
          'pub fn behind(id: u64, mut ask: crossing.Reader, beside: [u8]) -> Vec<u8> needs { guest_host.Visiting } { guest_host.Visiting.ask(id, mut ask, beside) }\n\npub fn main()'),
         ('keeper/check.blood', 'guest_check.Nobody }', 'guest_check.Nobody, guest_check.ToFront }'),
         ('keeper/check.blood', 'guest_check.run(keeper.has().view_of()) { id, mut ask, beside => keeper.answer(id, mut ask, beside) }',
          'guest_check.run_with_front(keeper.has().view_of(), { id, mut ask, beside => keeper.behind(id, mut ask, beside) }, { id, mut ask, beside => keeper.front(id, mut ask, beside) })')]
NO_FRONT = ('keeper/main.blood', '{ shelf.Shelf.reply(id, mut ask, beside) catch { _ => [] } }\n', '{ [] }\n')
TAKE, PUT = ('the app says that it has shelf.Shelf.%s, and does not answer it' % n for n in ('take', 'put'))

# What is wrong, how, and what has to be said about it.
MISTAKES = [
    ('a package with C in the guest', [NATIVE, C_DEP, CLOSED], ['keeper.wasm: keeper_guest cannot become Wasm: shelf_c has C in it that is not for Wasm (shelf.c)', 'keeper_guest -> shelf_c', 'provide shelf.Shelf.Far instead']),
    ('a function that only the app has', [NATIVE, C_DEP, CLOSED, ('shelf_c/package.blood', ', common: Link { c_sources: ["shelf.c"] }', '')], ['shelf_c calls shelf_twice, which no guest has', 'keeper_guest -> shelf_c']),
    ('the system in the guest', SYSTEM, ['it asks the system for', 'open', 'std.sys.Host']),
    ('a service that nobody provides', [(GUEST, FAR, '{')], ['shelf.Shelf', 'The app can answer shelf.Shelf: provide shelf.Shelf.Far in keeper_guest']),
    ('a guest that does not say what it needs', [NOT_SAID], ['keeper.wasm asks for shelf.Shelf.take, but its guest_needs does not say so']),
    ('the same, and the app does not have it', [NOT_SAID, HAS_NOTHING], ['keeper.wasm asks for shelf.Shelf, but its guest_needs does not say so']),
    ('an app that lacks a service', [HAS_NOTHING], ['keeper.wasm needs shelf.Shelf.take, which the app does not have']),
    ('a service that the app says it has, and forgot to answer', [answers('if id == 0 { shelf.Shelf.reply(id, mut ask, beside)? } else { [] }')], [TAKE, PUT, 'hand it to shelf.Shelf.reply where keeper.check.main answers']),
    ('one operation that is not answered, though no guest asks for it', [answers('if shelf.Shelf.answers(id) && id != shelf.Shelf.ops()[1].id { shelf.Shelf.reply(id, mut ask, beside)? } else { [] }')], [PUT]),
    ('a service that another one stands before', [answers('if id > 0 { [1] } else { shelf.Shelf.reply(id, mut ask, beside)? }')], [TAKE, PUT]),
    ('a question that nobody answers on the thread of the windows', FRONT + [NO_FRONT], [TAKE, PUT]),
    ('an app that does something before it answers', [answers('let _ = shelf.Shelf.put("x"); shelf.Shelf.reply(id, mut ask, beside)?')], ['whoever answers shelf.Shelf.take uses a service before the question is with S.reply']),
    ('a guest that cannot be called', [(GUEST, '@export("guest_call")', '@export("guest_other")')], ['our interpreter cannot run it: it has no function guest_call']),
    ('a guest without a line to the host', [(GUEST, None, 'namespace keeper_guest\n\n@export("guest_call")\npub fn guest_call(n: u32) -> u32 { n }\n'), (MANIFEST, '        Dep { name: "guest_side", allow_ffi: true }\n', '')],
     ['keeper_guest does not use guest_side']),
    ('a guest that Blood refuses', [(GUEST, 'guest_side.told(n)', 'nowhere(n)')], ['nowhere']),
    ('one of two guests', [(APP, '"keeper.wasm": "keeper_guest"', '"a.wasm": "keeper_guest", "b.wasm": "nobody"')], ['b.wasm: Blood knows no package nobody']),
    ('a program that checks nothing', [('keeper/check.blood', 'guest_check.run(keeper.has().view_of()) { id, mut ask, beside => keeper.answer(id, mut ask, beside) }', '0')], ['keeper.check.main did not come to its end; is it guest_check.run?']),
    ('a word that means nothing', [(APP, '"host"', '"hosts"')], ['"hosts" means nothing here']),
    ('no guests', [(APP, '{ "keeper.wasm": "keeper_guest" }', '{}')], ['"guests" is missing']),
    ('a guest that would lie elsewhere', [(APP, 'keeper.wasm', '../keeper.wasm')], ['a guest is "FILE.wasm": "package"']),
    ('an app.json that is none', [(APP, '"guests": ', '')], ['app.json']),
    ('an id that is none', [(APP, 'dev.blood.test-keeper', '../keeper')], ['"../keeper" is no id']),
    ('a system that cannot be packed for', [(APP, '"host"', '"on": "freebsd", "host"')], ['cannot be packed yet']),
]


def says(path, text):
    """A program that says only this."""
    path += '.cmd' if WINDOWS else ''
    with open(path, 'w') as f:
        f.write(f'@echo {text}\n' if WINDOWS else f'#!/bin/sh\necho {text}\n')
    os.chmod(path, 0o755)
    return path


def for_windows(app, case):
    """The archive, and the app in it, from another folder."""
    code, said = pack('build', app, '--on', 'windows', '--with', app + '/app.json')
    name = 'test keeper-windows-x64'
    archive = f'{MADE}/{name}.zip'
    if code:
        return case('an archive for Windows', False, said)
    with open(archive, 'rb') as f:
        first = f.read()
    # Letters of another country, as names of people have.
    there = ROOT + '/.scratch/pack/test 别处 elsewhere'
    shutil.rmtree(there, ignore_errors=True)
    with zipfile.ZipFile(archive) as z:
        got = {i.filename: i.date_time for i in z.infolist()}
        z.extractall(there)
    case('an archive for Windows', got == {f'{name}/{n}': (1980, 1, 1, 0, 0, 0) for n in ('test keeper.exe', 'keeper.wasm', 'app.json', 'vcruntime140.dll')}, f'{said}{got}')
    case('it says what it needs', 'it brings along vcruntime140.dll' in said.lower() and re.search(r'it needs of Windows: .*KERNEL32\.dll', said) is not None and 'program for a terminal' in said, said)
    here = f'{there}/{name}'
    done = subprocess.run([here + '/test keeper.exe'], cwd='C:\\', stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    case('the app finds its guest, wherever it was unpacked', done.returncode == 0 and done.stdout.strip() == 'it says thing 42', done.stdout)
    code, said = pack('build', app, '--on', 'windows', '--with', app + '/app.json')
    with open(archive, 'rb') as f:
        case('the same app is the same archive', code == 0 and f.read() == first, said)

    # Libraries: C programs, for what counts is what stands in the file.
    a = packer.App(app)
    a.out, a.files = there, there + '/files'
    os.makedirs(a.files)
    cc = packer.compiler()
    for file, text in {'own.c': '__declspec(dllexport) int own(void) { return 1; }', 'uses.c': '__declspec(dllimport) int own(void); int main(void) { return own(); }',
                       'late.c': '#include <windows.h>\nint main(void) { return MessageBoxW(0, 0, 0, 0); }'}.items():
        with open(f'{there}/{file}', 'w') as f:
            f.write(text)

    def made(*words):
        subprocess.run([cc, '-fuse-ld=lld', *words], cwd=there, check=True, stdout=subprocess.DEVNULL)

    def tried(program):
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                archive = a.for_windows(f'{there}/{program}')
            with zipfile.ZipFile(archive) as z:
                return [n.split('/')[1] for n in z.namelist()]
        except packer.Wrong as e:
            return str(e)

    made('-shared', '-o', 'own.dll', 'own.c')
    made('-o', 'uses.exe', 'uses.c', 'own.lib')
    got = tried('uses.exe')
    case('a library that is no part of Windows', 'needs own.dll, which is no part of Windows' in got, got)
    shutil.copy(there + '/own.dll', a.files)
    got = tried('uses.exe')
    case('unless it lies beside', isinstance(got, list) and got[:2] == ['test keeper.exe', 'own.dll'], got)
    made('-fms-runtime-lib=dll_dbg', '-o', 'debug.exe', 'late.c', '-luser32')
    got = tried('debug.exe')
    case('a runtime for debugging', 'which is for debugging and may not be given to others' in got, got)
    made('-fms-runtime-lib=static', '-Wl,/delayload:user32.dll', '-o', 'late.exe', 'late.c', '-luser32', '-ldelayimp')
    with open(there + '/late.exe', 'rb') as f:
        machine, console, wanted = packer.windows_program(f.read())
    case('what is only loaded later counts too', machine == 'x64' and console and 'user32.dll' in [n.lower() for n, _ in wanted], wanted)
    with open(there + '/text.exe', 'w') as f:
        f.write('MZ and nothing more')
    got = tried('text.exe')
    case('a file that is no program', 'no program for a Windows of 64 bits' in got, got)
    redist = os.environ.pop('VCToolsRedistDir')
    made('-fms-runtime-lib=dll', '-o', 'uses.exe', 'uses.c', 'own.lib')
    got = tried('uses.exe')
    os.environ['VCToolsRedistDir'] = redist
    case('no runtime to bring along', 'VCRUNTIME140.dll' in got and 'vcvars64.bat' in got, got)

    code, said = pack('build', app, '--on', 'windows', BLOOD_CC=says(there + '/old-clang', '0'))
    case('an old compiler, with which guests would be slow', code == 1 and 'needs clang 19 or newer' in said and 'is older' in said, said)
    code, said = pack('build', app, '--on', 'windows', BLOOD_CC=says(there + '/other-clang', '1'))
    case('a compiler that makes no Wasm', code == 1 and 'makes no Wasm' in said, said)
    code, said = pack('build', app, '--on', 'linux')
    case('an app for Linux, here', code == 1 and 'an app for Linux is made on Linux' in said, said)
    code, said = pack('build', app, '--on', 'windows', '--device')
    case('a device of Apple with Windows', code == 1 and 'are for the systems of Apple' in said, said)
    fresh([(APP, '"test keeper"', '"con"')])
    code, said = pack('build', app, '--on', 'windows')
    case('a name that no file can have there', code == 1 and 'Windows has no files that are called "con"' in said, said)
    fresh([])
    shutil.rmtree(there)


def for_android(app, case):
    """The app for a phone: what is in it, what it asks of a phone, and that it runs, where there is one."""
    import android
    code, said = pack('build', app, '--on', 'android')
    case('no program for Android', code == 1 and '"android" is missing' in said, said)
    old = ROOT + '/.scratch/pack/test old ndk'
    os.makedirs(old + '/toolchains/llvm/prebuilt/here/bin', exist_ok=True)
    says(old + '/toolchains/llvm/prebuilt/here/bin/clang', '0')
    fresh(PHONE)
    code, said = pack('build', app, '--on', 'android', ANDROID_NDK_HOME=old)
    case('an old NDK, with which guests would be slow', code == 1 and 'needs an NDK with clang 19 or newer' in said and 'ndk is older' in said, said)
    code, said = pack('build', app, '--on', 'android', ANDROID_NDK_HOME=WORKSPACE)
    case('a folder that is no NDK', code == 1 and 'is no NDK' in said, said)
    code, said = pack('build', app, '--on', 'android', ANDROID_HOME=WORKSPACE + '/nowhere')
    case('no SDK', code == 1 and 'needs the SDK of Android' in said and 'ANDROID_HOME says where it is' in said, said)
    try:
        packer.android_compiler()
    except packer.Wrong as e:
        print(f'the rest for Android was left out: {e}')
        return fresh([])
    for words, answer in [(('--device',), 'are for the systems of Apple'), (('--there',), '--there goes with --on android --run')]:
        code, said = pack('build', app, '--on', 'android', *words)
        case(f'{words[0]} with Android', code == 1 and answer in said, said)
    fresh(PHONE[:2] + [(APP, '"dev.blood.test-keeper"', '"dev.blood.test-keeper", "android": "../../android/keeper_phone"')])
    code, said = pack('build', app, '--on', 'android')
    case('an id that Android does not take', code == 1 and 'Android takes no "dev.blood.test-keeper" as an id' in said, said)
    fresh(PHONE[:2] + [(APP, '"host"', '"android": "../nowhere", "host"')])
    code, said = pack('build', app)
    case('a program for Android that is not there', code == 1 and 'there is no package in' in said and '"android" names' in said, said)

    fresh(PHONE)
    code, said = pack('build', app, '--on', 'android', '--with', app + '/keeper.txt')
    case('a file to put beside that is not there', code == 1 and 'there is no ' in said, said)
    code, said = pack('build', app, '--on', 'android', '--with', app + '/app.json')
    apk = MADE + '/test keeper.apk'
    if code:
        return case('an app for Android', False, said)
    with zipfile.ZipFile(apk) as z:
        got = {n for n in z.namelist() if not n.startswith('META-INF/')}
        inside, plain = z.read('assets/keeper.wasm'), z.getinfo('lib/arm64-v8a/libapp.so').compress_type == zipfile.ZIP_STORED
    with open(MADE + '/files/keeper.wasm', 'rb') as f:
        case('an app for Android', got == {'AndroidManifest.xml', 'resources.arsc', 'classes.dex', 'assets/keeper.wasm', 'assets/app.json', 'lib/arm64-v8a/libapp.so'} and inside == f.read() and plain, f'{said}{got}')
    case('it says what it needs', 'it needs Android 9 (API 28) or newer on arm64, and of the system: libc.so' in said and 'signed with the key for debugging' in said
         and 'only in the app, for they call C or the system: android, guest_android, guest_vm, jni, shelf_c\n' in said, said)
    told = subprocess.run([android.tool('aapt2'), 'dump', 'badging', apk], capture_output=True, text=True).stdout
    case('its name and id', "package: name='dev.blood.test_keeper'" in told and "application: label='test keeper'" in told and "minSdkVersion:'28'" in told, told)
    with open(apk, 'rb') as f:
        first = f.read()
    code, said = pack('build', app, '--on', 'android', '--with', app + '/app.json')
    with open(apk, 'rb') as f:
        case('the same app is the same file', code == 0 and f.read() == first, said)

    # What stands in the libraries: small ones in C.
    there = ROOT + '/.scratch/pack/test libraries'
    shutil.rmtree(there, ignore_errors=True)
    os.makedirs(there)
    ndk = android.ndk()
    cc = os.path.join(glob.glob(glob.escape(ndk) + '/toolchains/llvm/prebuilt/*/bin')[0], 'clang')

    def tried(text, *words, also=(), api=28):
        with open(there + '/uses.c', 'w') as f:
            f.write(text)
        subprocess.run([cc, f'--target=aarch64-linux-android{api}', '-shared', '-o', 'libuses.so', 'uses.c', '-Wl,-soname,libuses.so', *words], cwd=there, check=True)
        with zipfile.ZipFile(there + '/one.apk', 'w') as z:
            for n in ('libuses.so', *also):
                z.write(f'{there}/{n}', 'lib/arm64-v8a/' + n)
        try:
            return packer.android_needs(there + '/one.apk', ndk, 28)
        except packer.Wrong as e:
            return str(e)

    got = tried('#include <math.h>\ndouble uses(double x) { return sin(x); }', '-lm')
    case('a library with nothing wrong', isinstance(got, list) and 'libm.so' in got, got)
    got = tried('int own(void) { return 1; }', '-Wl,-soname,libown.so')
    os.rename(there + '/libuses.so', there + '/libown.so')
    uses = 'int own(void); int uses(void) { return own(); }'
    got = tried(uses, '-L.', '-lown')
    case('a library that no phone has', 'the app needs libown.so, which is neither in it nor a part of Android 9' in got, got)
    got = tried(uses, '-L.', '-lown', also=('libown.so',))
    case('unless it is in the app', isinstance(got, list) and 'libown.so' not in got, got)
    got = tried(uses)
    case('a function that nobody has', 'libuses.so uses own, which Android 9 does not have' in got, got)
    got = tried('#include <stdlib.h>\n#include <spawn.h>\n#include <unistd.h>\nint uses(int fd) { return close_range(fd, fd, 0); }', api=35)
    case('a function of newer phones', 'uses close_range, which Android 9 does not have' in got, got)
    got = tried('int own(void) { return 1; }', '-Wl,-z,max-page-size=4096')
    case('one for pages of 4 KB', 'is laid out for pages of 4 KB' in got, got)
    shutil.rmtree(there)

    # On the machine that WINDOWS_SSH names, or on what is connected here.
    far = bool(os.environ.get('WINDOWS_SSH'))
    if far or '\tdevice' in subprocess.run([os.path.join(android.SDK, 'platform-tools', 'adb'), 'devices'], capture_output=True, text=True).stdout:
        code, said = pack('build', app, '--on', 'android', '--run', *(['--there'] if far else []))
        case('it finds its guest on a phone', code == 0 and 'keeper: it says thing 42, fast' in said and 'keeper: no other' in said, said)
        android.Device(far).adb('uninstall', 'dev.blood.test_keeper')
    else:
        print('there is no phone here, and WINDOWS_SSH names no machine with one: the app for Android was not started')

    fresh(PHONE + [(APP, '"host": "keeper.main", ', '')])
    code, said = pack('build', app)
    case('an app that is only for Android, for something else', code == 1 and '"host" is missing, the program for program' in said, said)
    code, said = pack('build', app, '--on', 'android')
    case('and for Android', code == 0, said)
    fresh([])
    # What follows compares with the program of this machine.
    code, said = pack('build', app)
    case('after that the program of this machine again', code == 0, said)


def for_linux(app, case):
    """The archive, and the app in it, from another folder and by another name."""
    code, said = pack('build', app, '--on', 'linux', '--with', app + '/app.json')
    name = 'test keeper-linux-' + packer.ARCHES[os.uname().machine]
    archive = f'{MADE}/{name}.tar.gz'
    if code:
        return case('an archive for Linux', False, said)
    with open(archive, 'rb') as f:
        first = f.read()
    with tarfile.open(archive) as tar:
        got = {m.name[len(name) + 1:]: (m.mode, m.uid, m.uname, m.mtime) for m in tar if m.name.startswith(name + '/')}
        there = os.path.expanduser('~/.cache/pack test elsewhere')
        shutil.rmtree(there, ignore_errors=True)
        tar.extractall(there, filter='data')
    plain = (0, '', 0)
    case('an archive for Linux', got == {'bin/test keeper': (0o755, *plain), 'share/test keeper/keeper.wasm': (0o644, *plain), 'share/test keeper/app.json': (0o644, *plain),
                                         'share/applications/dev.blood.test-keeper.desktop': (0o644, *plain)}, f'{said}{got}')
    case('it says what it needs', re.search(r'it needs glibc 2\.\d+ or newer, and of the system: nothing', said) is not None and archive in said, said)
    here = f'{there}/{name}'
    done = subprocess.run([here + '/bin/test keeper'], cwd='/', stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    case('the app finds its guest, wherever it was unpacked', done.returncode == 0 and done.stdout.strip() == 'it says thing 42', done.stdout)
    os.symlink(here + '/bin/test keeper', there + '/keeper')
    done = subprocess.run([there + '/keeper'], cwd='/', stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    case('also by a link', done.returncode == 0 and done.stdout.strip() == 'it says thing 42', done.stdout)
    with open(here + '/share/applications/dev.blood.test-keeper.desktop') as f:
        entry = f.read()
    case('its entry in the menu', entry == '[Desktop Entry]\nType=Application\nName=test keeper\nExec="test keeper"\nTerminal=false\nStartupWMClass=dev.blood.test-keeper\n', entry)
    code, said = pack('build', app, '--on', 'linux', '--with', app + '/app.json')
    with open(archive, 'rb') as f:
        case('the same app is the same archive', code == 0 and f.read() == first, said)
    # A library that only this machine has.
    with open(there + '/own.c', 'w') as f:
        f.write('int own(void) { return 1; }\n')
    with open(there + '/uses.c', 'w') as f:
        f.write('int own(void); int main(void) { return own(); }\n')
    subprocess.run([packer.compiler(), '-shared', '-o', there + '/libown.so', there + '/own.c'], check=True)
    subprocess.run([packer.compiler(), '-o', there + '/uses', there + '/uses.c', there + '/libown.so'], check=True)
    try:
        packer.App(app).for_linux(there + '/uses')
        said = 'nothing'
    except packer.Wrong as e:
        said = str(e)
    case('a library that no other machine has', 'needs libraries that no other machine has' in said and 'libown.so' in said, said)
    old = says(there + '/old-clang', '0')
    code, said = pack('build', app, '--on', 'linux', BLOOD_CC=old)
    case('an old compiler, with which guests would be slow', code == 1 and 'needs clang 19 or newer' in said and 'old-clang is older' in said, said)
    code, said = pack('build', app, '--on', 'ios')
    case('an app for a phone of Apple, here', code == 1 and 'an app for ios is made on a Mac' in said, said)
    code, said = pack('build', app, '--on', 'linux', '--device')
    case('a device of Apple with Linux', code == 1 and 'are for the systems of Apple' in said, said)
    shutil.rmtree(there)


def main():
    # Copies of an earlier time, whose packages may be elsewhere now.
    for old in ('core', 'guest', 'caps'):
        shutil.rmtree(f'{WORKSPACE}/{old}', ignore_errors=True)
    os.makedirs(WORKSPACE, exist_ok=True)
    with open(WORKSPACE + '/workspace.blood', 'w') as f:
        with open(OURS + '/workspace.blood') as g:
            toolchain = re.search(r'toolchain: "[^"]*"', g.read())[0]
        f.write(f'Workspace {{ members: ["core/*", "guest/*", "apps/*"], {toolchain} }}\n')
    ours('guest_side', 'guest_check')
    # there.py names a store for this checkout. This is another workspace.
    os.environ.pop('BLOOD_DB', None)
    app, wrong = WORKSPACE + '/apps/keeper', []

    def case(name, ok, said):
        print(('ok    ' if ok else 'WRONG ') + name, flush=True)
        if not ok:
            wrong.append(name)
            print(said, flush=True)

    fresh([])
    code, said = pack('build', app)
    ran = subprocess.run([MADE + '/test keeper' + EXE, MADE + '/files/keeper.wasm'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) if code == 0 else None
    case('an app and its guest', code == 0 and ran.returncode == 0 and ran.stdout.strip() == 'it says thing 42' and 'only in the app, for they call C or the system: guest_vm, shelf_c' in said
         and re.search(r'keeper.wasm: \d+ bytes, of .*\bkeeper_guest \d+', said) is not None and 'is not the one' not in said, said + (ran.stdout if ran else ''))
    if code:
        # Then nothing below means anything.
        return 1
    if LINUX:
        for_linux(app, case)
    elif WINDOWS:
        for_windows(app, case)
    else:
        code, said = pack('build', app, '--on', 'macos')
        inside = MADE + '/test keeper.app/Contents'
        ran = subprocess.run([inside + '/MacOS/test keeper', inside + '/Resources/keeper.wasm'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) if code == 0 else None
        case('the same as an app for the Mac', code == 0 and ran.returncode == 0 and ran.stdout.strip() == 'it says thing 42', said + (ran.stdout if ran else ''))
        code, said = pack('build', app, '--on', 'windows')
        case('an app for Windows, here', code == 1 and "scripts/there.py windows --get '.scratch/pack/test keeper' python scripts/pack.py build '.scratch/pack test/apps/keeper' --on windows" in said, said)
        code, said = pack('build', app, '--on', 'linux')
        case('an app for Linux, here', code == 1 and "made on Linux" in said and "scripts/there.py linux --get '.scratch/pack/test keeper' scripts/pack.py build '.scratch/pack test/apps/keeper' --on linux" in said, said)
        for_android(app, case)
    shipped = ROOT + '/.scratch/pack/test shipped.ops'
    shutil.copy(MADE + '/test keeper.ops', shipped)
    old_app = ROOT + '/.scratch/pack/test shipped' + EXE
    shutil.copy(MADE + '/test keeper' + EXE, old_app)
    guest = MADE + '/files/keeper.wasm'
    code, said = pack('guest', app, '--for', shipped)
    case('an update for an app that was shipped', code == 0, said)
    looked = run(MADE + '/work/check' + EXE, guest)[1]
    case('guests run on the fast loop', looked.startswith('loop fast\n'), looked)

    case('it says how many operations it asks for', 'it asks for 1 of the 2 operations' in said, said)

    # What the app does with files that pack.py did not write like this.
    other = ROOT + '/.scratch/pack/test other.wasm'

    def opened(data):
        with open(other, 'wb') as f:
            f.write(data)
        return run(old_app, other)

    with open(MADE + '/work/keeper_guest.symbols.wasm', 'rb') as f:
        bare, _ = guest_pack.pack(f.read())
    got = opened(bare)
    case('a guest without the section is asked, and opened', got == (0, 'it says thing 42'), got)
    got = opened(guest_pack.with_needs(bare, []))
    case('a guest that asks for what it did not say', got[0] == 1 and 'which is not among those that it said it needs' in got[1], got)
    got = opened(bare + guest_pack.section('blood.needs', b'\x09\0\0\0'))
    case('a damaged section', got == (1, 'refused, it does not say what it needs'), got)

    fresh([('keeper/main.blood', '{ shelf.Shelf.ops() }', '{ [o.clone() for o in shelf.Shelf.ops() if o.name != "shelf.Shelf.put"] }')])
    code, said = pack('build', app)
    got = run(MADE + '/test keeper' + EXE, guest) if code == 0 else None
    case('an app that lacks what the guest never asks for', got == (0, 'it says thing 42'), f'{said}{got}')

    # Only what is missing is named, and nothing is done to find out.
    fresh([answers('if shelf.Shelf.answers(id) && id != shelf.Shelf.ops()[1].id { shelf.Shelf.reply(id, mut ask, beside)? } else { [] }')])
    code, said = pack('guest', app)
    case('one operation that is not answered is named alone', code == 1 and PUT in said and TAKE not in said, said)
    fresh(FRONT)
    code, said = pack('build', app)
    case('questions that go on to the thread of the windows', code == 0, said)

    fresh(MORE)
    code, said = pack('guest', app, '--for', shipped)
    got = run(old_app, guest) if code == 0 else None
    case('a service that has grown, for a shipped app: it runs there', got == (0, 'it says thing 42') and 'it asks for 1 of the 3' in said, f'{said}{got}')
    fresh(MORE + [COUNTS])
    code, said = pack('guest', app, '--for', shipped)
    case('a guest that asks for the new operation is not for a shipped app', code == 1 and 'that has no shelf.Shelf.count' in said and 'Shelf.put' not in said and 'Shelf.take' not in said, said)
    code, said = pack('build', app)
    got = (run(MADE + '/test keeper' + EXE, guest), run(old_app, guest)) if code == 0 else None
    case('it runs in the new app, and the shipped one refuses it', got == ((0, 'it says thing 54'), (1, 'refused, it needs [shelf.Shelf.count]')), f'{said}{got}')

    fresh(MORE + ASKS)
    code, said = pack('guest', app, '--for', shipped)
    got = run(old_app, guest) if code == 0 else None
    case('a guest that tries does without it in a shipped app', got == (0, 'it says thing 42') and 'it can do without shelf.Shelf.count' in said
         and f'in the app of {shipped} it does without shelf.Shelf.count' in said and 'in this app' not in said, f'{said}{got}')
    code, said = pack('build', app)
    got = run(MADE + '/test keeper' + EXE, guest) if code == 0 else None
    case('and uses it in the new one', got == (0, 'it says thing 54'), f'{said}{got}')
    # Asked in one place, and used in another without: once right behind the question, once in another function and package.
    guarded = [(ASKS[0][0], ASKS[0][1], ASKS[0][2].replace('(shelf.Shelf.Try.count() ?? 1)', 'if shelf.Shelf.Has.count() { shelf.Shelf.count() } else { 1 }'))]
    elsewhere = [(GUEST, 'stock.first(guest_side.told(n))', 'stock.first(guest_side.told(n) + shelf.Shelf.count())')]
    for name, changes, at in [('a use behind Has', MORE + ASKS[1:] + guarded, 'apps/stock/stock.blood:3'), ('a use in another function', MORE + ASKS + elsewhere, 'apps/keeper_guest/guest.blood:8')]:
        fresh(changes)
        code, said = pack('build', app)
        case(name + ', without asking', code == 1 and 'asks whether there is shelf.Shelf.count, and uses it without asking too' in said and 'Use shelf.Shelf.Try.count everywhere' in said
             and [x.strip() for x in said.splitlines() if x.startswith('  ')] == [at] and not os.path.exists(MADE + '/files'), said)
    wanted = (APP, '"host"', '"needs": ["shelf.Shelf.count"], "host"')
    fresh(MORE + ASKS + elsewhere + [wanted])
    code, said = pack('build', app)
    got = (run(MADE + '/test keeper' + EXE, guest), run(old_app, guest)) if code == 0 else None
    case('unless the app says that it is needed', got == ((0, 'it says thing 68'), (1, 'refused, it needs [shelf.Shelf.count]')), f'{said}{got}')
    code, said = pack('guest', app, '--for', shipped)
    case('and then it is not for a shipped app', code == 1 and 'that has no shelf.Shelf.count' in said, said)
    # One that only wants to know.
    fresh(MORE + ASKS[1:] + [(ASKS[0][0], ASKS[0][1], ASKS[0][2].replace('(shelf.Shelf.Try.count() ?? 1)', 'if shelf.Shelf.Has.count() { 5 } else { 1 }'))])
    code, said = pack('guest', app, '--for', shipped)
    got = run(old_app, guest) if code == 0 else None
    case('one that only asks', got == (0, 'it says thing 42') and 'it can do without shelf.Shelf.count' in said, f'{said}{got}')
    before = ROOT + '/.scratch/pack/test before.ops'
    with open(shipped) as f, open(before, 'w') as g:
        g.writelines(line for line in f if 'crossing.Offers' not in line)
    code, said = pack('guest', app, '--for', before)
    case('an app from before one could ask', code == 1 and 'that has no crossing.Offers.has' in said and 'Shelf' not in said, said)
    fresh(MORE + ASKS[:3])
    code, said = pack('guest', app)
    case('a guest that asks, and does not say so', code == 1 and 'keeper.wasm asks for crossing.Offers, but its guest_needs does not say so' in said, said)
    fresh(MORE + ASKS[:2])
    code, said = pack('guest', app)
    case('a guest that asks nobody', code == 1 and 'The app can answer crossing.Offers: provide crossing.Offers.Far in keeper_guest' in said, said)

    for name, changes, words in MISTAKES:
        # Something of an earlier time, which must not be taken for the new one.
        os.makedirs(MADE + '/files', exist_ok=True)
        with open(MADE + '/files/keeper.wasm', 'w') as f:
            f.write('old')
        fresh(changes)
        code, said = pack('build', app)
        # A mistake in app.json is found before anything is touched.
        kept = os.path.exists(MADE + '/files') and not said.replace(os.sep, '/').startswith(app.replace(os.sep, '/'))
        case(name, code == 1 and all(w in said for w in words) and 'Traceback' not in said and not kept, f'exit {code}\n{said}')

    fresh([('shelf/shelf.blood', 'take(n: u32)', 'take(n: u64)'), ('stock/stock.blood', 'take(n + 1)', 'take((n + 1).to_u64())'), ('shelf_c/shelf.blood', 'fn take(n: u32) -> str { "thing ${Wood.twice(n)}" }', 'fn take(n: u64) -> str { "thing ${Wood.twice(n.to_u32())}" }')])
    code, said = pack('guest', app, '--for', shipped)
    case('an update that asks an older app for something new', code == 1 and 'cannot go to the app of' in said and 'shelf.Shelf.take (there is one, but with other types)' in said and 'Shelf.put' not in said, said)
    code, said = pack('guest', app)
    case('the same for the app of now', code == 0, said)
    code, said = pack('guest', app, '--for', app + '/app.json')
    case('something that no app has written', code == 1 and 'does not say what an app has' in said, said)

    code, said = pack('guest', app, BLOOD_WASM_LD=WORKSPACE + '/nowhere')
    case('no linker', code == 1 and f'guests need wasm-ld {20 if LINUX else 23} or newer' in said and 'nowhere does not start' in said, said)
    old = says(WORKSPACE + '/old-ld', 'LLD 19.1.0')
    code, said = pack('guest', app, BLOOD_WASM_LD=old)
    case('an old linker', code == 1 and 'is LLD 19.1.0' in said, said)
    code, said = pack('guest', WORKSPACE + '/apps/shelf')
    case('a folder that is no app', code == 1 and 'there is no' in said and 'app.json' in said, said)
    code, said = pack('build', app, '--device')
    case('a plain program for a device', code == 1 and '--device, --profile and --run are for apps' in said, said)

    fresh([(APP, 'keeper.wasm', 'other.wasm')])
    code, said = pack('guest', app)
    case('a guest with another name leaves no old one', code == 0 and os.listdir(MADE + '/files') == ['other.wasm'], said)
    print(f'{len(wrong)} wrong')
    return 1 if wrong else 0
