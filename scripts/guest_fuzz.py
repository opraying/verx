#!/usr/bin/env python3
"""Damaged files for our interpreter (guest/vm): changes bytes at random in the modules of the official tests and runs what still is a module in both loops.

    scripts/guest_fuzz.py [ROUNDS] [--files N] [--of FOLDER]

ROUNDS for each of N files, taken evenly from those that scripts/guest.py spec made. The same every time. It fails if the program ends early, if the loops do not agree, or if we
accept a file that wasm-validate of WABT (beside wast2json: PATH or WAST2JSON) does not. A finding is repeated with
.scratch/guest/bench fuzz FILE ROUNDS FOLDER ROUND, which runs only that round.
"""
import argparse
import glob
import os
import re
import shutil
import subprocess
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = ROOT + '/.scratch/guest/fuzz'
BENCH = ROOT + '/.scratch/guest/bench'


def one(job):
    path, rounds, folder, judge = job
    os.makedirs(folder, exist_ok=True)
    try:
        done = subprocess.run([BENCH, 'fuzz', path, str(rounds), folder], capture_output=True, timeout=600)
        said, code = done.stderr.decode(errors='replace').split('\n'), done.returncode
    except subprocess.TimeoutExpired as e:
        said, code = (e.stderr or b'').decode(errors='replace').split('\n'), 'no end'
    found, at = [], '?'
    for line in said:
        if line.startswith('round '):
            at = line[6:]
        elif line.startswith('DIFFERENT'):
            found.append(f'{path} round {at}: {line}')
    last = re.search(r'accepted (\d+) calls (\d+) done (\d+)', '\n'.join(said[-3:]))
    if code or not last:
        found.append(f'{path} round {at}: ended with {code}: {" ".join(said[-4:])[-300:]}')
    judged = 0
    for name in os.listdir(folder):
        there = subprocess.run([judge, folder + '/' + name], capture_output=True, text=True)
        judged += 1
        if there.returncode:
            found.append(f'{path} round {int(name[:-5]) + 1}: we accept it, WABT does not: {there.stderr.strip()[:200]}')
    shutil.rmtree(folder)
    return found, judged, *(map(int, last.groups()) if last else (0, 0, 0))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('rounds', nargs='?', type=int, default=200)
    parser.add_argument('--files', type=int, default=400)
    parser.add_argument('--of', default=ROOT + '/.scratch/guest/spec')
    parser.add_argument('--show', type=int, default=20)
    o = parser.parse_args()
    beside = os.path.join(os.path.dirname(os.environ.get('WAST2JSON', '')), 'wasm-validate')
    judge = beside if os.path.exists(beside) else shutil.which('wasm-validate')
    files = sorted(glob.glob(o.of + '/**/*.wasm', recursive=True))
    if not files or not judge:
        sys.exit('needs the files of scripts/guest.py spec, and wasm-validate')
    files = files[::max(1, len(files) // o.files)]
    shutil.rmtree(OUT, ignore_errors=True)
    total, found = Counter(), []
    with ThreadPoolExecutor(4) as pool:
        for wrong, judged, accepted, calls, done in pool.map(one, [(f, o.rounds, f'{OUT}/{i}', judge) for i, f in enumerate(files)]):
            found += wrong
            total.update(judged=judged, used=accepted > 0, accepted=accepted, calls=calls, done=done)
    print('\n'.join(found[:o.show]))
    print(f'{len(files)} files, {total["used"]} of them modules we can run, each changed {o.rounds} times; {total["accepted"]} accepted, {total["calls"]} calls in each loop, {total["done"]} came to their end; '
          f'WABT was asked about {total["judged"]}; {len(found)} findings')
    sys.exit(bool(found))


if __name__ == '__main__':
    main()
