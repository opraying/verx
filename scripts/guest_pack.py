"""What is done to a guest after the compiler, for our interpreter. Used by scripts/guest.py.

Blood's runtime has functions whose meaning is fixed and which run very often. A build with symbols says which they are: their numbers go
into a section of our own, `blood.native` (pairs of the number of a function and its place in `guest/vm/natives.tsv`, then where the allocator keeps its list), and into another, `blood.drops`,
where what is still to be dropped waits,
and the names are taken out again. The functions stay in the file, so any other engine runs it as before, and ours too, if it does not know the number.
"""
import hashlib
import os
import struct

TABLE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'guest/vm/natives.tsv')


def table():
    """The rows of `guest/vm/natives.tsv`, which says what they mean and which verx reads too."""
    with open(TABLE, encoding='utf-8') as f:
        rows = [line.rstrip('\n').split('\t') for line in f if line.strip() and not line.startswith('#')]
    if rows[0] != ['format', '2']:
        raise SystemExit(f'{TABLE}: a format that scripts/guest_pack.py does not know')
    kinds = {'i32': 0x7f, 'i64': 0x7e, 'f32': 0x7d, 'f64': 0x7c}
    typed = lambda words: bytes(kinds[w] for w in words.split())
    native = [row[1:] for row in rows if row[0] == 'native']
    prints = lambda check: {name: tuple(said.split()) for _, name, how, _, _, said in native if how == check}
    return ({name: int(place) for place, name, *_ in native}, {name: (typed(takes), typed(gives)) for _, name, _, takes, gives, _ in native},
            prints('heap'), prints('reads'), prints('wraps'), prints('drops'), tuple(row[1] for row in rows if row[0] == 'helper'))


# The place of each function, its parameters and result, and the prints of those that heap.c and json.c of gen/guest_vm were written after. Into a print of
# JSON go, with the function, those of HELPERS that it calls.
NATIVE, TYPES, HEAP, JSON, WRAPS, DROPS, HELPERS = table()


def number(data, at):
    value = shift = 0
    while True:
        byte = data[at]
        at += 1
        value |= (byte & 127) << shift
        shift += 7
        if byte < 128:
            return value, at


def packed(value):
    out = bytearray()
    while value > 127:
        out.append(value & 127 | 128)
        value >>= 7
    return bytes(out + bytes([value]))


def sections(data):
    at = 8
    while at < len(data):
        kind = data[at]
        size, start = number(data, at + 1)
        name = None
        if kind == 0:
            length, text = number(data, start)
            name = data[text:text + length].decode()
        yield kind, name, data[at:start + size], data[start:start + size]
        at = start + size


def names(body):
    """Function numbers by name, from the section `name`."""
    found = {}
    length, at = number(body, 0)
    at += length
    while at < len(body):
        kind = body[at]
        size, at = number(body, at + 1)
        if kind == 1:
            count, p = number(body, at)
            for _ in range(count):
                index, p = number(body, p)
                length, p = number(body, p)
                found.setdefault(body[p:p + length].decode(errors='replace'), index)
                p += length
        at += size
    return found


def vector(body, item):
    count, at = number(body, 0)
    out = []
    for _ in range(count):
        value, at = item(body, at)
        out.append(value)
    return out


def signature(body, at):
    length, at = number(body, at + 1)
    params = body[at:at + length]
    length, at = number(body, at + length)
    return (params, body[at:at + length]), at + length


def signed(data, at):
    value = shift = 0
    while True:
        byte = data[at]
        at += 1
        value |= (byte & 127) << shift
        shift += 7
        if byte < 128:
            return value - (1 << shift) if byte & 64 else value, at


