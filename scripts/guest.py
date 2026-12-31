#!/usr/bin/env python3
"""The guest runtime (an experiment): apps compiled to Wasm and our interpreter for them, guest/vm.

    scripts/guest.py gen                     writes the loop from gen/guest_vm/gen.py and forms.txt
    scripts/guest.py check                   that the loop is what the generator writes; blood check and test
    scripts/guest.py spec [NAME ...]         the official tests of WebAssembly 1.0, 2.0 and 3.0 in both loops; needs wast2json of WABT, in PATH or
                                             named by WAST2JSON, and fetches the tests the first time. scripts/guest_spec.py -h has more
    scripts/guest.py fuzz [ROUNDS]           damaged modules, made from those of the official tests, in both loops; after spec. scripts/guest_fuzz.py -h
    scripts/guest.py guests                  compiles probes/guest_sqlite and probes/guest_complex to .scratch/guest/files
    scripts/guest.py bench [ROUNDS] [--with PROGRAM ...]
                                             first frame, frames and inserts on this machine. PROGRAM is another build of
                                             guest_bench, from keep; they run in turn, so that load on the machine meets both
    scripts/guest.py keep NAME               builds guest_bench and keeps it as .scratch/guest/NAME, to compare later work with
    scripts/guest.py profile [GUEST] [SECONDS]
                                             which instructions the time goes to (macOS, `sample`)
    scripts/guest.py asm [INSTRUCTION ...]   the machine code of these arms of the loop, by the names of gen.py; none: how long each is
    scripts/guest.py natives [ROUNDS] [APP]  whether what the interpreter does itself, by guest/vm/natives.tsv, is what the functions of a guest do that was compiled here: the same calls, and
                                             then both memories have to be the same. Before a print goes into that table. APP: e2e/gallery_twin, or another with a guest
    scripts/guest.py field [DEVICE]          everything that goes wrong in real apps, run in a guest and compared with the same code run natively
    scripts/guest.py field android [--there] the same in an app for Android, on a device or an emulator here, or on the machine that WINDOWS_SSH names. The app is taken away again
    scripts/guest.py notes [COUNT]           e2e/notes/app native and as a guest, both with the SQLite of the host, and what a call to the host costs
    scripts/guest.py reader                  apps/reader/app, a whole app, native and as a guest in the same native window: the same steps without a server, and every picture has to be the same
    scripts/guest.py reload                  how long it takes from saving a source of the Reader to seeing it in the app that runs, under `verx dev`, without a window; and that the open story and the words
                                             in the search stay. After reader. It changes two sources and puts them back
    scripts/guest.py gallery [PAGE ...]      every page of the gallery natively and as a guest, without a window: pressed, typed in, scrolled and dragged, and after each step all views have to be the same;
                                             then the pages for the GPU, byte by byte on the one of this machine. A page alone says what was done
    scripts/guest.py broken [ROUNDS] [FROM]  every page of the gallery as a guest whose messages are damaged on their way, without a window: nothing may end the app or hold it up. A finding is
                                             repeated with .scratch/pack/GalleryTwin/GalleryTwin .scratch/pack/GalleryTwin/files/gallery.wasm broken FROM 1 PAGE
                                             Then the same with what two pages want of the GPU (`broken-gpu` in place of `broken`)
    scripts/guest.py own                     a guest that shows a PDF with the PDFView of this Mac, without a window: a control the app allows, one it does not, and values that are refused or damaged
    scripts/guest.py app --profile FILE      the gallery with the guests, for a device, by verx: .scratch/guest/ios-arm64/Gallery.app
    scripts/guest.py mac                     the gallery of this Mac with the guests: "UI Playground", opened on their page
    scripts/guest.py phone UDID [ROUNDS]     cold starts there, one new process for each line. Nobody else may be using the gallery there

field, notes, reader, gallery, own and broken take a turn of scripts/turn.py themselves, and only while they compile: start them without it. All the others go behind it, reload too, which compiles
until its end.
Compiling the guests needs Node, and wasm-ld 23 (brew install lld@23) or BLOOD_WASM_LD.
"""
import argparse
import contextlib
import glob
import os
import re
import shutil
import signal
import statistics
import subprocess
import sys
import tempfile
import threading
import time
from collections import Counter

