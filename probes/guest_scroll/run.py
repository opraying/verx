#!/usr/bin/env python3
"""Where the time of the gallery as a guest goes while a list is scrolled: python3 probes/guest_scroll/run.py [--page "Data table"] [--step 15] [--frames 300] [--keep FOLDER] [--whole] [--check]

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


# What runs wherever something is declared, all of the view or a part of it.
DECLARES = ('Program.show_in', 'Program.show_part', 'Ui.list_rows')


# So much more may the frame with the most work do than the one in the middle of those where other rows come. All of a page is ten times as much and more.
MOST = 2


def check(rows, data):
    def ran(what):
        names = [' '.join(r[3:]) for r in rows if r[0] == what]
        return {d for d in DECLARES for n in names if re.search(rf'\.{re.escape(d)}[_$]', n)}

    gone = [d for d in DECLARES if f'.{d}'.encode() not in data]
    if gone:
        return f'the guest has no {", ".join(gone)}: do they have other names now?'
    # Where other rows come the part with the list is declared, and if not, nothing was looked at.
    if not {'Program.show_part', 'Ui.list_rows'} <= ran('new'):
        return 'no rows were declared where other rows came'
    if 'Program.show_in' in ran('new'):
        return 'all of the page was declared while a part of it was scrolled'
    if ran('same'):
        return f'{", ".join(sorted(ran("same")))} ran in frames that needed no other rows'
    frames = [r for r in rows if r[0] == 'frame']
    usual = statistics.median(int(r[5]) for r in frames if r[4] == 'true')
    most = max(frames, key=lambda r: int(r[5]))
    if int(most[5]) > MOST * usual:
        return f'frame {most[1]} did {int(most[5]) / usual:.1f} times the work of a usual one with other rows, and may do {MOST} times: {" ".join(most[8:])}'
    return ''


def pressed(a):
    how = ['type', a.type] if a.type else ['press', a.press]
    said = subprocess.run([f'{a.keep}/guest_scroll', f'{a.keep}/named.wasm', a.page, a.step, a.frames, *how], stdout=subprocess.PIPE, text=True, check=True).stdout
    with open(f'{a.keep}/said.txt', 'w') as f:
        f.write(said)
    rows = [l.split() for l in said.splitlines()]
    turns = [r for r in rows if r[0] == 'turn']
    presses = {r[1] for r in turns}
    print(f'{a.page}, {" ".join(how)}: {len(presses)} times, {len(turns) / max(1, len(presses)):.1f} turns after each')
    for nth in sorted({int(r[2]) for r in turns}):
        some = [r for r in turns if int(r[2]) == nth]
        mid = lambda at: statistics.median(float(r[at]) for r in some)
        why = collections.Counter(' '.join(r[9:]) for r in some).most_common(1)[0][0]
        print(f'  turn {nth + 1}: {len(some)} times, frame {mid(3):.0f} after it, {why}, {mid(4) / 1e6:.2f} ms, the work {mid(5):.0f}, whole trees {mid(6):.0f}, parts {mid(7):.0f}, {mid(8):.0f} bytes')
        mine = sorted(((float(r[2]), float(r[1]), ' '.join(r[3:])) for r in rows if r[0] == f'nth{nth}'), reverse=True)
        for all_, own, name in mine[:25]:
            print(f'    {own:6.1f} {all_:6.1f}  {name[:110]}')


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--page', default='Data table')
    p.add_argument('--step', default='15')
    p.add_argument('--frames', default='300')
    p.add_argument('--keep', default=f'{ROOT}/.scratch/guest_scroll')
    p.add_argument('--check', action='store_true', help='only whether a frame that needs no other rows declares something again, or one does far more than the others: that is wrong, however long it takes')
    p.add_argument('--whole', action='store_true', help='all of the page is declared in each frame, as after a press')
    p.add_argument('--press', help='instead of scrolling: press what has this label, --frames times, and say what each turn of the guest after it did')
    p.add_argument('--type', help='the same with one letter more in the field that has this label')
    p.add_argument('--no-build', action='store_true', help='what was built the last time')
    a = p.parse_args()
    os.makedirs(a.keep, exist_ok=True)
    if not a.no_build:
        build(a.keep)
    if a.press or a.type:
        return pressed(a)
    said = subprocess.run([f'{a.keep}/guest_scroll', f'{a.keep}/named.wasm', a.page, a.step, a.frames, *(['whole'] if a.whole else [])], stdout=subprocess.PIPE, text=True, check=True).stdout
    with open(f'{a.keep}/said.txt', 'w') as f:
        f.write(said)
    rows = [l.split() for l in said.splitlines()]
    if a.check:
        with open(f'{a.keep}/named.wasm', 'rb') as f:
            wrong = check(rows, f.read())
        print(wrong or f'a frame that needs no other rows declares nothing, and none does more than {MOST} times the work of a usual one')
        sys.exit(1 if wrong else 0)
    for new in ('false', 'true'):
        some = [r for r in rows if r[0] == 'frame' and r[4] == new]
        if some:
            ns = sorted(int(r[3]) / 1e6 for r in some)
            print(f"{'other rows' if new == 'true' else 'same rows'}: {len(some)} frames, the guest {statistics.median(ns):.2f} ms in the middle, {ns[int(len(ns) * .95)]:.2f} at 95 %, asked {statistics.mean(int(r[2]) for r in some):.2f} times, the work {statistics.median(int(r[5]) for r in some):.0f}")
    for what in ('same', 'new', 'heavy'):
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