def instructions(code):
    """The function as a list of instructions; None if it has one that is not expected here."""
    count, at = number(code, 0)
    out = []
    for _ in range(count):
        n, at = number(code, at)
        out.append(('local', n, code[at]))
        at += 1
    while at < len(code):
        op = code[at]
        at += 1
        if op in (0x02, 0x03, 0x04):
            out.append((op, code[at]))
            at += 1
        elif op == 0x11:
            t, at = number(code, at)
            tb, at = number(code, at)
            out.append((op, t, tb))
        elif op in (0x0c, 0x0d, 0x10, 0x20, 0x21, 0x22, 0x23, 0x24, 0x3f, 0x40):
            n, at = number(code, at)
            out.append((op, n))
        elif 0x28 <= op <= 0x3e:
            align, at = number(code, at)
            offset, at = number(code, at)
            out.append((op, align, offset))
        elif op in (0x41, 0x42):
            n, at = signed(code, at)
            out.append((op, n))
        elif op == 0x0e:
            count, at = number(code, at)
            to = []
            for _ in range(count + 1):
                n, at = number(code, at)
                to.append(n)
            out.append((op, *to))
        elif op == 0xfc:
            n, at = number(code, at)
            if n not in (10, 11):
                return None
            out.append((op, n))
            at += 2 if n == 10 else 1
        elif op == 0xfd:
            n, at = number(code, at)
            if n < 12 or n in (92, 93):
                align, at = number(code, at)
                offset, at = number(code, at)
                out.append((op, n, align, offset))
            elif n in (12, 13):
                out.append((op, n, code[at:at + 16].hex()))
                at += 16
            elif 21 <= n <= 34:
                out.append((op, n, code[at]))
                at += 1
            elif 84 <= n <= 91:
                return None
            else:
                out.append((op, n))
        elif op in (0x00, 0x01, 0x05, 0x0b, 0x0f, 0x1a, 0x1b) or 0x45 <= op <= 0xc4:
            out.append((op,))
        else:
            return None
    return out


HEAP_PARTS = {0: 'start', 4: 'bump', 8: 'top_free', 12: 'bins', 232: 'map'}
DROP_PARTS = {0: 'buf', 8: 'len', 16: 'cap', 24: 'inline', 2072: 'draining'}


def addresses(listed):
    return [i[2] for i in listed if isinstance(i[0], int) and 0x28 <= i[0] <= 0x3e and i[2] >= 1024]


def placed(listed, base, parts, known={}):
    """A print of a function whose data lies at `base`. Addresses of data and numbers of functions differ from guest to guest; everything that decides what the
    function does is in the print. `known`: the names of functions that it has to call, by number."""
    plain = []
    for i in listed:
        if i[0] == 0x10:
            i = (0x10, known.get(i[1], 'function'))
        elif i[0] == 0x41 and 1024 <= i[1] < 1 << 29:
            i = (0x41, parts.get(i[1] - base, 'data'))
        elif isinstance(i[0], int) and 0x28 <= i[0] <= 0x3e and i[2] >= 1024:
            i = (i[0], i[1], parts.get(i[2] - base, 'elsewhere'))
        plain.append(i)
    return hashlib.sha256(repr(plain).encode()).hexdigest()[:32]


def heap_of(code):
    """Where the list of free blocks lies for an allocator's function, and its print."""
    listed = instructions(code)
    used = addresses(listed or [])
    if not used:
        return None, ''
    # The last of its parts, the map of the bins, is the only one of 64 bits.
    base = max(used) - 232
    return base, placed(listed, base, HEAP_PARTS)


def drop_of(code):
    """The same for the list of what is still to be dropped."""
    listed = instructions(code)
    used = addresses(listed or [])
    if not used:
        return None, ''
    return min(used), placed(listed, min(used), DROP_PARTS)


def print_of(f, codes, called, params):
    """A print of a function and of the HELPERS it calls. Where its data lies and the numbers of functions differ from guest to guest and are not in it.

    LLVM writes the jumps of the one that calls others a little differently in each guest. Of that one the print has only what it reads, writes and calls,
    which is how its arguments and its answer lie in memory; what it finds is decided in the helpers, and those have to be the same, instruction by instruction."""
    listed = instructions(codes[f])
    if listed is None:
        return ''
    helpers = sorted({i[1] for i in listed if i[0] == 0x10 and called.get(i[1]) in HELPERS}, key=called.get)
    if helpers:
        # An argument that nobody reads is not passed properly either.
        if {i[1] for i in listed if i[0] == 0x20 and i[1] < params} != set(range(params)):
            return ''
        plain = sorted({repr((0x10, called.get(i[1], 'function')) if i[0] == 0x10 else i) for i in listed if i[0] in (0x10, 0xfc, 0xfd) or isinstance(i[0], int) and 0x28 <= i[0] <= 0x3e})
        plain += [print_of(h, codes, called, 0) for h in helpers]
    else:
        plain = [(0x10, 'function') if i[0] == 0x10 else (0x41, 'data') if i[0] == 0x41 and 1024 <= i[1] < 1 << 29 else i for i in listed]
    return hashlib.sha256(repr(plain).encode()).hexdigest()[:32]


def code_of(body, at):
    size, at = number(body, at)
    return body[at:at + size], at + size


def imported(body, at):
    """The type of a function of the host."""
    for _ in range(2):
        length, at = number(body, at)
        at += length
    if body[at] != 0:
        raise SystemExit('the guest wants something else than functions of the host')
    return number(body, at + 1)