import apple
import pack
import places

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORKSPACE = ROOT
OUT = ROOT + '/.scratch/guest'
FILES = OUT + '/files'
LOOP = WORKSPACE + '/guest/vm/run.blood'
GUESTS = ('sqlite', 'complex')
PACKAGES = ('guest/vm', 'apps/gallery/guest_trial', 'guest/check', 'probes/guest_bench', 'apps/gallery/guests')
APP = 'dev.blood.gallery'
# The official tests: from where, which state, which folders of it. Files that WABT cannot read in the newest state it can in the older ones.
SPEC = 'https://github.com/WebAssembly/spec.git'
SUITES = (('1.0', SPEC, '977f97014c962f7bd1291fcc6d28b41a924882bf', ('test/core',)), ('2.0', SPEC, 'fffc6e12fa454e475455a7b58d3b5dc343980c10', ('test/core', 'test/core/simd')),
          ('3.0', 'https://github.com/WebAssembly/testsuite.git', '8e2554a5363cfc97c12b99604cde12bd04c4e11c', ('.',)))
SHOWN = ('open', 'load', 'first', 'translate', 'settle', 'frame', 'twenty', 'worst')


def blood(*words, **options):
    env = dict(os.environ, BLOOD_CALLS='off', PATH=os.path.expanduser('~/.blood/bin') + os.pathsep + os.environ['PATH'], **options)
    done = subprocess.run(['blood', *words], cwd=WORKSPACE, env=env, capture_output=True, text=True)
    if done.returncode:
        sys.exit(f'blood {" ".join(words)}\n{done.stdout}{done.stderr}')
    return (done.stdout + done.stderr).strip()


def gen(out=None):
    subprocess.run([sys.executable, ROOT + '/gen/guest_vm/gen.py', *([out] if out else [])], check=True)


def check():
    with tempfile.TemporaryDirectory(dir=OUT) as fresh:
        gen(fresh)
        for name in ('run.blood', 'ops.blood', 'kernel.c'):
            with open(f'{fresh}/{name}') as a, open(f'{WORKSPACE}/guest/vm/{name}') as b:
                if a.read() != b.read():
                    sys.exit(f'guest/vm/{name} is not what the generator writes: scripts/guest.py gen')
    for package in PACKAGES:
        print(package, blood('check', package))
    print(blood('test', 'guest/vm'))
    path = program()
    for guest in GUESTS:
        if os.path.exists(f'{FILES}/guest_{guest}.wasm'):
            # With the code that was kept beside the file, and with all of it translated anew.
            for more in ([], ['fresh']):
                said = subprocess.run([path, FILES, guest, 'same', *more], capture_output=True, text=True).stderr.strip()
                print(guest, *more, 'in both loops:', said)
                if said != 'same':
                    sys.exit(1)


def spec(names):
    program()
    failed = False
    for version, source, state, folders in SUITES:
        to = f'{OUT}/suites/{version}'
        if not os.path.exists(to):
            with tempfile.TemporaryDirectory(dir=OUT) as fetched:
                git = ['git', '-C', fetched]
                subprocess.run([*git, 'init', '-q'], check=True)
                subprocess.run([*git, 'fetch', '-q', '--depth', '1', source, state], check=True)
                subprocess.run([*git, 'checkout', '-q', 'FETCH_HEAD'], check=True)
                os.makedirs(to + '.part', exist_ok=True)
                for folder in folders:
                    for path in glob.glob(f'{fetched}/{folder}/*.wast'):
                        shutil.copy(path, to + '.part')
            os.rename(to + '.part', to)
        print('WebAssembly', version, flush=True)
        there = [n for n in names if os.path.exists(f'{to}/{n}.wast')]
        if there or not names:
            failed |= subprocess.run([sys.executable, ROOT + '/scripts/guest_spec.py', to, *there]).returncode != 0
    sys.exit(failed)


def guests():
    os.makedirs(FILES, exist_ok=True)
    packages = pack.Packages(WORKSPACE)
    for name in GUESTS:
        if not os.path.isdir(f'{WORKSPACE}/probes/guest_{name}'):
            sys.exit(f'there is no probes/guest_{name} in this checkout')
        # These two are from before there were services: they call no host.
        data, _, found = pack.make_guest(packages, f'guest_{name}', OUT, allowed=())
        path = f'{FILES}/guest_{name}.wasm'
        with open(path, 'wb') as f:
            f.write(data)
        # What the engine of Node draws with it; ours has to draw the same.
        print_ = subprocess.run(['node', ROOT + '/scripts/guest_reference.mjs', path, name], check=True, capture_output=True, text=True).stdout.strip()
        with open(f'{FILES}/guest_{name}.print', 'w') as f:
            f.write(print_)
        print(f'{name}: {len(data)} bytes, run by the loop itself: {", ".join(found)}')
    # A function is translated when it is first called. One with an instruction we do not have would only be noticed by whoever gets there.
    path = program()
    for name in GUESTS:
        said = subprocess.run([path, FILES, name, 'whole'], capture_output=True, text=True).stderr.strip()
        if not said.endswith('0 functions refused') or '\n' in said:
            sys.exit(f'{name} has functions that our interpreter cannot run:\n{said}')
        # What an installer on a device would do too: the code of what is needed at the start is kept in a file beside it.
        said = subprocess.run([path, FILES, name, 'keep'], capture_output=True, text=True).stderr.strip()
        if said:
            sys.exit(f'{name}: {said}')
        print(f'{name}: {os.path.getsize(f"{FILES}/guest_{name}.kept")} bytes of code that was kept')
    # The galleries look for it here.
    shutil.copy(made('e2e/field/cmd/run').files + '/guest_field.wasm', FILES)


