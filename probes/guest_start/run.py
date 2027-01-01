#!/usr/bin/env python3
"""Where the time goes until a guest shows its first frame: python3 probes/guest_start/run.py [--on ios] [--rounds 15] [--keep FOLDER] [--no-build]

Builds the guests of the gallery and the Reader and a program that opens them as an app does, all as for a release, and starts it anew for each number: with the code that an
earlier start kept, and without it as at the first start of all. On the Mac the window is not shown; `--on ios` takes the simulator, where it is. The files are in the memory of the system, so reading them is at its best.
Put scripts/turn.py before it.
"""
import argparse
import collections
import os
import re
import statistics
import subprocess
import sys
import threading
import time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, f'{ROOT}/scripts')
import apple  # noqa: E402
import guest_pack  # noqa: E402
import in_front  # noqa: E402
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


APP = 'dev.blood.gueststart'


def build(keep, on):
    for name, package in GUESTS.items():
        with open(f'{keep}/files/{name}.wasm', 'wb') as f:
            data, whole, _ = pack.make_guest(pack.Packages(ROOT), package, keep)
            f.write(data)
        with open(f'{keep}/files/{name}.named.wasm', 'wb') as f:
            f.write(whole + own_sections(data))
    if on == 'ios':
        return subprocess.run([sys.executable, '-B', f'{ROOT}/scripts/apple.py', 'app', 'probes/guest_start/cmd/ios', '--name', 'GuestStart', '--id', APP, '--release', '--files', f'{keep}/files', '--out', keep], cwd=ROOT, check=True)
    subprocess.run([pack.blood_program(), 'build', 'guest_start_macos.main', '-o', f'{keep}/guest_start', '--release'], cwd=ROOT, env=dict(os.environ, **pack.with_compiler()), check=True)


def told(keep, device, name, kept, what=''):
    """What a new process of the program says. `kept`: the name of the file with what was kept."""
    if not device:
        done = subprocess.run([f'{keep}/guest_start', name, f'{keep}/files/{name}{".named" if what == "count" else ""}.wasm', f'{keep}/{kept}', *([what] if what else [])], capture_output=True, text=True, timeout=120)
        return done.stderr.splitlines() + ([] if done.returncode == 0 else [f'ended with {done.returncode}'])
    # An app there does not end by itself.
    p = subprocess.Popen(['xcrun', 'simctl', 'launch', '--console-pty', '--terminate-running-process', device, APP, name, kept, *([what] if what else [])], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    late = threading.Timer(120, p.kill)
    late.start()
    said = []
    for line in p.stdout:
        if line.strip() == 'over':
            break
        said.append(line.rstrip())
    else:
        said.append('ended before it was done')
    late.cancel()
    subprocess.run(['xcrun', 'simctl', 'terminate', device, APP], capture_output=True)
    p.wait()
    return [line for line in said if line and not line.startswith(APP)]


def once(keep, device, name, kept, what=''):
    """Each step of one start in milliseconds, in their order."""
    began = time.clock_gettime_ns(time.CLOCK_MONOTONIC_RAW)
    out, wrong = {}, []
    for line in told(keep, device, name, kept, what):
        words = line.split(' ', 2)
        if words[0] == 'main':
            # In a simulator it is simctl that takes this long.
            if not device:
                out['from the start of the process to main'] = (int(words[1]) - began) / 1e6
        elif words[0] == 'start':
            out[words[2]] = out.get(words[2], 0) + int(words[1]) / 1e6
        else:
            wrong.append(line)
    if wrong:
        sys.exit(f'{name}: ' + '\n'.join(wrong))
    return out


def counted(keep, device, name):
    """What the first turn does, by package and by function. This is the same in every run, however much else the machine does."""
    said = told(keep, device, name, f'{name}.none', 'count')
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


def measured(keep, device, rounds):
    got = {}
    for name in GUESTS:
        once(keep, device, name, f'{name}.kept', 'keep')
        once(keep, device, name, f'{name}.none')
    for _ in range(rounds):
        for name in GUESTS:
            for how in ('kept', 'none'):
                for step, ms in once(keep, device, name, f'{name}.{how}').items():
                    got.setdefault((name, how), {}).setdefault(step, []).append(ms)
    for name in GUESTS:
        kept, none = got[name, 'kept'], got[name, 'none']
        print(f'\n{name}: {os.path.getsize(f"{keep}/files/{name}.wasm")} bytes; the least and the middle of {rounds} starts in ms')
        print(f'{"code kept":>16} {"not kept":>16}')
        for step in none:
            print(' '.join(f'{min(v):8.2f}{statistics.median(v):8.2f}' for v in (kept.get(step, [0]), none[step])) + f'  {step}')
        whole = [[sum(each) for each in zip(*(v for s, v in those.items() if not s.startswith(('alone', 'from'))))] for those in (kept, none)]
        print(' '.join(f'{min(v):8.2f}{statistics.median(v):8.2f}' for v in whole) + '  all from main to the first frame')
    for name in GUESTS:
        counted(keep, device, name)


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--on', choices=('macos', 'ios'), default='macos')
    p.add_argument('--udid', help='with --on ios: this simulator')
    p.add_argument('--rounds', type=int, default=15)
    p.add_argument('--keep', default=f'{ROOT}/.scratch/guest_start')
    p.add_argument('--no-build', action='store_true', help='what was built the last time')
    a = p.parse_args()
    os.makedirs(a.keep + '/files', exist_ok=True)
    if not a.no_build:
        build(a.keep, a.on)
    if a.on == 'macos':
        for name in GUESTS:
            for old in (f'{name}.kept', f'{name}.kept.db', f'{name}.none.db'):
                if os.path.exists(f'{a.keep}/{old}'):
                    os.remove(f'{a.keep}/{old}')
        return measured(a.keep, None, a.rounds)
    device = apple.simulator('ios', a.udid)
    with in_front.alone(device):
        subprocess.run(['xcrun', 'simctl', 'uninstall', device, APP], capture_output=True)
        subprocess.run(['xcrun', 'simctl', 'install', device, f'{a.keep}/GuestStart.app'], check=True)
        try:
            measured(a.keep, device, a.rounds)
        finally:
            subprocess.run(['xcrun', 'simctl', 'uninstall', device, APP], capture_output=True)


main()
