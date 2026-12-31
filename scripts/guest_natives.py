"""Whether what our interpreter does itself is what a guest's own functions do. Used by scripts/guest.py natives.

    scripts/guest_natives.py BUILD OUT       BUILD: a guest with its names, .scratch/pack/NAME/work/PACKAGE.symbols.wasm

Before a print goes into guest/vm/natives.tsv this has to say that nothing differs, for a guest of the compiler with that print. Writes a guest in which every function of the
table is named as if its print were known, with one more function for each, `by_PLACE`, that only calls it: called through that one the interpreter does it itself, called directly
the function runs. probes/guest_bench `natives` then does the same with both.
"""
import sys

import guest_pack as g


def with_callers(data):
    parts = list(g.sections(data))
    by_name = next(g.names(body) for _, name, _, body in parts if name == 'name')
    by_name = {**{name.split('.llvm.')[0]: f for name, f in by_name.items()}, **by_name}
    by_name = {**{'$'.join(name.split('$')[:2]): f for name, f in by_name.items() if name.startswith('blood$')}, **by_name}
    types = next(g.vector(body, g.signature) for kind, _, _, body in parts if kind == 1)
    of = next(g.vector(body, g.number) for kind, _, _, body in parts if kind == 3)
    host = next((g.vector(body, g.imported) for kind, _, _, body in parts if kind == 2), [])
    codes = next(g.vector(body, g.code_of) for kind, _, _, body in parts if kind == 10)
    every = host + of
    own = {name: by_name[name] for name in g.NATIVE if name in by_name and by_name[name] >= len(host) and types[every[by_name[name]]] == g.TYPES[name]}
    code = lambda name: codes[own[name] - len(host)]
    heap = g.heap_of(code('__blood_wasm_alloc'))[0]
    if g.heap_of(code('__blood_wasm_free'))[0] != heap:
        raise SystemExit('the parts of the allocator have two lists')
    drop = g.drop_of(code('__blood_schedule_drop'))[0] if '__blood_schedule_drop' in own else 0
    more_of, more_code, more_out = b'', b'', b''
    for n, (name, f) in enumerate(own.items()):
        place = g.NATIVE[name]
        body = b'\0' + b''.join(b'\x20' + g.packed(i) for i in range(len(g.TYPES[name][0]))) + b'\x10' + g.packed(f) + b'\x0b'
        more_of += g.packed(every[f])
        more_code += g.packed(len(body)) + body
        for title, to in ((f'by_{place}', len(every) + n), (f'own_{place}', f)):
            more_out += g.packed(len(title)) + title.encode() + b'\0' + g.packed(to)
    out = data[:8]
    for kind, _, whole, body in parts:
        if kind in (3, 7, 10):
            count, at = g.number(body, 0)
            add, how_many = {3: (more_of, 1), 7: (more_out, 2), 10: (more_code, 1)}[kind]
            body = g.packed(count + how_many * len(own)) + body[at:] + add
            whole = bytes([kind]) + g.packed(len(body)) + body
        if kind != 0:
            out += whole
    content = b''.join(g.packed(f) + g.packed(g.NATIVE[name]) for name, f in own.items())
    return out + g.section('blood.native', g.packed(len(own)) + content + g.packed(heap)) + (g.section('blood.drops', g.packed(drop)) if drop else b''), own


if __name__ == '__main__':
    with open(sys.argv[1], 'rb') as f:
        made, own = with_callers(f.read())
    with open(sys.argv[2], 'wb') as f:
        f.write(made)
    print(' '.join(own))
