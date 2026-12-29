#!/usr/bin/env python3
"""The official tests of WebAssembly for our interpreter (guest/vm), in both of its loops, with fused forms and without.

    scripts/guest_spec.py SUITE [NAME]…      SUITE is a checkout of github.com/WebAssembly/testsuite; NAME a file in it without .wast
    scripts/guest_spec.py SUITE --damaged    the modules that have to be refused instead

Needs wast2json of WABT, in PATH or named by WAST2JSON. For each file: tests that passed, that could not be run because the module has something we do not
have (and what), and WRONG ones. It fails if there is a wrong one or if the interpreter ends without a word.
"""
import argparse
import glob
import json
import os
import subprocess
import sys
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = ROOT + '/.scratch/guest/spec'
BENCH = ROOT + '/.scratch/guest/bench' + ('.exe' if sys.platform == 'win32' else '')
# How our interpreter names what the suite describes.
TRAPS = {'out of bounds memory': 'OutOfBounds', 'unreachable': 'Unreachable', 'integer': 'Trapped', 'invalid conversion': 'Trapped', 'call stack': 'StackOverflow',
         'undefined element': 'BadIndirectCall', 'uninitialized element': 'BadIndirectCall', 'indirect call': 'BadIndirectCall', 'undefined': 'BadIndirectCall'}
LOOPS = {'kernel': [], 'portable': ['portable'], 'kernel, fused': ['fused'], 'portable, fused': ['fused', 'portable']}
# What 1.0 refused and 2.0 allows: several results, and a br_table that nothing reaches with labels of different types.
ALLOWED = {('func', 'invalid result arity'), ('type', 'invalid result arity'), ('unreached-invalid', 'type mismatch', 539)}
SIZE = {'i8': 8, 'i16': 16, 'i32': 32, 'i64': 64, 'f32': 32, 'f64': 64}


def lanes(value):
    """Type and text of each part of a value."""
    if value['type'] == 'v128' and 'value' in value:
        return [(value['lane_type'], v) for v in value['value']]
    return [(value['type'], value.get('value'))]


def cells(value):
    """The words that hold a value; None if we have no such type."""
    parts = lanes(value)
    if any(t not in SIZE or v is None for t, v in parts):
        return None
    whole = at = 0
    for t, v in parts:
        whole |= (int(v) & (1 << SIZE[t]) - 1) << at
        at += SIZE[t]
    return [whole & (1 << 64) - 1, whole >> 64] if value['type'] == 'v128' else [whole]


def width(value):
    return 2 if value['type'] == 'v128' else 1


def same(value, got):
    whole = sum(w << 64 * i for i, w in enumerate(got))
    at = 0
    for t, v in lanes(value):
        n = SIZE[t]
        bits = whole >> at & (1 << n) - 1
        at += n
        if str(v).startswith('nan:'):
            quiet = 0x7fc00000 if n == 32 else 0x7ff8000000000000
            sign = 1 << n - 1
            if v == 'nan:canonical' and bits & ~sign != quiet or v == 'nan:arithmetic' and bits & quiet != quiet:
                return False
        elif bits != int(v) & (1 << n) - 1:
            return False
    return True


def orders(commands, folder, damaged):
    """What the program has to do, and what each answer should be."""
    out, wanted, slots, left = [], [], {}, Counter()
    here = 0
    shared = any(c['type'] == 'register' for c in commands)
    for c in commands:
        kind = c['type']
        if damaged:
            if kind in ('assert_invalid', 'assert_malformed') and c.get('module_type') == 'binary':
                out.append(f'M 0 {folder}/{c["filename"]}')
                wanted.append((c, 'refused', None))
            continue
        if kind == 'module':
            here = slots.setdefault(c['name'], len(slots) + 1) if c.get('name') else 0
            out.append(f'M {here} {folder}/{c["filename"]}')
            wanted.append((c, 'module', shared))
        elif kind == 'assert_uninstantiable':
            out.append(f'M 0 {folder}/{c["filename"]}')
            wanted.append((c, 'traps', shared))
        elif kind in ('assert_return', 'assert_trap', 'assert_exhaustion', 'action'):
            action = c['action']
            args = [cells(a) for a in action.get('args', [])]
            # For a trap only the types are given.
            expected = c.get('expected', []) if kind in ('assert_return', 'action') else []
            if action['type'] != 'invoke' or None in args or any(t not in SIZE or v is None for e in expected for t, v in lanes(e)):
                left['reads a global' if action['type'] == 'get' else 'references'] += 1
                continue
            slot = slots.get(action['module'], 0) if action.get('module') else here
            words = [str(w) for a in args for w in a]
            out.append(' '.join(['C', str(slot), action['field'].encode().hex() or '-', str(sum(map(width, expected))), *words]))
            wanted.append((c, 'return' if kind in ('assert_return', 'action') else 'trap', expected))
        elif kind not in ('assert_invalid', 'assert_malformed', 'register', 'assert_unlinkable'):
            left[kind] += 1
    return out, wanted, left


