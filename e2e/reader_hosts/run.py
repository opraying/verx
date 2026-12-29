#!/usr/bin/env python3
"""python3 e2e/reader_hosts/run.py: the server of the Reader as a program, and as Wasm in Node, Bun and, if MINIFLARE names its dist/src/index.js, workerd: ask.mjs asks them.
Needs what e2e/hosts/hosts/check.py needs. Put scripts/turn.py before it. With the word js after it, the Wasm and the program are those of last time."""
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = ROOT + '/.scratch/reader_hosts'
sys.path.insert(0, ROOT + '/e2e/hosts/hosts')
import check  # noqa: E402
from check import pack  # noqa: E402


def main():
    check.tidy_when_told()
    os.makedirs(OUT, exist_ok=True)
    wasm, native, worker = OUT + '/app.wasm', OUT + '/native', OUT + '/worker.js'
    if sys.argv[1:] != ['js']:
        try:
            data, whole, _ = pack.make_guest(pack.Packages(ROOT), 'reader_worker', OUT + '/work', small=True)
        except pack.Wrong as e:
            sys.exit(str(e))
        data = check.told(data, whole, OUT + '/work/bare.wasm')
        with open(wasm, 'wb') as f:
            f.write(data)
        subprocess.run([pack.blood_program(), 'build', 'reader_hosts_trial.main', '-o', native], cwd=ROOT, check=True)
    subprocess.run(['bun', 'build', ROOT + '/apps/reader/cmd/worker/cloudflare.ts', '--external', '*.wasm', '--format', 'esm', '--outfile', worker], check=True, stdout=subprocess.DEVNULL)
    clean = {k: os.environ[k] for k in ('PATH', 'HOME', 'TMPDIR', 'MINIFLARE') if k in os.environ}
    # Five minutes for each of the hosts, and for how they begin.
    sys.exit(not check.went_well(['node', HERE + '/ask.mjs', native, wasm] + ([worker] if 'MINIFLARE' in clean else []), 1600, env=clean))


main()