def made(app):
    """An app that scripts/pack.py makes, with its guests."""
    try:
        a = pack.App(f'{WORKSPACE}/{places.app(WORKSPACE, app)}')
        a.make_guests()
        return a
    except pack.Wrong as e:
        sys.exit(str(e))


def built(app):
    """The program of such an app and the folder of its guests. Only compiling them takes a turn of scripts/turn.py: what is done with them afterwards may take minutes, and hardly any memory."""
    if subprocess.run([sys.executable, ROOT + '/scripts/turn.py', sys.executable, ROOT + '/scripts/guest.py', 'make', app]).returncode:
        sys.exit(1)
    a = pack.App(f'{WORKSPACE}/{places.app(WORKSPACE, app)}')
    return f'{a.out}/{a.name}{pack.EXE}', a.files


def gallery(pages):
    """Every page of the gallery natively and as a guest: the same after each step."""
    program, files = built('e2e/gallery_twin')
    guest = files + '/gallery.wasm'
    runs = [pages] if pages else [[], ['gpu']]
    sys.exit(max(subprocess.run([program, guest, *r]).returncode for r in runs))


def natives(rounds, app):
    a = made(app)
    wrong = False
    for path in sorted(glob.glob(f'{a.out}/work/*.symbols.wasm')):
        made_of = f'{OUT}/natives.wasm'
        subprocess.run([sys.executable, ROOT + '/scripts/guest_natives.py', path, made_of], check=True)
        # The stack of a guest lies first, and its pointer begins at 1 MB.
        said = subprocess.run([program(), 'natives', made_of, str(rounds), str(1 << 20)], capture_output=True, text=True).stderr
        print(said, end='')
        wrong = wrong or 'NOT THE SAME' in said or said.count(': the same') < 2
    sys.exit(wrong)


def own():
    """A real guest and a control that the app around it brings, the PDFView of this Mac: what it may have, and what it may not."""
    program, files = built('e2e/pdf/cmd/macos')
    sys.exit(subprocess.run([program, files + '/pdf.wasm']).returncode)


def broken(rounds, start):
    from concurrent.futures import ThreadPoolExecutor
    program, files = built('e2e/gallery_twin')
    guest = files + '/gallery.wasm'
    with open(ROOT + '/apps/gallery/app/catalog.blood') as f:
        pages = re.findall(r'^\s*Page \{ id: "([a-z0-9_-]+)"', f.read(), re.M)
    if len(pages) < 20:
        sys.exit(f'only {len(pages)} pages found in apps/gallery/app/catalog.blood')

    def one(page, how='broken'):
        """What ended the program, with the number of the round, for each that did; and how many messages the windows took."""
        at, found, taken = start, [], 0
        while at < start + rounds:
            try:
                done = subprocess.run([program, guest, how, str(at), str(start + rounds - at), page], capture_output=True, timeout=60 + 5 * rounds)
                said, code = done.stderr.decode(errors='replace'), done.returncode
            except subprocess.TimeoutExpired as e:
                said, code = (e.stderr or b'').decode(errors='replace'), 'no end'
            taken += sum(map(int, re.findall(r': (\d+) taken', said)))
            begun = re.findall(r'^round \S+ (\d+)$', said, re.M)
            if code == 0:
                break
            if not begun:
                sys.exit(f'{page}: {said}')
            last = said.rsplit(f'round {page} {begun[-1]}\n', 1)[-1].strip()
            found.append(f'{how} {page} {begun[-1]}: ended with {code}: ' + last.split('\nbacktrace')[0][-300:])
            at = int(begun[-1]) + 1
        return found, taken
    with ThreadPoolExecutor(4) as pool:
        all_ = list(pool.map(one, pages))
    # Then only what is wanted of the GPU, done by the one of this machine: one after the other, for there is only one.
    painted = [one(page, 'broken-gpu') for page in ('shader', 'particles')]
    print(f'the GPU: {sum(n for _, n in painted)} damaged requests')
    all_ += painted
    findings = [x for found, _ in all_ for x in found]
    print('\n'.join(findings))
    print(f'{len(pages)} pages, {rounds} rounds each, {sum(n for _, n in all_)} damaged messages taken, {len(findings)} findings')
    sys.exit(bool(findings))