def run(name, folder, commands, loop, damaged):
    out, wanted, left = orders(commands, folder, damaged)
    good, wrong, why = 0, [], Counter(left)
    at = 0
    missing = set()
    apart = False
    while at < len(out):
        path = f'{folder}/orders'
        with open(path, 'w', newline='\n') as f:
            f.write('\n'.join(out[at:]) + '\n')
        try:
            said = subprocess.run([BENCH, 'spec', path, *LOOPS[loop]], capture_output=True, timeout=120).stderr.decode(errors='replace')
        except subprocess.TimeoutExpired as e:
            said = (e.stderr or b'').decode(errors='replace') + '\nblood trap: no end\n'
        answers = said.split('\n')
        for i, (c, kind, expected) in enumerate(wanted[at:]):
            answer = answers[i].removeprefix('Stop.') if i < len(answers) else ''
            line = f'{name}:{c["line"]}'
            slot = out[at + i].split()[1]
            if not answer.startswith(('ok', 'refused', 'no ', 'Done', 'BadCode', 'OutOf', 'Stack', 'BadInd', 'Unreach', 'Trapped')):
                wrong.append(f'{line} ends the program: {" ".join(answers[i:i + 2])[:160]}')
                # Without the rest of this module: go on with the next one.
                at += i + 1
                while at < len(out) and not out[at].startswith('M '):
                    at += 1
                break
            if kind == 'refused':
                if (name, c['text']) in ALLOWED or (name, c['text'], c['line']) in ALLOWED:
                    why['allowed since 2.0'] += 1
                elif answer.startswith('refused'):
                    good += 1
                else:
                    wrong.append(f'{line} was accepted: {c["text"]}')
            elif kind == 'traps':
                if answer.startswith(('refused its start', 'refused elements outside', 'refused data outside')):
                    good += 1
                elif answer.startswith('refused'):
                    why[answer[8:]] += 1
                    apart = apart or expected
                else:
                    wrong.append(f'{line} was accepted: {c["text"]}')
            elif kind == 'module' and answer.startswith(('refused malformed', 'refused invalid')):
                missing.add(slot)
                wrong.append(f'{line} is valid, but {answer}')
            elif kind == 'module':
                missing.discard(slot)
                if answer != 'ok':
                    missing.add(slot)
                    # It would have changed what the other modules of the file share with it.
                    apart = apart or expected
                    why[answer[8:]] += 1
            elif slot in missing or apart:
                why['tests of those'] += 1
            elif answer.startswith('BadCode'):
                # What it should have done to the module is missing from here on.
                missing.add(slot)
                why[answer[8:].split(' at ')[0]] += 1
            elif kind == 'trap':
                if answer.split(' ')[0] != next((s for t, s in TRAPS.items() if c['text'].startswith(t)), None):
                    wrong.append(f'{line} should trap ({c["text"]}): {answer}')
                else:
                    good += 1
            else:
                got = [int(w) for w in answer.split()[1:]] if answer.startswith('Done') else None
                k, right = 0, got is not None
                for e in expected if right else []:
                    right = right and same(e, got[k:k + width(e)])
                    k += width(e)
                if right:
                    good += 1
                else:
                    wrong.append(f'{line} {c["action"]["field"]}: {answer}, wanted {expected}'[:260])
        else:
            break
    return good, wrong, why


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('suite')
    parser.add_argument('names', nargs='*')
    parser.add_argument('--damaged', action='store_true')
    parser.add_argument('--left', action='store_true', help='for each file, what was not run and why')
    parser.add_argument('--show', type=int, default=5, help='how many wrong ones of each file to print')
    o = parser.parse_args()
    if not os.path.exists(BENCH):
        sys.exit('scripts/guest.py keep bench builds the program first')
    files = [f'{o.suite}/{n}.wast' for n in o.names] or sorted(glob.glob(o.suite + '/*.wast'))
    total, reasons, unread, failed = Counter(), Counter(), [], False
    for path in files:
        name = os.path.basename(path)[:-5]
        folder = f'{OUT}/{name}'
        os.makedirs(folder, exist_ok=True)
        made = subprocess.run([os.environ.get('WAST2JSON', 'wast2json'), path, '-o', f'{folder}/all.json'], capture_output=True, text=True)
        if made.returncode:
            unread.append(name)
            continue
        with open(f'{folder}/all.json') as f:
            commands = json.load(f)['commands']
        for loop in LOOPS:
            good, wrong, why = run(name, folder, commands, loop, o.damaged)
            total[loop, 'passed'] += good
            total[loop, 'wrong'] += len(wrong)
            total[loop, 'not run'] += sum(why.values())
            if loop == 'kernel':
                reasons += why
                if o.left and why:
                    print(f'{name}: {good} passed; not run:', ', '.join(f'{k} {n}' for k, n in why.most_common(6)))
            if wrong:
                failed = True
                print(f'{name} ({loop}): {good} passed, {len(wrong)} WRONG')
                print('\n'.join('    ' + w for w in wrong[:o.show]), flush=True)
    print()
    for loop in LOOPS:
        print(f'{loop:16}', ', '.join(f'{total[loop, k]} {k}' for k in ('passed', 'wrong', 'not run')))
    print('not run because of:', ', '.join(f'{k} {n}' for k, n in reasons.most_common(25)))
    print(f'{len(unread)} files with syntax that wast2json does not know:', ' '.join(unread))
    sys.exit(failed)


if __name__ == '__main__':
    main()
