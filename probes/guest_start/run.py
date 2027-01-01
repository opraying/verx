#!/usr/bin/env python3
"""Where the time goes until a guest shows its first frame: python3 probes/guest_start/run.py [--rounds 15] [--keep FOLDER] [--no-build]

Builds the guests of the gallery and the Reader and a program that opens them as an app does, all as for a release, and starts it anew for each number: with the code that an
earlier start kept, and without it as at the first start of all. The window is not shown. The files are in the memory of the system, so reading them is at its best.
Put scripts/turn.py before it.
"""
import argparse
import collections
import os
import re
import statistics
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, f'{ROOT}/scripts')
import guest_pack  # noqa: E402
import pack  # noqa: E402

GUESTS = {'gallery': 'gallery_guest', 'reader': 'reader_guest'}


def own_sections(data):
    """What the packer added, as it stands in the file."""
    out, at = b'', 8
    while at < len(data):
        start = at
        kind = data[at]
        size, at = guest_pack.number(data, at + 1)
        n, name = guest_pack.number(data, at)
        if kind == 0 and data[name:name + n].startswith(b'blood.'):
            out += data[start:at + size]
        at += size
    return out


def build(keep):
    for name, package in GUESTS.items():
        with open(f'{keep}/{name}.wasm', 'wb') as f:
            data, whole, _ = pack.make_guest(pack.Packages(ROOT), package, keep)
            f.write(data)
        with open(f'{keep}/{name}.named.wasm', 'wb') as f:
            f.write(whole + own_sections(data))
    subprocess.run([pack.blood_program(), 'build', 'guest_start_macos.main', '-o', f'{keep}/guest_start', '--release'], cwd=ROOT, env=dict(os.environ, **pack.with_compiler()), check=True)


def once(keep, name, kept, *more):
    """Each step of one start in milliseconds, in their order."""
    began = time.clock_gettime_ns(time.CLOCK_MONOTONIC_RAW)
    done = subprocess.run([f'{keep}/guest_start', name, f'{keep}/{name}.wasm', kept, *more], capture_output=True, text=True, timeout=120)
    out, wrong = {}, [] if done.returncode == 0 else [f'ended with {done.returncode}']
    for line in done.stderr.splitlines():
        words = line.split(' ', 2)
        if words[0] == 'main':
            out['from the start of the process to main'] = (int(words[1]) - began) / 1e6
        elif words[0] == 'start':
            out[words[2]] = out.get(words[2], 0) + int(words[1]) / 1e6
        else:
            wrong.append(line)
    if wrong:
        sys.exit(f'{name}: ' + '\n'.join(wrong))
    return out


def counted(keep, name):
    """What the first turn does, by package and by function. This is the same in every run, however much else the machine does."""
    said = subprocess.run([f'{keep}/guest_start', name, f'{keep}/{name}.named.wasm', f'{keep}/{name}.none', 'count'], capture_output=True, text=True, timeout=120).stderr.splitlines()
    by = collections.Counter()
    rows = [(float(own), float(all_), what) for _, own, all_, what in (line.split(' ', 3) for line in said if line.startswith('share '))]
    for own, _, what in rows:
        m = re.match(r'blood\$([a-z_0-9]+)', what)
        by[m[1] if m else 'runtime'] += own
    print(f'\n{name}, the first turn: ' + ', '.join(line for line in said if line.startswith(('work', 'tree'))))
    print('  by package, %: ' + ', '.join(f'{k} {v:.1f}' for k, v in by.most_common(14)))
    print('  own %  with what it calls %')
    for own, all_, what in rows[:30]:
        print(f'  {own:6.1f} {all_:6.1f}  {what[:140]}')
    print('  the most with what they call:')
    for own, all_, what in sorted(rows, key=lambda r: -r[1])[:45]:
        print(f'  {own:6.1f} {all_:6.1f}  {what[:140]}')


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--rounds', type=int, default=15)
    p.add_argument('--keep', default=f'{ROOT}/.scratch/guest_start')
    p.add_argument('--no-build', action='store_true', help='what was built the last time')
    a = p.parse_args()
    os.makedirs(a.keep, exist_ok=True)
    if not a.no_build:
        build(a.keep)
    got = {}
    for name in GUESTS:
        for old in (f'{name}.kept', f'{name}.kept.db', f'{name}.none.db'):
            if os.path.exists(f'{a.keep}/{old}'):
                os.remove(f'{a.keep}/{old}')
        once(a.keep, name, f'{a.keep}/{name}.kept', 'keep')
        once(a.keep, name, f'{a.keep}/{name}.none')
    for _ in range(a.rounds):
        for name in GUESTS:
            for how in ('kept', 'none'):
                for step, ms in once(a.keep, name, f'{a.keep}/{name}.{how}').items():
                    got.setdefault((name, how), {}).setdefault(step, []).append(ms)
    for name in GUESTS:
        kept, none = got[name, 'kept'], got[name, 'none']
        print(f'\n{name}: {os.path.getsize(f"{a.keep}/{name}.wasm")} bytes, {os.path.getsize(f"{a.keep}/{name}.kept")} bytes of code that was kept; the least and the middle of {a.rounds} starts in ms')
        print(f'{"code kept":>16} {"not kept":>16}')
        for step in none:
            print(' '.join(f'{min(v):8.2f}{statistics.median(v):8.2f}' for v in (kept.get(step, [0]), none[step])) + f'  {step}')
        whole = [[sum(each) for each in zip(*(v for s, v in those.items() if not s.startswith(('alone', 'from'))))] for those in (kept, none)]
        print(' '.join(f'{min(v):8.2f}{statistics.median(v):8.2f}' for v in whole) + '  all from main to the first frame')
    for name in GUESTS:
        counted(a.keep, name)


main()