def notes(count):
    """The same app native and as a guest, both with the SQLite of the host: whether they read the same, and what it costs."""
    program, files = built('e2e/notes/cmd/native')
    sys.exit(subprocess.run([program, files + '/notes.wasm', str(count)]).returncode)


# Another picture for each: a story with its comments, one of them folded, far down in them, a little higher, at the top again, and as wide as a phone.
READER = ('press:150:260 wait:1000 picture:{0}1.png press:600:383 wait:1000 picture:{0}2.png wheel:700:500:40000 picture:{0}3.png wheel:700:500:38500 picture:{0}4.png wheel:700:500:0 picture:{0}5.png '
          'size:390:800 wait:1000 picture:{0}6.png')


def reader():
    import sqlite3
    program, files = built('e2e/reader/cmd/macos_play')
    here = OUT + '/reader'
    shutil.rmtree(here, ignore_errors=True)
    os.makedirs(here)
    guest = files + '/reader.wasm'

    def play(what, database, script):
        env = dict(os.environ, READER_OFFLINE='1', READER_PLAY=script)
        done = subprocess.run([program, what, database], cwd=here, env=env, capture_output=True, text=True, timeout=300)
        said = done.stdout + done.stderr
        if done.returncode or 'PROBLEM' in said or 'nothing to press' in said or 'no picture' in said:
            sys.exit(f'{what}: ended with {done.returncode}\n{said}')
        return said
    # The app makes its tables, and here is what a server would have said.
    play('native', 'first.db', '')
    with contextlib.closing(sqlite3.connect(here + '/first.db')) as db, db:
        for i in range(1, 41):
            db.execute('insert into stories (id, title, by, points, comments, at, url, words, kept) values (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                       (i, f'Story {i} ' + 'has a longer title than the others ' * (i % 3), f'ann{i}', i * 7, 1000 if i == 1 else 0, 1000000000 + i, f'https://example.org/{i}', 'Größe 你好\n\nTwo.' if i == 1 else '', i % 5 == 0))
            db.execute('insert into lists (name, place, story) values (?, ?, ?)', ('top', i, i))
        for i in range(1000):
            db.execute('insert into comments (story, place, id, depth, by, at, words) values (1, ?, ?, ?, ?, ?, ?)', (i, 100 + i, i % 9, f'bo{i}', 1000000000 + i, f'Comment {i}. ' + 'It goes on for a while. ' * (i * 7 % 23)))
    for ending in ('-wal', '-shm'):
        if os.path.exists(here + '/first.db' + ending):
            os.remove(here + '/first.db' + ending)
    for name, what in (('native', 'native'), ('guest', guest)):
        shutil.copy(here + '/first.db', f'{here}/{name}.db')
        print(f'{name}\n{play(what, name + ".db", READER.format(name))}')
    pictures = [open(f'{here}/native{i}.png', 'rb').read() for i in range(1, 7)]
    other = [i for i in range(1, 7) if pictures[i - 1] != open(f'{here}/guest{i}.png', 'rb').read()]
    # At the top again it is as it was; the others show that something happened at all.
    if other or pictures[1] != pictures[4] or len(set(pictures)) != 5:
        sys.exit(f'pictures {other} are others in the guest: {here}' if other else f'a step did nothing, or did not come back: {here}')
    print(f'6 pictures, the same in both: {here}')


# Each is saved while the app runs: its name, what verx has to say of it, the file, what is there and what comes there. The last one leaves a field out of what stays.
RELOADS = (('text', 'new words', 'pages', 'many(s.points, "point", "points"), s.by.clone(), ago(s.at, m.now), many(s.comments, "comment", "comments"), site', 'many(s.points, "point", "marks of readers"), s.by.clone(), ago(s.at, m.now), many(s.comments, "comment", "comments"), site'),
           ('class', 'new words', 'pages', '"w-full items-center gap-2") { mut u =>\n            u.text(std.text.join([p.clone()', '"w-full items-center gap-2 pl-6") { mut u =>\n            u.text(std.text.join([p.clone()'),
           ('logic', 'new guest', 'reader', '.Find(words) => m.words = words', '.Find(words) => { m.words = words; m.note = "" }'),
           ('mistake', 'error', 'pages', 'fn heading(m: Model', 'fn heading(m: Modell'),
           ('mended', 'new guest', 'pages', 'fn heading(m: Modell', 'fn heading(m: Model'),
           ('text', 'new words', 'pages', '"marks of readers"', '"★"'),
           ('left out', 'new guest', 'reader', '    pub words: str = ""', '    @crossing.Keeps(anew: true) pub words: str = ""'))


def reload():
    here, apps = OUT + '/reload', WORKSPACE + '/apps/reader'
    if not os.path.exists(OUT + '/reader/first.db'):
        sys.exit('there are no stories to show: scripts/guest.py reader')
    shutil.rmtree(here, ignore_errors=True)
    os.makedirs(here)
    shutil.copy(OUT + '/reader/first.db', here + '/live.db')
    # The app that has none of the guest's code in it, or each change would build the app again.
    with open(apps + '/verx.jsonc') as f, open(here + '/verx.jsonc', 'w') as to:
        text = f.read()
        if text.count('"cmd/macos"') != 1:
            sys.exit('apps/reader/verx.jsonc does not name cmd/macos')
        # No path of the file may lead out of the folder of the app: a link in there does.
        link = apps + '/.verx/follow'
        os.makedirs(os.path.dirname(link), exist_ok=True)
        if os.path.lexists(link):
            os.remove(link)
        os.symlink(WORKSPACE + '/e2e/reader/cmd/macos_follow', link)
        to.write(text.replace('"cmd/macos"', '".verx/follow"'))
    steps = ['press:150:376', 'type:190:70:Story_7', f'picture:{here}/0.png'] + [s for i in (n + 1 for n, r in enumerate(RELOADS) if r[1] != 'error') for s in ('follow:1:400000', f'picture:{here}/{i}.png')]
    env = dict(os.environ, READER_OFFLINE='1', READER_PLAY=' '.join(steps), PATH=os.path.expanduser('~/.blood/bin') + os.pathsep + os.environ['PATH'])
    sources = {name: f'{apps}/app/{name}.blood' for name in ('pages', 'reader')}
    before = {}
    for name, path in sources.items():
        with open(path) as f:
            before[name] = f.read()
    signal.signal(signal.SIGTERM, lambda *_: sys.exit('stopped'))
    guest = f'{apps}/.verx/dev/macos-arm64/Reader.app/Contents/Resources/reader.wasm'
    p = subprocess.Popen([places.verx(ROOT), 'dev', '-m', here + '/verx.jsonc', '-C', apps, '--', guest, here + '/live.db'], cwd=WORKSPACE, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    lines = []

    def read():
        for line in p.stdout:
            lines.append((time.time(), line.strip()))

    def wait(word, start):
        until = time.time() + 600
        while time.time() < until and p.poll() is None:
            for at, line in lines[start:]:
                if word in line:
                    return at, line
                if 'did not take' in line or 'error' in line:
                    break
            time.sleep(0.005)
        sys.exit(f'nothing said "{word}":\n' + '\n'.join(line for _, line in lines))
    threading.Thread(target=read, daemon=True).start()
    try:
        wait('type:', 0)
        time.sleep(3)
        for name, how, source, old, new in RELOADS:
            with open(sources[source]) as f:
                text = f.read()
            if text.count(old) != 1:
                sys.exit(f'{sources[source]} does not have {old} once')
            start, saved = len(lines), time.time()
            with open(sources[source], 'w') as f:
                f.write(text.replace(old, new))
            if how == 'error':
                time.sleep(1)
                while time.time() < saved + 60 and not any(' error' in line or 'error:' in line for _, line in lines[start:]):
                    time.sleep(0.05)
                time.sleep(3)
                if any('shown' in line for _, line in lines[start:]) or not any('error' in line for _, line in lines[start:]) or any('verx_word' in line for _, line in lines[start:]):
                    sys.exit('a mistake has to be told as it was written, and nothing else shown:\n' + '\n'.join(line for _, line in lines[start:]))
                print(f'{name:8} is told, and the app stays as it was', flush=True)
                continue
            seen, _ = wait('shown', start)
            _, said = wait(f'has its {how}', start)
            print(f'{name:8} {(seen - saved) * 1000:6.0f} ms from saving to seeing; {said.split(":: ")[-1]}', flush=True)
            if ('but words' in said) != (name == 'left out'):
                sys.exit('that is not what should stay')
            time.sleep(1.5)
    finally:
        for name, path in sources.items():
            with open(path, 'w') as f:
                f.write(before[name])
        p.terminate()
    with open(here + '/2.png', 'rb') as a, open(here + '/3.png', 'rb') as b:
        if a.read() != b.read():
            sys.exit('new words look other than when they are compiled: 2.png, 3.png')
    print(f'load {os.getloadavg()[0]:.0f}; how it looked: {here}')


def field_android(there):
    import android
    try:
        pack.android_compiler()
        a = made('e2e/field/cmd/plain')
        apk = a.make('android', ['--release'])
        a.start(apk, there)
    except pack.Wrong as e:
        sys.exit(str(e))
    device, name, seen = android.Device(there), 'dev.blood.guest_field', 0
    try:
        until = time.time() + 900
        while time.time() < until:
            log = device.log()
            said = [line.split('): ', 1)[-1] for line in log.split('\n') if re.search(r'\): field ', line)]
            print('\n'.join(said[seen:]), end='\n' if said[seen:] else '', flush=True)
            seen = len(said)
            if 'field over' in said:
                sys.exit(1 if any('WRONG' in x for x in said) or 'field loop fast' not in said else 0)
            if 'beginning of crash' in log or 'app_main is over' in log or not device.adb('shell', 'pidof ' + name + ' || true').strip():
                sys.exit('the app is gone\n' + log)
            time.sleep(3)
        sys.exit('it takes longer than a quarter of an hour')
    finally:
        device.adb('uninstall', name)


def field(device):
    """Everything that goes wrong in real apps, with e2e/field/cmd/guest: the same as natively, or an end that harms nobody else. On a device, with the gallery that `app` made."""
    if device:
        p = subprocess.Popen(['xcrun', 'devicectl', 'device', 'process', 'launch', '--console', '--terminate-existing', '--device', device, APP, 'guest', 'field'],
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        timer = threading.Timer(300, p.kill)
        timer.start()
        said = []
        for line in p.stdout:
            said.append(line.strip())
            print(line.rstrip(), flush=True)
        p.wait()
        timer.cancel()
        sys.exit(0 if 'field over' in said and not any('WRONG' in x for x in said) else 1)
    # The network of the system is Apple's there, and Blood's own elsewhere.
    program, files = built('e2e/field/cmd/run' if sys.platform == 'darwin' else 'e2e/field/cmd/plain')
    sys.exit(subprocess.run([program, files + '/guest_field.wasm']).returncode)


def packed(name):
    path = f'{FILES}/guest_{name}.wasm'
    if not os.path.exists(path):
        sys.exit(f'{path} is missing: scripts/guest.py guests')
    return path


def program(name='bench'):
    os.makedirs(OUT, exist_ok=True)
    path = f'{OUT}/{name}{pack.EXE}'
    blood('build', 'guest_bench.main', '--release', '--symbols', '-o', path, **pack.with_compiler())
    return path


def numbers(line):
    """The words and numbers of guest_trial.Outcome.line."""
    if not line.startswith('guest ') or 'WRONG' in line or 'TROUBLE' in line:
        return None
    words = line.split()
    return {words[i]: float(words[i + 1]) for i in range(2, len(words) - 1, 2)}


def table(got):
    """The least and the middle of each number, in milliseconds."""
    for (guest, who), rows in got.items():
        cells = [f'{k} {min(r[k] for r in rows):.2f}/{statistics.median(r[k] for r in rows):.2f}' for k in SHOWN if k in rows[0]]
        print(f'{guest:8} {who:12} ' + '  '.join(cells) + f'  n={len(rows)}')


def bench(rounds, others):
    # The loop in C; without the code that was kept; the loop in Blood; and other builds.
    programs = {'now': [program()], 'fresh': [f'{OUT}/bench{pack.EXE}', 'fresh'], 'portable': [f'{OUT}/bench{pack.EXE}', 'portable']}
    programs.update({os.path.basename(p): [p if os.path.exists(p) else f'{OUT}/{p}'] for p in others})
    got = {}
    for _ in range(rounds):
        for guest in GUESTS:
            for who, (path, *more) in programs.items():
                line = subprocess.run([path, os.path.dirname(packed(guest)), guest, '20', *more], capture_output=True, text=True).stderr.strip()
                row = numbers(line)
                if row is None:
                    sys.exit(f'{who}: {line or "ended without a word"}')
                got.setdefault((guest, who), []).append(row)
    print('least/middle, milliseconds')
    table(got)


def arms():
    """The first line in run.blood of each arm, with its name, in order."""
    found, start = [], None
    with open(LOOP) as f:
        for number, line in enumerate(f, 1):
            if re.match(r'            (\d+|_) => \{', line):
                start = number
            end = re.match(r'            \} // (\w+)', line)
            if end and start:
                found.append((start, number, end[1]))
                start = None
    return found


def arm_at(line, known):
    return next((name for a, b, name in known if a <= line <= b), None)


def profile(guest, seconds):
    path = program()
    running = subprocess.Popen([path, os.path.dirname(packed(guest)), guest, 'steady', str(seconds + 3)], stderr=subprocess.DEVNULL)
    time.sleep(1)
    report = f'{OUT}/sample.txt'
    subprocess.run(['sample', str(running.pid), str(seconds), '1', '-file', report], check=True, capture_output=True)
    running.kill()
    known, spent = arms(), Counter()
    with open(report) as f:
        text = f.read().split('Total number in stack')[0]
    lines = [m for m in re.finditer(r'^([ +!:|]*)(\d+) (\S+)  \(in [^)]*\)(.*)$', text, re.M)]
    # Each line counts what is below it too; what is left after taking that away was spent there itself.
    own = [int(m[2]) for m in lines]
    above = []
    for i, m in enumerate(lines):
        depth = len(m[1])
        while above and above[-1][0] >= depth:
            above.pop()
        if above:
            own[above[-1][1]] -= int(m[2])
        above.append((depth, i))
    for m, n in zip(lines, own):
        if n <= 0:
            continue
        function = re.sub(r'\$[0-9a-f]{32}$', '', m[3]).split('_guest_vm.')[-1]
        at = re.search(r'run\.blood:(\d+)', m[4])
        if function == 'run' and at:
            spent[arm_at(int(at[1]), known) or '(fetch and dispatch)'] += n
        else:
            spent[function + '()'] += n
    whole = sum(spent.values())
    print(f'{guest}: {whole} samples')
    for name, n in spent.most_common(40):
        print(f'{100 * n / whole:5.1f} %  {name}')


def asm(wanted):
    path = program()
    listing = subprocess.run(['xcrun', 'llvm-objdump', '-d', '--line-numbers', '--no-show-raw-insn', path], capture_output=True, text=True, check=True).stdout
    known, code, inside, name = arms(), {}, False, None
    for line in listing.split('\n'):
        if re.match(r'^[0-9a-f]+ <', line):
            inside = 'guest_vm.run$' in line
            name = None
            continue
        if not inside:
            continue
        at = re.match(r'^; .*run\.blood:(\d+)', line)
        if at:
            name = arm_at(int(at[1]), known) or '(shared)'
        elif re.match(r'^\s*[0-9a-f]+:', line):
            code.setdefault(name or '(shared)', []).append(line.rstrip())
    if not code:
        sys.exit('no line numbers in the program; is this macOS with dsymutil?')
    if wanted:
        for name in wanted:
            print(name)
            print('\n'.join(code.get(name, ['  no such arm, or LLVM put it together with another one'])))
        return
    for name, lines in sorted(code.items(), key=lambda x: -len(x[1])):
        print(f'{len(lines):5}  {name}')
    print(f'{sum(map(len, code.values())):5}  instructions, {sum(1 for x in code.values() for l in x if re.search(chr(9) + "br" + chr(9), l))} indirect branches')


def app(profile_file):
    for g in GUESTS:
        packed(g)
    subprocess.run([places.verx(ROOT), 'pack', '-C', WORKSPACE + '/apps/gallery', '-t', 'ios-arm64', '-f', 'app', '--release', '-o', OUT], env=dict(os.environ, BLOOD_CALLS='off'), check=True)
    made = OUT + '/ios-arm64/Gallery.app'
    # As in mac(): the guests are files of this trial, and the signature is over them too.
    shutil.copytree(FILES, made, dirs_exist_ok=True)
    apple.sign(made, os.path.abspath(profile_file))
    print(made)


def mac():
    for g in GUESTS:
        packed(g)
    verx = places.verx(ROOT)
    env = dict(os.environ, BLOOD_CALLS='off')
    subprocess.run([verx, 'pack', '-C', WORKSPACE + '/apps/gallery', '-t', 'macos-arm64', '-f', 'app', '--release', '-o', OUT], env=env, check=True)
    made = OUT + '/macos-arm64/Gallery.app'
    # The guests are files of this trial, not of the app, so they come in afterwards.
    shutil.copytree(FILES, made + '/Contents/Resources', dirs_exist_ok=True)
    subprocess.run([verx, 'sign', made, '--hardened'], env=env, check=True)
    subprocess.run(['open', '-n', made, '--args', 'guest-runtime'], check=True)


def launch(device, seconds, *words):
    """The first line about a guest that the app writes."""
    p = subprocess.Popen(['xcrun', 'devicectl', 'device', 'process', 'launch', '--console', '--terminate-existing', '--device', device, APP, *words],
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    timer = threading.Timer(seconds, p.kill)
    timer.start()
    said = [line.strip() for line in p.stdout]
    p.wait()
    timer.cancel()
    return next((x for x in said if x.startswith('guest ')), ' / '.join(said[-3:]))


def phone(device, rounds):
    got, missing = {}, 0
    for _ in range(rounds):
        for guest, loop in [(g, l) for g in GUESTS for l in ('kernel', 'fresh', 'portable')]:
            line = launch(device, 60, 'guest', guest, '20', loop)
            row = numbers(line)
            if row is None:
                print(line, flush=True)
                missing += 1
                if missing > 1:
                    sys.exit('stopped: perhaps somebody else is using the gallery there')
                continue
            missing = 0
            got.setdefault((guest, loop), []).append(row)
    print('least/middle, milliseconds')
    table(got)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest='command', required=True)
    for name in ('gen', 'check', 'guests', 'mac', 'own', 'reader', 'reload'):
        commands.add_parser(name)
    p = commands.add_parser('spec')
    p.add_argument('names', nargs='*')
    p = commands.add_parser('fuzz')
    p.add_argument('rounds', nargs='?', default='200')
    p = commands.add_parser('bench')
    p.add_argument('rounds', nargs='?', type=int, default=10)
    p.add_argument('--with', dest='others', nargs='*', default=[], metavar='PROGRAM')
    p = commands.add_parser('keep')
    p.add_argument('name')
    p = commands.add_parser('profile')
    p.add_argument('guest', nargs='?', default='complex', choices=GUESTS)
    p.add_argument('seconds', nargs='?', type=int, default=5)
    p = commands.add_parser('asm')
    p.add_argument('names', nargs='*')
    p = commands.add_parser('field')
    p.add_argument('device', nargs='?')
    p.add_argument('--there', action='store_true')
    p = commands.add_parser('notes')
    p.add_argument('count', nargs='?', type=int, default=1000)
    p = commands.add_parser('make')
    p.add_argument('app')
    p = commands.add_parser('natives')
    p.add_argument('rounds', nargs='?', type=int, default=30000)
    p.add_argument('app', nargs='?', default='e2e/gallery_twin')
    p = commands.add_parser('gallery')
    p.add_argument('pages', nargs='*', metavar='PAGE')
    p = commands.add_parser('broken')
    p.add_argument('rounds', nargs='?', type=int, default=5)
    p.add_argument('start', nargs='?', type=int, default=0)
    p = commands.add_parser('app')
    p.add_argument('--profile', required=True)
    p = commands.add_parser('phone')
    p.add_argument('device')
    p.add_argument('rounds', nargs='?', type=int, default=8)
    o = parser.parse_args()
    os.makedirs(OUT, exist_ok=True)
    if o.command == 'gen':
        gen()
    elif o.command == 'check':
        check()
    elif o.command == 'spec':
        spec(o.names)
    elif o.command == 'fuzz':
        program()
        sys.exit(subprocess.run([sys.executable, ROOT + '/scripts/guest_fuzz.py', o.rounds]).returncode)
    elif o.command == 'guests':
        guests()
    elif o.command == 'bench':
        bench(o.rounds, o.others)
    elif o.command == 'keep':
        print(program(o.name))
    elif o.command == 'profile':
        profile(o.guest, o.seconds)
    elif o.command == 'asm':
        asm(o.names)
    elif o.command == 'field':
        field_android(o.there) if o.device == 'android' else field(o.device)
    elif o.command == 'notes':
        notes(o.count)
    elif o.command == 'reader':
        reader()
    elif o.command == 'reload':
        reload()
    elif o.command == 'natives':
        natives(o.rounds, o.app)
    elif o.command == 'gallery':
        gallery(o.pages)
    elif o.command == 'own':
        own()
    elif o.command == 'broken':
        broken(o.rounds, o.start)
    elif o.command == 'make':
        try:
            made(o.app).make('program', [])
        except pack.Wrong as e:
            sys.exit(str(e))
    elif o.command == 'mac':
        mac()
    elif o.command == 'app':
        app(o.profile)
    else:
        phone(o.device, o.rounds)


main()
