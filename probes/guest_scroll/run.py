#!/usr/bin/env python3
"""Where the time of the gallery as a guest goes while a list is scrolled: python3 probes/guest_scroll/run.py [--page "Data table"] [--step 15] [--frames 300] [--keep FOLDER]

Builds the guest and the program, both as for a release, and runs it on this machine. The guest keeps its names, and has what the packer gives it, so that the interpreter does the
same functions itself as in an app. Put scripts/turn.py before it.
"""
import argparse
import collections
import os
import re
import statistics
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, f'{ROOT}/scripts')
import guest_pack  # noqa: E402
import pack  # noqa: E402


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
    data, whole, _ = pack.make_guest(pack.Packages(ROOT), 'gallery_guest', keep)
    with open(f'{keep}/named.wasm', 'wb') as f:
        f.write(whole + own_sections(data))
    subprocess.run(['blood', 'build', 'guest_scroll.main', '-o', f'{keep}/guest_scroll', '--release'], cwd=ROOT, check=True)


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--page', default='Data table')
    p.add_argument('--step', default='15')
    p.add_argument('--frames', default='300')
    p.add_argument('--keep', default=f'{ROOT}/.scratch/guest_scroll')
    p.add_argument('--no-build', action='store_true', help='what was built the last time')
    a = p.parse_args()
    os.makedirs(a.keep, exist_ok=True)
    if not a.no_build:
        build(a.keep)
    said = subprocess.run([f'{a.keep}/guest_scroll', f'{a.keep}/named.wasm', a.page, a.step, a.frames], stdout=subprocess.PIPE, text=True, check=True).stdout
    with open(f'{a.keep}/said.txt', 'w') as f:
        f.write(said)
    rows = [l.split() for l in said.splitlines()]
    for new in ('false', 'true'):
        some = [r for r in rows if r[0] == 'frame' and r[4] == new]
        if some:
            ns = sorted(int(r[3]) / 1e6 for r in some)
            print(f"{'other rows' if new == 'true' else 'same rows'}: {len(some)} frames, the guest {statistics.median(ns):.2f} ms in the middle, {ns[int(len(ns) * .95)]:.2f} at 95 %, asked {statistics.mean(int(r[2]) for r in some):.2f} times")
    for what in ('same', 'new'):
        mine = [(float(r[1]), float(r[2]), ' '.join(r[3:])) for r in rows if r[0] == what]
        by = collections.Counter()
        for own, _, name in mine:
            m = re.match(r'blood\$([a-z_0-9]+)', name)
            by[m[1] if m else 'runtime'] += own
        print(f'\n{what} rows, by package: ' + ', '.join(f'{k} {v:.1f}' for k, v in by.most_common(12)))
        print(' own %  with what it calls %')
        for own, all_, name in mine[:40]:
            print(f'{own:6.1f} {all_:6.1f}  {name[:150]}')
        print(' the most with what they call:')
        for own, all_, name in sorted(mine, key=lambda m: -m[1])[:60]:
            print(f'{own:6.1f} {all_:6.1f}  {name[:150]}')


main()
