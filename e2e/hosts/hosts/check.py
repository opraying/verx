#!/usr/bin/env python3
"""python3 e2e/hosts/hosts/check.py: the same questions to hosts_trial as a program, and as Wasm in Node, Bun and, if MINIFLARE names its dist/src/index.js, workerd.
Needs what scripts/pack.py needs for guests, node 26 and bun. Put scripts/turn.py before it.
With the word js after it, only what is in this folder is new, and the Wasm and the program are those of last time."""
import gzip
import os
import shutil
import signal
import socket
import struct
import subprocess
import sys
import time
import urllib.request

HOSTS = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HOSTS)))
OUT = ROOT + '/.scratch/hosts'
sys.path.insert(0, ROOT + '/scripts')
import guest_pack  # noqa: E402
import pack  # noqa: E402

#: How many milliseconds the database takes at most, so that requests come between each other.
SLOW = '6'
#: What no log may have in it. It could be the name of a column, so that a database repeats it.
SECRET = 'zq81hidden'
#: Nothing else of the surroundings: workerd sends traces to whatever OTEL_EXPORTER_OTLP_ENDPOINT names.
CLEAN = {**{k: os.environ[k] for k in ('PATH', 'HOME', 'TMPDIR', 'MINIFLARE') if k in os.environ}, 'GREETING': 'hello', 'SECRET': SECRET, 'NOBODY': 'not told'}


def free():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return str(s.getsockname()[1])


def begin(words, **how):
    """In a group of its own, so that `end` reaches whatever it begins."""
    return subprocess.Popen(words, start_new_session=True, **how)


def end(program):
    """Lets it tidy up for ten seconds, and then ends all of its group."""
    if program.poll() is None:
        program.terminate()
        try:
            program.wait(10)
        except subprocess.TimeoutExpired:
            pass
    try:
        os.killpg(program.pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError):
        pass
    program.wait()


def went_well(words, seconds=330, **how):
    """The checks say themselves where they are stuck, after five minutes: this is for one that cannot even do that."""
    program = begin(words, **how)
    try:
        return program.wait(seconds) == 0
    except subprocess.TimeoutExpired:
        print(f'STUCK {" ".join(words)}: more than {seconds} seconds', flush=True)
        return False
    finally:
        end(program)


def tidy_when_told():
    """Told to end, it goes through every `finally`. Only SIGKILL leaves something behind."""
    def leave(number, _):
        for s in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT):
            signal.signal(s, signal.SIG_IGN)
        sys.exit(128 + number)
    for s in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT):
        signal.signal(s, leave)


def there(port, program):
    for _ in range(200):
        if program.poll() is not None:
            return False
        # Not only the port: workerd opens it before the table is there.
        try:
            if urllib.request.urlopen(f'http://127.0.0.1:{port}/jots', timeout=10).status == 200:
                return True
        except OSError:
            time.sleep(0.1)
    return False


#: What the Wasm says that it could ask for, in hex. Nothing in it needs the host for that.
ASK = """import { readFileSync } from 'node:fs'
const no = () => { throw new Error('guest_needs asks the host for something') }
const env = { host_ask: no, host_take: no, host_give: (at, n) => { process.stdout.write(Buffer.from(is.memory.buffer, at >>> 0, n >>> 0).toString('hex')) } }
const is = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(process.argv[1])), { env }).exports
is.__wasm_call_ctors?.()
is.guest_needs()"""


def told(data, whole, path):
    """The Wasm with what it asks for written into it, as `verx pack` does."""
    with open(path, 'wb') as f:
        f.write(data)
    said = bytes.fromhex(subprocess.run(['node', '--input-type=module', '-e', ASK, path], env=CLEAN, check=True, stdout=subprocess.PIPE, text=True).stdout)
    needs, at = {}, 4
    for _ in range(struct.unpack_from('<I', said)[0]):
        size = struct.unpack_from('<I', said, at)[0]
        name = said[at + 4:at + 4 + size].decode()
        at += 4 + size
        needs[struct.unpack_from('<Q', said, at)[0]] = name
        at += 8
    must, may, _ = pack.asked(whole, needs)
    return guest_pack.with_needs(data, sorted(must.items()), sorted(may.items()))


def main():
    tidy_when_told()
    os.makedirs(OUT, exist_ok=True)
    wasm, native, worker = OUT + '/app.wasm', OUT + '/native', OUT + '/worker.js'
    if sys.argv[1:] != ['js']:
        try:
            data, whole, _ = pack.make_guest(pack.Packages(ROOT), 'hosts_trial_guest', OUT + '/work', small=True)
        except pack.Wrong as e:
            sys.exit(str(e))
        data = told(data, whole, OUT + '/work/bare.wasm')
        with open(wasm, 'wb') as f:
            f.write(data)
        print(f'app.wasm: {len(data)} bytes, {len(gzip.compress(data))} with gzip')
        subprocess.run([pack.blood_program(), 'build', 'hosts_trial_server.main', '-o', native], cwd=ROOT, check=True)
    subprocess.run(['bun', 'build', HOSTS + '/cloudflare.ts', '--external', '*.wasm', '--external', 'cloudflare:*', '--format', 'esm', '--minify', '--outfile', worker], check=True, stdout=subprocess.DEVNULL)
    hosts = {
        'program': lambda port: ([native], {'PORT': port, 'NOBODY': 'none'}),
        'node': lambda port: (['node', HOSTS + '/node.ts', wasm, port, SLOW], {}),
        'bun': lambda port: (['bun', HOSTS + '/bun.ts', wasm, port, SLOW], {}),
    }
    if os.environ.get('MINIFLARE'):
        for use in ('D1', 'DO'):
            hosts['workerd ' + use] = lambda port, use=use: (['node', HOSTS + '/workerd.mjs', worker, wasm, port, SLOW, use], {})
    failed = False
    for name, how in hosts.items():
        CLEAN['FILES'] = f'{OUT}/files/{name}'
        shutil.rmtree(CLEAN['FILES'], ignore_errors=True)
        port = free()
        words, more = how(port)
        log = f'{OUT}/{name}.log'
        with open(log, 'w') as f:
            program = begin(words, cwd=OUT, env={**CLEAN, **more}, stdout=f, stderr=f)
        try:
            print(name, end=': ', flush=True)
            failed |= not there(port, program) or not went_well(['node', HOSTS + '/ask.mjs', 'http://127.0.0.1:' + port, {'node': 'exact', 'bun': 'exact'}.get(name, name.split()[-1]), name], env=CLEAN)
        finally:
            end(program)
        if name in ('node', 'bun', 'workerd D1'):
            words, more = how('PORT')
            failed |= not went_well(['node', HOSTS + '/end.mjs', name.split()[-1], wasm, *words], cwd=OUT, env={**CLEAN, **more})
        with open(log) as f:
            said = f.read()
        # The database repeats the question: it is there, without the secret.
        if SECRET in said or name != 'program' and '***' not in said:
            failed = True
            print(f'WRONG {name}: the secret, or nothing of it, is in {log}')
    print('files', end=': ', flush=True)
    failed |= not went_well(['node', HOSTS + '/files.mjs', native, wasm], cwd=OUT, env={**CLEAN, 'NOBODY': 'none'})
    for js in ('node', 'bun'):
        for of in ('requests', 'torn'):
            print(f'{of}, {js}', end=': ', flush=True)
            failed |= not went_well([js, f'{HOSTS}/{of}.mjs'], cwd=OUT, env=CLEAN)
    sys.exit(failed)


if __name__ == '__main__':
    main()