def functions(data):
    """Numbers of functions by name, the code of the guest's own functions, and how many of the host come before them."""
    parts = list(sections(data))
    by_name = next((names(body) for _, name, _, body in parts if name == 'name'), {})
    codes = next((vector(body, code_of) for kind, _, _, body in parts if kind == 10), [])
    return by_name, codes, len(next((vector(body, imported) for kind, _, _, body in parts if kind == 2), []))


def section(name, content):
    title = name.encode()
    content = packed(len(title)) + title + content
    return b'\0' + packed(len(content)) + content


def with_needs(data, ops, may=()):
    """The guest with a section that says which operations its code asks for, as (number, name). `guest_host` asks no further then. In another one those that it can do without."""
    return data + section('blood.needs', bytes_of_ops(ops)) + (section('blood.may', bytes_of_ops(may)) if may else b'')


def bytes_of_ops(ops):
    """What the function of this name in core/crossing writes."""
    out = struct.pack('<I', len(ops))
    for number_, name in ops:
        text = name.encode()
        out += struct.pack('<I', len(text)) + text + struct.pack('<Q', number_)
    return out


def bare(data):
    """The guest without its names, for an engine that is not ours."""
    return data[:8] + b''.join(whole for kind, _, whole, _ in sections(data) if kind != 0)


def pack(data):
    """The guest without its names and with our section, and which functions were found."""
    parts = list(sections(data))
    by_name = next((names(body) for _, name, _, body in parts if name == 'name'), {})
    types = next(vector(body, signature) for kind, _, _, body in parts if kind == 1)
    of = next(vector(body, number) for kind, _, _, body in parts if kind == 3)
    codes = next(vector(body, code_of) for kind, _, _, body in parts if kind == 10)
    # Those of the host are counted first.
    host = next((vector(body, imported) for kind, _, _, body in parts if kind == 2), [])
    of, codes = host + of, [b''] * len(host) + codes
    # LLVM puts `.llvm.` and a number behind the names of some functions that only one file knows.
    by_name = {**{name.split('.llvm.')[0]: f for name, f in by_name.items()}, **by_name}
    # Behind the name of a function of Blood stands `$` and a number that is another in each guest.
    called = {}
    for name, f in list(by_name.items()):
        short = '$'.join(name.split('$')[:2])
        if short in JSON or short in HELPERS:
            by_name[short] = f
            called[f] = short
        elif short.startswith('blood$std.json_'):
            called[f] = short
    content, found, heaps = b'', [], {}
    for name in HEAP:
        if name in by_name:
            base, print_ = heap_of(codes[by_name[name]])
            if print_ in HEAP[name]:
                heaps[name] = base
            else:
                print(f'{name} is not the one that gen/guest_vm/heap.c was written after: {print_}')
    # Both or none: they work on the same list.
    whole = len(heaps) == len(HEAP) and len(set(heaps.values())) == 1
    heap_base = next(iter(heaps.values())) if whole else 0
    drop_base = 0
    allocators = {by_name[name]: name for name in heaps}
    for name, place in NATIVE.items():
        f = by_name.get(name)
        if f is None or (name in HEAP or name in WRAPS) and not whole:
            continue
        # A function of the host has no code to look at.
        if (name in WRAPS or name in DROPS) and f < len(host):
            continue
        if name in WRAPS:
            print_ = placed(instructions(codes[f]) or [], heap_base, HEAP_PARTS, allocators)
            if print_ not in WRAPS[name]:
                print(f'{name} is not the one that gen/guest_vm/heap.c was written after: {print_}')
                continue
        if name in DROPS:
            drop_base, print_ = drop_of(codes[f])
            if print_ not in DROPS[name]:
                print(f'{name} is not the one that gen/guest_vm/heap.c was written after: {print_}')
                drop_base = 0
                continue
        if name in JSON:
            print_ = print_of(f, codes, called, len(TYPES[name][0])) if types[of[f]] == TYPES[name] else 'another type'
            if print_ not in JSON[name]:
                print(f'{name} is not the one that gen/guest_vm/json.c was written after: {print_}')
                continue
        if types[of[f]] != TYPES[name]:
            raise SystemExit(f'{name} has another type than it should')
        content += packed(f) + packed(place)
        found.append(name)
    ours = section('blood.native', packed(len(found)) + content + packed(heap_base))
    kept = b''.join(whole for kind, _, whole, _ in parts if kind != 0)
    # In a section of its own: an interpreter from before 0.17.0 refuses a `blood.native` with more in it than it knows.
    drops = section('blood.drops', packed(drop_base)) if drop_base else b''
    return data[:8] + kept + ours + drops, found
