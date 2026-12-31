#!/usr/bin/env python3
"""Writes ops.blood (numbers, fusing tables), run.blood (portable Blood loop) and kernel.c (C tail-call kernel)
of guest/vm from one table of instructions. usage: gen.py [OUT]
Word: op 16 | a 16 | b 16 | c 16.
In run.blood, pc is already behind the first word; in kernel.c, ip points at the first word.
Numbers below 254 are hot handlers. The others go to cold(): 255 | n << 8, and from 256 on 254 | n - 256 << 8."""
import hashlib, os, re, sys

H = os.path.dirname(os.path.abspath(__file__))
if len(sys.argv) > 1:
    OUT = sys.argv[1]
else:
    OUT = os.path.join(H, "..", "..", "guest", "vm")

hot, cold, B, BC, LEN = [], [], {}, {}, {}

def op(n, gen, ln=1):
    """Single generator function rendered to both Blood (XB) and C (XC)."""
    hot.append(n); B[n] = gen; BC[n] = gen; LEN[n] = ln

def dual(n, bgen, cgen, ln=1):
    """Side-by-side Blood and C generators for control/host instructions."""
    hot.append(n); B[n] = bgen; BC[n] = cgen; LEN[n] = ln

class XB:
    """Blood emitter context for one instruction inside a match arm."""
    is_c = False
    def __init__(s, W, off, src=None, dst=None): s.W, s.off, s.src, s.dst = W, off, src or {}, dst
    def f(s, k): return {"a": "(%s >> 16 & 65535)", "b": "(%s >> 32 & 65535)", "c": "(%s >> 48)"}[k] % s.W
    def R(s, k): return s.src.get(k) or "r[%s]" % s.f(k)
    def R32(s, k): return "%s.to_u32()" % s.R(k)
    def Rf(s, k): return "std.f64.from_bits(%s)" % s.R(k)
    def S(s, v): return "%s = %s" % (s.dst, v) if s.dst else "r[%s] = %s" % (s.f("a"), v)
    def S32(s, v): return s.S("(%s).to_u64()" % v)
    def Sf(s, v): return s.S("(%s).to_bits()" % v)
    def i16(s, w): return "(%s.to_i64() >> 48).to_u%s()" % (s.W, w)
    def b16(s, w): return "(%s >> 32).to_i16().to_i%s().to_u%s()" % (s.W, w, w)
    def at(s, k): return "code[pc + %d]" % (s.off + k) if s.off + k else "code[pc]"
    def jump(s, d): return "let _d = %s\nif _d.to_i64() < 0 { fuel -= 1; if fuel == 0 { return stop_interrupted(mut tr, pc + _d%s, base) } }\npc += _d%s\ncontinue" % (d, *[" + %d" % s.off if s.off else ""] * 2)
    def let(s, ty, name, val): return "let %s = %s" % (name, val)
    def b01(s, cond): return "if %s { 1u64 } else { 0u64 }" % cond
    def cmp(s, o, sg, w): return "x.to_i%s() %s y.to_i%s()" % (w, o, w) if sg else "x %s y" % o
    def jif(s, cond): return "if %s {\n%s\n}" % (cond, s.jump("(%s.to_i64() >> 48).to_u64()" % s.W))
    def shr_s(s, w, m): return "(x.to_i%s() >> (y & %d).to_i%s()).to_u%s()" % (w, m, w, w)
    def rot(s, dir_, m): return "x.rotate_%s(y & %d)" % (dir_, m)
    def bitop(s, kind, w):
        fn = {"clz": "leading_zeros", "ctz": "trailing_zeros", "popcnt": "popcount"}[kind]
        return "x.%s()" % fn + (".to_u64()" if w == "32" else "")
    def sext(s, w, bits):
        return "x.to_i%s().to_i%s().to_u%s()" % (bits, w, w) + (".to_u64()" if w == "32" else "")
    def fconv(s, src_w, sg):
        if sg: return "x.to_i%s().to_f64().to_bits()" % src_w
        return "x.to_f64().to_bits()"
    def ea(s, sz):
        return "let e = (%s & 0xffff_ffff) + %s\nif e + %d > mem.len() { return stop_oob() }\n" % (s.R("b"), s.f("c"), sz)
    def load(s, sz, sg, w):
        expr = {
            (1, 0): "mem[e].to_u64()",
            (1, 1): "mem[e].to_i8().to_i%s().to_u%s()%s" % (w, w, ".to_u64()" if w == "32" else ""),
            (2, 0): "std.bytes.load_u16_le(mem, e).to_u64()",
            (2, 1): "std.bytes.load_i16_le(mem, e).to_i%s().to_u%s()%s" % (w, w, ".to_u64()" if w == "32" else ""),
            (4, 0): "std.bytes.load_u32_le(mem, e).to_u64()",
            (4, 1): "std.bytes.load_i32_le(mem, e).to_i64().to_u64()",
            (8, 0): "std.bytes.load_u64_le(mem, e)",
        }[(sz, sg)]
        return s.ea(sz) + s.S(expr)
    def store(s, sz):
        st = {
            1: "mem[e] = v.to_u8()",
            2: "std.bytes.store_u16_le_slice(mut mem, e, v.to_u16())",
            4: "std.bytes.store_u32_le_slice(mut mem, e, v.to_u32())",
            8: "std.bytes.store_u64_le_slice(mut mem, e, v)",
        }[sz]
        return s.ea(sz) + "let v = %s\n%s" % (s.R("a"), st)
    def load128(s):
        v = "let l = std.bytes.load_u64_le(mem, e)\nlet h = std.bytes.load_u64_le(mem, e + 8)\n"
        return s.ea(16) + v + ("%s = l\n%sh = h" % (s.dst, s.dst) if s.dst else "r[%s] = l\nr[%s + 1] = h" % (s.f("a"), s.f("a")))
    def store128(s):
        l, h = (s.src["a"], s.src["a"] + "h") if "a" in s.src else ("r[%s]" % s.f("a"), "r[%s + 1]" % s.f("a"))
        return s.ea(16) + "let l = %s\nlet h = %s\nstd.bytes.store_u64_le_slice(mut mem, e, l)\nstd.bytes.store_u64_le_slice(mut mem, e + 8, h)" % (l, h)
    def copy128(s): return "let l = r[%s]\nlet h = r[%s + 1]\nr[%s] = l\nr[%s + 1] = h" % (s.f("b"), s.f("b"), s.f("a"), s.f("a"))
    def const32s(s): return s.S("(%s.to_i64() >> 32).to_u64()" % s.W)
    def const128(s): return "r[%s] = %s\nr[%s + 1] = %s" % (s.f("a"), s.at(0), s.f("a"), s.at(1))
    def select(s): return "let l = %s\nlet h = %s\nlet y = r[%s & 65535].to_u32() != 0\n" % (s.R("b"), s.R("c"), s.at(0)) + s.S("if y { l } else { h }")
    def select128(s): return "let k = if r[%s & 65535].to_u32() != 0 { %s } else { %s }\nlet l = r[k]\nlet h = r[k + 1]\nr[%s] = l\nr[%s + 1] = h" % (s.at(0), s.f("b"), s.f("c"), s.f("a"), s.f("a"))
    def ea_op(s): return "let e = (%s & 0xffff_ffff) + %s\n" % (s.R("b"), s.at(0)) + s.S("if e > 0xffff_ffff { 0xffff_ffffu64 } else { e }")
    def br(s): return s.jump("(%s.to_i64() >> 32).to_u64()" % s.W)
    def br_z(s, o): return "if %s.to_u32() %s 0 {\n%s\n}" % (s.R("a"), o, s.jump("(%s.to_i64() >> 32).to_u64()" % s.W))
    def br_table(s): return "let i = %s & 0xffff_ffff\nlet n = %s >> 32\nif i > n { i = n }\nlet d = code[pc + %d + (i >> 1)] >> ((i & 1) << 5)\n%s" % (s.R("a"), s.W, s.off, s.jump("d.to_i32().to_i64().to_u64()"))
    def gget(s): return s.S("global")
    def gset(s): return "global = %s & 0xffff_ffff" % s.R("a")
    def mem_size(s): return s.S("mem.len() >> 16")

class XC:
    """C tail-call kernel emitter context (preserve_none + musttail, ip/fp as pointers)."""
    is_c = True
    def __init__(s, W, off, src=None, dst=None): s.W, s.off, s.src, s.dst = W, off, src or {}, dst
    def f(s, k): return {"a": "((uint16_t)(%s >> 16))", "b": "((uint16_t)(%s >> 32))", "c": "(%s >> 48)"}[k] % s.W
    def R(s, k): return s.src.get(k) or "fp[%s]" % s.f(k)
    def R32(s, k): return "(uint32_t)(%s)" % s.R(k)
    def Rf(s, k): return "f64_of(%s)" % s.R(k)
    def S(s, v): return "%s = (uint64_t)(%s);" % (s.dst, v) if s.dst else "fp[%s] = (uint64_t)(%s);" % (s.f("a"), v)
    def S32(s, v): return s.S("(uint32_t)(%s)" % v)
    def Sf(s, v): return s.S("f64_bits(%s)" % v)
    def i16(s, w): return "(uint%s_t)((int64_t)%s >> 48)" % (w, s.W)
    def b16(s, w): return "(uint%s_t)(int%s_t)(int16_t)(uint16_t)(%s >> 32)" % (w, w, s.W)
    def at(s, k): return "ip[%d]" % (1 + s.off + k)
    def jump(s, d): return "int64_t _d = (int64_t)(%s); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + %d + _d); GOTO(ip + %d + _d);" % (d, 1 + s.off, 1 + s.off)
    def let(s, ty, name, val):
        cty = {"32": "uint32_t", "64": "uint64_t", "f": "double"}[ty]
        return "%s %s = %s;" % (cty, name, val)
    def b01(s, cond): return "(uint64_t)(%s)" % cond
    def cmp(s, o, sg, w): return "(int%s_t)x %s (int%s_t)y" % (w, o, w) if sg else "x %s y" % o
    def jif(s, cond): return "if (%s) { %s }" % (cond, s.jump("(int64_t)%s >> 48" % s.W))
    def shr_s(s, w, m): return "(uint%s_t)((int%s_t)x >> (y & %du))" % (w, w, m)
    def rot(s, dir_, m):
        zero = "0u" if m == 31 else "0ull"
        if dir_ == "left": return "(x << (y & %du)) | (x >> ((%s - y) & %du))" % (m, zero, m)
        return "(x >> (y & %du)) | (x << ((%s - y) & %du))" % (m, zero, m)
    def bitop(s, kind, w):
        if w == "32":
            return {"clz": "x ? (uint32_t)__builtin_clz(x) : 32u",
                    "ctz": "x ? (uint32_t)__builtin_ctz(x) : 32u",
                    "popcnt": "(uint32_t)__builtin_popcount(x)"}[kind]
        return {"clz": "x ? (uint64_t)__builtin_clzll(x) : 64ull",
                "ctz": "x ? (uint64_t)__builtin_ctzll(x) : 64ull",
                "popcnt": "(uint64_t)__builtin_popcountll(x)"}[kind]
    def sext(s, w, bits):
        if w == "32": return "(uint64_t)(uint32_t)(int32_t)(int%s_t)x" % bits
        return "(uint64_t)(int64_t)(int%s_t)x" % bits
    def fconv(s, src_w, sg):
        cty = ("int%s_t" if sg else "uint%s_t") % src_w
        return "f64_bits((double)(%s)x)" % cty
    def ea(s, sz):
        return "uint64_t e = (uint64_t)(uint32_t)(%s) + %s;\nif (__builtin_expect(e + %du > memlen, 0)) TRAP(exit_oob);\n" % (s.R("b"), s.f("c"), sz)
    def load(s, sz, sg, w):
        expr = {
            (1, 0): "(uint64_t)mem[e]",
            (1, 1): "(uint64_t)(uint%s_t)(int%s_t)(int8_t)mem[e]" % (w, w),
            (2, 0): "(uint64_t)ld16(mem + e)",
            (2, 1): "(uint64_t)(uint%s_t)(int%s_t)(int16_t)ld16(mem + e)" % (w, w),
            (4, 0): "(uint64_t)ld32(mem + e)",
            (4, 1): "(uint64_t)(int64_t)(int32_t)ld32(mem + e)",
            (8, 0): "ld64(mem + e)",
        }[(sz, sg)]
        return s.ea(sz) + s.S(expr)
    def store(s, sz):
        st = {
            1: "mem[e] = (uint8_t)v;",
            2: "st16(mem + e, (uint16_t)v);",
            4: "st32(mem + e, (uint32_t)v);",
            8: "st64(mem + e, v);",
        }[sz]
        return s.ea(sz) + "uint64_t v = %s;\n%s" % (s.R("a"), st)
    def load128(s):
        v = "uint64_t l = ld64(mem + e);\nuint64_t h = ld64(mem + e + 8);\n"
        return s.ea(16) + v + ("%s = l;\n%sh = h;" % (s.dst, s.dst) if s.dst else "uint64_t d_ = %s;\nfp[d_] = l;\nfp[d_ + 1] = h;" % s.f("a"))
    def store128(s):
        if "a" in s.src:
            return s.ea(16) + "st64(mem + e, %s);\nst64(mem + e + 8, %sh);" % (s.src["a"], s.src["a"])
        return s.ea(16) + "uint64_t s_ = %s;\nst64(mem + e, fp[s_]);\nst64(mem + e + 8, fp[s_ + 1]);" % s.f("a")
    def copy128(s): return "uint64_t d_ = %s, s_ = %s;\nuint64_t l = fp[s_], h = fp[s_ + 1];\nfp[d_] = l;\nfp[d_ + 1] = h;" % (s.f("a"), s.f("b"))
    def const32s(s): return s.S("(int64_t)%s >> 32" % s.W)
    def const128(s): return "uint64_t d_ = %s;\nfp[d_] = %s;\nfp[d_ + 1] = %s;" % (s.f("a"), s.at(0), s.at(1))
    def select(s): return "uint64_t l = %s, h = %s;\nuint32_t y = (uint32_t)fp[%s & 65535u];\n" % (s.R("b"), s.R("c"), s.at(0)) + s.S("y ? l : h")
    def select128(s): return "uint64_t k = (uint32_t)fp[%s & 65535u] ? %s : %s;\nuint64_t l = fp[k], h = fp[k + 1];\nuint64_t d_ = %s;\nfp[d_] = l;\nfp[d_ + 1] = h;" % (s.at(0), s.f("b"), s.f("c"), s.f("a"))
    def ea_op(s): return "uint64_t e = (uint64_t)(uint32_t)(%s) + %s;\n" % (s.R("b"), s.at(0)) + s.S("e > 0xffffffffull ? 0xffffffffull : e")
    def br(s): return s.jump("(int64_t)%s >> 32" % s.W)
    def br_z(s, o): return "if ((uint32_t)(%s) %s 0u) { %s }" % (s.R("a"), o, s.jump("(int64_t)%s >> 32" % s.W))
    def br_table(s): return "uint64_t i = (uint32_t)(%s);\nuint64_t n = %s >> 32;\nif (i > n) i = n;\nuint64_t d = ip[%d + (i >> 1)] >> ((i & 1u) << 5);\n%s" % (s.R("a"), s.W, 1 + s.off, s.jump("(int64_t)(int32_t)d"))
    def gget(s): return s.S("ctx->global")
    def gset(s): return "ctx->global = (uint32_t)(%s);" % s.R("a")
    def mem_size(s): return s.S("memlen >> 16")

# --- Single table of instructions (written once for both Blood and C) ---

def two(x, w, ri):
    rx = x.R32("b") if w == "32" else x.R("b")
    ry = x.i16(w) if ri else (x.R32("c") if w == "32" else x.R("c"))
    return x.let(w, "x", rx) + "\n" + x.let(w, "y", ry) + "\n"

def binop(n, w, efn):
    for ri in (0, 1):
        op("i%s_%s_%s" % (w, n, "ri" if ri else "rr"),
           lambda x, w=w, efn=efn, ri=ri: two(x, w, ri) + (x.S32(efn(x)) if w == "32" else x.S(efn(x))))

CMP = [("eq", "==", 0), ("ne", "!=", 0), ("lt_s", "<", 1), ("lt_u", "<", 0), ("gt_s", ">", 1), ("gt_u", ">", 0), ("le_s", "<=", 1), ("le_u", "<=", 0), ("ge_s", ">=", 1), ("ge_u", ">=", 0)]
FCMP = [("eq", "x == y"), ("ne", "x != y"), ("lt", "x < y"), ("gt", "x > y"), ("le", "x <= y"), ("ge", "x >= y"), ("nlt", "!(x < y)"), ("ngt", "!(x > y)"), ("nle", "!(x <= y)"), ("nge", "!(x >= y)")]

def ftwo(x, a, b): return x.let("f", "x", x.Rf(a)) + "\n" + x.let("f", "y", x.Rf(b)) + "\n"

for w in ("32", "64"):
    for n, o, sg in CMP:
        for ri in (0, 1):
            op("i%s_%s_%s" % (w, n, "ri" if ri else "rr"),
               lambda x, w=w, o=o, sg=sg, ri=ri: two(x, w, ri) + x.S(x.b01(x.cmp(o, sg, w))))
for n, e in FCMP:
    op("f64_" + n, lambda x, e=e: ftwo(x, "b", "c") + x.S(x.b01(e)))

for w in ("32", "64"):
    for n, o, sg in CMP:
        for ri in (0, 1):
            op("br_i%s_%s_%s" % (w, n, "ri" if ri else "rr"),
               lambda x, w=w, o=o, sg=sg, ri=ri:
                   x.let(w, "x", x.R32("a") if w == "32" else x.R("a")) + "\n" +
                   x.let(w, "y", x.b16(w) if ri else (x.R32("b") if w == "32" else x.R("b"))) + "\n" +
                   x.jif(x.cmp(o, sg, w)))
for n, e in FCMP:
    op("br_f64_" + n, lambda x, e=e: ftwo(x, "a", "b") + x.jif(e))

for w, m in (("32", 31), ("64", 63)):
    for n, efn in [
        ("add", lambda x: "x + y"),
        ("sub", lambda x: "x - y"),
        ("mul", lambda x: "x * y"),
        ("and", lambda x: "x & y"),
        ("or", lambda x: "x | y"),
        ("xor", lambda x: "x ^ y"),
        ("shl", lambda x, m=m: "x << (y & %d)" % m),
        ("shr_s", lambda x, w=w, m=m: x.shr_s(w, m)),
        ("shr_u", lambda x, m=m: "x >> (y & %d)" % m),
        ("rotl", lambda x, m=m: x.rot("left", m)),
        ("rotr", lambda x, m=m: x.rot("right", m)),
    ]:
        binop(n, w, efn)

def un(n, t, efn):
    op(n, lambda x, t=t, efn=efn: x.let(t, "x", {"32": x.R32("b"), "64": x.R("b"), "f": x.Rf("b")}[t]) + "\n" + x.S(efn(x)))

for kind in ("clz", "ctz", "popcnt"):
    un("i32_" + kind, "32", lambda x, k=kind: x.bitop(k, "32"))
    un("i64_" + kind, "64", lambda x, k=kind: x.bitop(k, "64"))
for n, bits in [("extend8_s", "8"), ("extend16_s", "16")]:
    un("i32_" + n, "32", lambda x, b=bits: x.sext("32", b))
    un("i64_" + n, "64", lambda x, b=bits: x.sext("64", b))
un("i64_extend32_s", "64", lambda x: x.sext("64", "32"))

op("copy", lambda x: x.S(x.R("b")))
op("copy32", lambda x: x.S32(x.R32("b")))
op("copy128", lambda x: x.copy128())
op("const32", lambda x: x.S("%s >> 32" % x.W))
op("const32s", lambda x: x.const32s())
op("const64", lambda x: x.S(x.at(0)), 2)
op("const128", lambda x: x.const128(), 3)
op("select", lambda x: x.select(), 2)
op("select128", lambda x: x.select128(), 2)

for n, sz, sg, w in [
    ("load32", 4, 0, "32"), ("load64", 8, 0, "64"), ("load8u", 1, 0, "32"), ("load16u", 2, 0, "32"),
    ("i32_load8s", 1, 1, "32"), ("i32_load16s", 2, 1, "32"),
    ("i64_load8s", 1, 1, "64"), ("i64_load16s", 2, 1, "64"), ("i64_load32s", 4, 1, "64"),
]:
    op(n, lambda x, sz=sz, sg=sg, w=w: x.load(sz, sg, w))
op("load128", lambda x: x.load128())
for n, sz in [("store8", 1), ("store16", 2), ("store32", 4), ("store64", 8)]:
    op(n, lambda x, sz=sz: x.store(sz))
op("store128", lambda x: x.store128())
op("ea", lambda x: x.ea_op(), 2)

op("br", lambda x: x.br())
for n, o in (("br_nez", "!="), ("br_eqz", "==")):
    op(n, lambda x, o=o: x.br_z(o))
op("br_table", lambda x: x.br_table())

# --- Side-by-side Blood / C definitions for host/frame control ops ---

# A pause comes before the call has done anything, so it is the call that is done again. In a fused form its own word still lies behind the first one.
B_ENTER = """fuel -= 1
if fuel == 0 { return stop_interrupted(mut tr, pc - 1%s, base) }
let t = ent[f].to_u64()
if t == 0 {
t = prepare(mut tr, m, f)
code = tr.code.view_of()
ent = tr.entry.view_of()
if t == 0 { return stop_bad_code() }
}
let h = code[t]
let back = base
let n = base + %s
if n + (h >> 16 & 65535) > limit { return stop_overflow() }
base = n
r = stack.slice_mut(n, n + WINDOW)
let p = h & 65535
r[p] = pc%s
r[p + 1] = back
let z = h >> 32 & 65535
let k = h >> 48
while k > 0 {
r[z & 65535] = 0
z += 1
k -= 1
}
pc = t + 1
continue"""

C_ENTER = """if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + %d);
uint32_t t = ctx->ent[f];
uint64_t slot = %s;
if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + %d - ctx->code), f, slot);
const uint64_t *target = ctx->code + t;
uint64_t h = *target;
uint64_t *nf = fp + slot;
if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
uint64_t p = h & 65535u;
nf[p] = (uint64_t)(ip + %d - ctx->code);
nf[p + 1] = (uint64_t)(fp - ctx->stack);
uint64_t z = (h >> 32) & 65535u;
uint64_t k = h >> 48;
while (k--) { nf[z & 65535u] = 0; z++; }
fp = nf;
GOTO(target + 1);"""

dual("call",
     lambda x: "let f = %s >> 32\n" % x.W + B_ENTER % (" + %d" % x.off if x.off else "", x.f("a"), " + %d" % x.off if x.off else ""),
     lambda x: "uint64_t f = %s >> 32;\n" % x.W + C_ENTER % (x.off, x.f("a"), 1 + x.off, 1 + x.off))

dual("call_indirect",
     lambda x: "let i = %s & 0xffff_ffff\nif i >= m.table.len() { return stop_indirect() }\nlet f = m.table[i].to_u64()\nif f >= m.kind.len() || m.kind[f].to_u64() != %s { return stop_indirect() }\n" % (x.R("b"), x.f("c")) + B_ENTER % ("", x.f("a"), ""),
     lambda x: "uint64_t i = (uint32_t)(%s);\nif (__builtin_expect(i >= ctx->table_len, 0)) TRAP(exit_indirect);\nuint64_t f = ctx->table[i];\nif (__builtin_expect(f >= ctx->kind_len || ctx->kind[f] != %s, 0)) TRAP(exit_indirect);\n" % (x.R("b"), x.f("c")) + C_ENTER % (x.off, x.f("a"), 1 + x.off, 1 + x.off))

dual("ret",
     lambda x: "let p = %s\npc = r[p]\nbase = r[p + 1]\nr = stack.slice_mut(base, base + WINDOW)\ncontinue" % x.f("a"),
     lambda x: "uint64_t p = %s;\nconst uint64_t *rp = ctx->code + fp[p];\nfp = ctx->stack + fp[p + 1];\nGOTO(rp);" % x.f("a"))

dual("ret1",
     lambda x: "let p = %s\nlet v = %s\npc = r[p]\nlet back = r[p + 1]\nr[0] = v\nbase = back\nr = stack.slice_mut(back, back + WINDOW)\ncontinue" % (x.f("a"), x.R("b")),
     lambda x: "uint64_t p = %s;\nuint64_t v = %s;\nconst uint64_t *rp = ctx->code + fp[p];\nuint64_t *back = ctx->stack + fp[p + 1];\nfp[0] = v;\nfp = back;\nGOTO(rp);" % (x.f("a"), x.R("b")))

# Several results, or one of 128 bits: c slots from b on go to the front of the frame. They lie behind the links, so the copy goes forward.
dual("retn",
     lambda x: "let p = %s\nlet s = %s\nlet n = %s\npc = r[p]\nlet back = r[p + 1]\nlet i: u64 = 0\nwhile i < n {\nr[i & 65535] = r[s + i & 65535]\ni += 1\n}\nbase = back\nr = stack.slice_mut(back, back + WINDOW)\ncontinue" % (x.f("a"), x.f("b"), x.f("c")),
     lambda x: "uint64_t p = %s, s = %s, n = %s;\nconst uint64_t *rp = ctx->code + fp[p];\nuint64_t *back = ctx->stack + fp[p + 1];\nfor (uint64_t i = 0; i < n; i++) fp[i & 65535u] = fp[(s + i) & 65535u];\nfp = back;\nGOTO(rp);" % (x.f("a"), x.f("b"), x.f("c")))

dual("halt",        lambda x: "return stop_done()",        lambda x: "TRAP(exit_done);")
dual("unreachable", lambda x: "return stop_unreachable()", lambda x: "TRAP(exit_unreachable);")

op("gget", lambda x: x.gget())
op("gset", lambda x: x.gset())
op("memory_size", lambda x: x.mem_size())

# What takes long in one instruction takes fuel by its bytes: SPEND here, `spent` in guest.blood. At least 1 is left, so that it pauses at the next jump back or call, and never in between.
dual("memory_grow",
     lambda x: "let n = %s & 0xffff_ffff\nlet old = grow(mut memory, n, m.max_pages)\nif n != 0 && old != 0xffff_ffff { fuel = spent(fuel, memory.len()) }\nmem = memory.slice_mut(0, memory.len())\n" % x.R("b") + x.S("old"),
     lambda x: "uint64_t n = (uint32_t)(%s);\nYIELD(exit_grow, (uint64_t)(ip + %d - ctx->code), n, %s);" % (x.R("b"), 1 + x.off, x.f("a")))

dual("memory_copy",
     lambda x: "if !move_bytes(mut memory, %s & 0xffff_ffff, %s & 0xffff_ffff, %s & 0xffff_ffff) { return stop_oob() }\nfuel = spent(fuel, %s & 0xffff_ffff)\nmem = memory.slice_mut(0, memory.len())" % (x.R("a"), x.R("b"), x.R("c"), x.R("c")),
     lambda x: "uint64_t d = (uint32_t)(%s), s = (uint32_t)(%s), n = (uint32_t)(%s);\nif (__builtin_expect(n > memlen || d > memlen - n || s > memlen - n, 0)) TRAP(exit_oob);\nif (n) __builtin_memmove(mem + d, mem + s, (size_t)n);\nSPEND(n);" % (x.R("a"), x.R("b"), x.R("c")))

dual("memory_fill",
     lambda x: "if !fill_bytes(mut memory, %s & 0xffff_ffff, %s.to_u8(), %s & 0xffff_ffff) { return stop_oob() }\nfuel = spent(fuel, %s & 0xffff_ffff)\nmem = memory.slice_mut(0, memory.len())" % (x.R("a"), x.R("b"), x.R("c"), x.R("c")),
     lambda x: "uint64_t d = (uint32_t)(%s), n = (uint32_t)(%s);\nuint8_t v = (uint8_t)(%s);\nif (__builtin_expect(n > memlen || d > memlen - n, 0)) TRAP(exit_oob);\nif (n) __builtin_memset(mem + d, (int)v, (size_t)n);\nSPEND(n);" % (x.R("a"), x.R("c"), x.R("b")))

# Functions of the guest whose meaning is fixed, see scripts/guest_pack.py. The arguments are where a call has them: from slot a on.
dual("native_memcmp",
     lambda x: "let d = compare(mem, r[@] & 0xffff_ffff, r[@ + 1] & 0xffff_ffff, r[@ + 2] & 0xffff_ffff)\nif d == APART { return stop_oob() }\nfuel = spent(fuel, r[@ + 2] & 0xffff_ffff)\n".replace("@", x.f("a")) + x.S("d"),
     lambda x: "uint64_t *q = &fp[@];\nuint64_t d = compare(mem, memlen, (uint32_t)q[0], (uint32_t)q[1], (uint32_t)q[2]);\nif (__builtin_expect(d == APART, 0)) TRAP(exit_oob);\nSPEND((uint32_t)q[2]);\nq[0] = d;".replace("@", x.f("a")))
dual("native_multi3",
     lambda x: "let e = r[@] & 0xffff_ffff\nif e + 16 > mem.len() { return stop_oob() }\nlet l = r[@ + 1]\nlet h = r[@ + 3]\nstd.bytes.store_u64_le_slice(mut mem, e, l * h)\nstd.bytes.store_u64_le_slice(mut mem, e + 8, l.mul_hi(h) + r[@ + 2] * h + r[@ + 4] * l)".replace("@", x.f("a")),
     lambda x: "const uint64_t *q = &fp[@];\nuint64_t e = (uint32_t)q[0];\nif (__builtin_expect(e + 16u > memlen, 0)) TRAP(exit_oob);\nunsigned __int128 whole = (unsigned __int128)q[1] * q[3];\nst64(mem + e, (uint64_t)whole);\nst64(mem + e + 8, (uint64_t)(whole >> 64) + q[2] * q[3] + q[4] * q[1]);".replace("@", x.f("a")))

# Written as a call. The loop in Blood makes that call; the one in C first tries heap.c or json.c.
def by_heap(name, tried, answer="got", read="0u"):
    dual(name,
         lambda x: "let f = %s >> 32\n" % x.W + B_ENTER % (" + %d" % x.off if x.off else "", x.f("a"), " + %d" % x.off if x.off else ""),
         lambda x: "uint64_t *q = &fp[%s], stop = 0;\n(void)stop;\nuint64_t got = %s;\nSPEND_TO(%s, 2u);\nif (__builtin_expect(got < HEAP_BODY, 1)) {\nq[0] = %s;\nNEXT(1);\n}\nif (got == HEAP_TRAP) TRAP(exit_oob);\nuint64_t f = %s >> 32;\n" % (x.f("a"), tried, read, answer, x.W) + C_ENTER % (x.off, x.f("a"), 1 + x.off, 1 + x.off))
by_heap("native_alloc", "heap_alloc(mem, memlen, ctx->heap, (uint32_t)q[0], (uint32_t)q[1])")
by_heap("native_free", "heap_free(mem, memlen, ctx->heap, (uint32_t)q[0])")
by_heap("native_malloc", "heap_malloc(mem, memlen, ctx->heap, (uint32_t)q[0])")
by_heap("native_realloc", "heap_realloc(mem, memlen, ctx->heap, (uint32_t)q[0], (uint32_t)q[1], &stop)", read="stop")
by_heap("native_json_next", "json_next(mem, memlen, q, &stop)", read="stop")
by_heap("native_json_stop", "json_stop_at(mem, memlen, q, &stop)", "stop", "stop > q[2] ? stop - q[2] : 0u")
by_heap("native_push_u64", "text_push_u64(mem, memlen, (uint32_t)q[0], q[1])")
by_heap("native_map_case", "text_map_case(mem, memlen, (uint32_t)q[0], (uint32_t)q[1], (uint32_t)q[2], &stop)", read="stop")
by_heap("native_schedule_drop", "drop_schedule(mem, memlen, ctx->drop_q, (uint32_t)q[0], (uint32_t)q[1])")
by_heap("native_str_copy", "text_str_copy_bytes(mem, memlen, (uint32_t)q[0], q[1], q[2], &stop)", read="stop")
by_heap("native_push_f64", "text_push_f64_ryu(mem, memlen, (uint32_t)q[0], q[1], (uint32_t)q[2])")

for n, o in [("add", "+"), ("sub", "-"), ("mul", "*"), ("div", "/")]:
    op("f64_" + n, lambda x, o=o: ftwo(x, "b", "c") + x.Sf("x %s y" % o))
un("f64_abs", "64", lambda x: "x & 0x7fffffffffffffffULL" if x.is_c else "x & 0x7fff_ffff_ffff_ffff")
un("f64_neg", "64", lambda x: "x ^ 0x8000000000000000ULL" if x.is_c else "x ^ 0x8000_0000_0000_0000")
un("f64_convert_i32_s", "32", lambda x: x.fconv("32", 1))
un("f64_convert_i32_u", "32", lambda x: x.fconv("32", 0))
un("f64_convert_i64_s", "64", lambda x: x.fconv("64", 1))
un("f64_convert_i64_u", "64", lambda x: x.fconv("64", 0))

# --- cold: Blood-only rare instructions (kernel.c yields STOP_COLD back to Blood) ---
def co(n, body, ln=1): cold.append(n); B[n] = body; LEN[n] = ln
def c1(n, pre, e): co(n, pre + "r[a] = " + e)
F = "let x = std.f64.from_bits(x0)\n"
c1("f64_ceil", F, "std.f64.ceil(x).to_bits()"); c1("f64_floor", F, "std.f64.floor(x).to_bits()"); c1("f64_trunc", F, "std.f64.trunc(x).to_bits()"); c1("f64_sqrt", F, "std.f64.sqrt(x).to_bits()")
c1("f64_copysign", "", "x0 & 0x7fff_ffff_ffff_ffff | y0 & 0x8000_0000_0000_0000"); c1("f32_demote_f64", F, "x.to_f32().to_bits().to_u64()")
c1("i32_trunc_sat_f64_s", F, "sat_i32(x)"); c1("i32_trunc_sat_f64_u", F, "sat_u32(x)"); c1("i64_trunc_sat_f64_s", F, "sat_i64(x)"); c1("i64_trunc_sat_f64_u", F, "sat_u64(x)")
for w, MIN in (("32", "0x8000_0000"), ("64", "0x8000_0000_0000_0000")):
    g = "let x = x0%s\nlet y = y0%s\nif y == 0 { return 255 }\n" % ((".to_u32()",) * 2 if w == "32" else ("", "")); z = ".to_u64()" if w == "32" else ""; M = "0xffff_ffff" if w == "32" else "0xffff_ffff_ffff_ffff"
    c1("i%s_div_s" % w, g + "if x == %s && y == %s { return 255 }\n" % (MIN, M), "(x.to_i%s() / y.to_i%s()).to_u64()%s" % (w, w, " & 0xffff_ffff" if w == "32" else "")); c1("i%s_div_u" % w, g, "(x / y)" + z)
    c1("i%s_rem_s" % w, g, "if y == %s { 0u64 } else { (x.to_i%s() %% y.to_i%s()).to_u64()%s }" % (M, w, w, " & 0xffff_ffff" if w == "32" else "")); c1("i%s_rem_u" % w, g, "(x %% y)%s" % z)
halves = []
def lanes(n, w, sg, e, imm=False):
    t = "%s%d" % ("i" if sg else "u", w); halves.append("""priv fn %s(p: u64, q: u64) -> u64 {
    let z: u64 = 0
    let i: u64 = 0
    while i < 64 {
        let x = (p >> i).to_%s()
        let y = (q >> i).to_%s()
        z |= (%s).to_u64() << i
        i += %d
    }
    z
}""" % (n, t, t, e, w))
def v2(n, w, sg, e): lanes(n, w, sg, e); co(n, "r[a] = %s(x0, y0)\nr[a + 1] = %s(x1, y1)" % (n, n))
def vw(n, e): co(n, "r[a] = %s\nr[a + 1] = %s" % (e("x0", "y0"), e("x1", "y1")))
def m(w, c): return "if %s { %du%d } else { 0u%d }" % (c, (1 << w) - 1, w, w)
vw("i8x16_eq", lambda x, y: "same8(%s, %s)" % (x, y)); vw("i8x16_ne", lambda x, y: "~same8(%s, %s)" % (x, y))
for n, w, s, o in [("lt_s", 8, 1, "<"), ("lt_u", 8, 0, "<"), ("gt_s", 8, 1, ">"), ("gt_u", 8, 0, ">"), ("ge_u", 8, 0, ">=")]: v2("i8x16_" + n, w, s, m(w, "x %s y" % o))
v2("i32x4_eq", 32, 0, m(32, "x == y")); v2("i32x4_gt_s", 32, 1, m(32, "x > y")); v2("i32x4_gt_u", 32, 0, m(32, "x > y"))
def m64(c): return "if %s { 0xffff_ffff_ffff_ffffu64 } else { 0u64 }" % c
vw("i64x2_eq", lambda x, y: m64("%s == %s" % (x, y))); vw("i64x2_lt_s", lambda x, y: m64("%s.to_i64() < %s.to_i64()" % (x, y))); vw("i64x2_gt_s", lambda x, y: m64("%s.to_i64() > %s.to_i64()" % (x, y)))
vw("f64x2_gt", lambda x, y: m64("std.f64.from_bits(%s) > std.f64.from_bits(%s)" % (x, y)))
vw("v128_and", lambda x, y: "%s & %s" % (x, y)); vw("v128_or", lambda x, y: "%s | %s" % (x, y)); vw("v128_xor", lambda x, y: "%s ^ %s" % (x, y)); vw("v128_andnot", lambda x, y: "%s & ~%s" % (x, y))
for n, w, e in [("i8x16_add", 8, "x + y"), ("i8x16_sub", 8, "x - y"), ("i16x8_add", 16, "x + y"), ("i16x8_mul", 16, "x * y"), ("i32x4_add", 32, "x + y"), ("i32x4_mul", 32, "x * y"),
    ("i8x16_add_sat_u", 8, "if x > 255 - y { 255u8 } else { x + y }"), ("i8x16_sub_sat_u", 8, "if x < y { 0u8 } else { x - y }"), ("i8x16_min_u", 8, "if x < y { x } else { y }"), ("i8x16_max_u", 8, "if x > y { x } else { y }")]: v2(n, w, 0, e)
vw("i64x2_add", lambda x, y: "%s + %s" % (x, y)); vw("i64x2_sub", lambda x, y: "%s - %s" % (x, y))
for n, o in [("add", "+"), ("sub", "-"), ("mul", "*"), ("div", "/")]: vw("f64x2_" + n, lambda x, y, o=o: "(std.f64.from_bits(%s) %s std.f64.from_bits(%s)).to_bits()" % (x, o, y))
vw("f64x2_abs", lambda x, y: "%s & 0x7fff_ffff_ffff_ffff" % x)
lanes("neg8", 8, 0, "y - x"); vw("i8x16_neg", lambda x, y: "neg8(%s, 0)" % x)
co("i8x16_swizzle", "r[a] = pick(x0, x1, 0, 0, y0 | over16(y0))\nr[a + 1] = pick(x0, x1, 0, 0, y1 | over16(y1))")
co("i8x16_shuffle", "r[a] = pick(x0, x1, y0, y1, more)\nr[a + 1] = pick(x0, x1, y0, y1, code[pc + 1])", 3)
co("i8x16_narrow_i16x8_u", "r[a] = narrow(x0) | narrow(x1) << 32\nr[a + 1] = narrow(y0) | narrow(y1) << 32")
vw("i32x4_dot_i16x8_s", lambda x, y: "dot(%s, %s)" % (x, y))
def ext(n, w, sg, hi):
    t = "%s%d" % ("i" if sg else "u", w); f = "wide%s" % t
    if not any(f + "(" in h for h in halves): halves.append("""priv fn %s(p: u64) -> u64 {
    let z: u64 = 0
    let i: u64 = 0
    while i < 32 {
        z |= (p >> i).to_%s()%s.to_u64() << (i * 2)
        i += %d
    }
    z
}""" % (f, t, (".to_i%d()" % (w * 2) + (".to_u%d()" % (w * 2) if w < 32 else "")) if sg else "", w))
    v = "x1" if hi else "x0"; co(n, "r[a] = %s(%s)\nr[a + 1] = %s(%s >> 32)" % (f, v, f, v))
ext("i16x8_extend_low_i8x16_s", 8, 1, 0); ext("i16x8_extend_low_i8x16_u", 8, 0, 0); ext("i16x8_extend_high_i8x16_u", 8, 0, 1); ext("i32x4_extend_low_i16x8_s", 16, 1, 0); ext("i32x4_extend_low_i16x8_u", 16, 0, 0); ext("i64x2_extend_low_i32x4_s", 32, 1, 0); ext("i64x2_extend_low_i32x4_u", 32, 0, 0)
def sh(n, w, sg, o):
    t = "%s%d" % ("i" if sg else "u", w); halves.append("""priv fn %s(p: u64, s: u64) -> u64 {
    let k = (s & %d).to_%s()
    let z: u64 = 0
    let i: u64 = 0
    while i < 64 {
        z |= ((p >> i).to_%s() %s k)%s.to_u64() << i
        i += %d
    }
    z
}""" % (n, w - 1, t, t, o, ".to_u%d()" % w if sg else "", w)); co(n, "r[a] = %s(x0, y0)\nr[a + 1] = %s(x1, y0)" % (n, n))
for n, w, s, o in [("i8x16_shl", 8, 0, "<<"), ("i8x16_shr_s", 8, 1, ">>"), ("i8x16_shr_u", 8, 0, ">>"), ("i16x8_shr_u", 16, 0, ">>"), ("i32x4_shl", 32, 0, "<<"), ("i32x4_shr_u", 32, 0, ">>")]: sh(n, w, s, o)
co("i64x2_shl", "r[a] = x0 << (y0 & 63)\nr[a + 1] = x1 << (y0 & 63)"); co("i64x2_shr_u", "r[a] = x0 >> (y0 & 63)\nr[a + 1] = x1 >> (y0 & 63)")
co("i64x2_shr_s", "let s = (y0 & 63).to_i64()\nr[a] = (x0.to_i64() >> s).to_u64()\nr[a + 1] = (x1.to_i64() >> s).to_u64()")
co("v128_any_true", "r[a] = if x0 | x1 != 0 { 1u64 } else { 0u64 }"); co("i8x16_all_true", "r[a] = if same8(x0, 0) | same8(x1, 0) == 0 { 1u64 } else { 0u64 }"); co("i8x16_bitmask", "r[a] = bits8(x0) | bits8(x1) << 8")
co("v128_bitselect", "let m0 = r[more & 65535]\nlet m1 = r[(more & 65535) + 1]\nr[a] = x0 & m0 | y0 & ~m0\nr[a + 1] = x1 & m1 | y1 & ~m1", 2)
for n, e in [("i8x16_splat", "(x0 & 255) * 0x0101_0101_0101_0101"), ("i16x8_splat", "(x0 & 65535) * 0x0001_0001_0001_0001"), ("i32x4_splat", "(x0 & 0xffff_ffff) * 0x0000_0001_0000_0001"), ("i64x2_splat", "x0")]: co(n, "let v = %s\nr[a] = v\nr[a + 1] = v" % e)
for n, k, mask in [("i8x16_extract_lane_u", 3, "255"), ("i16x8_extract_lane_u", 2, "65535"), ("i32x4_extract_lane", 1, "0xffff_ffff")]: co(n, "r[a] = (if c >> %d == 0 { x0 } else { x1 }) >> ((c & %d) * %d) & %s" % (k, (1 << k) - 1, 64 >> k, mask))
co("i64x2_extract_lane", "r[a] = if c == 0 { x0 } else { x1 }")
def put(n, k, mask, lane, v): return "let s = (%s & %d) * %d\nlet keep = ~(%s << s)\nlet v = (%s & %s) << s\nif %s >> %d == 0 { x0 = x0 & keep | v } else { x1 = x1 & keep | v }\nr[a] = x0\nr[a + 1] = x1" % (lane, (1 << k) - 1, 64 >> k, mask, v, mask, lane, k)
for n, k, mask in [("i8x16_replace_lane", 3, "0xffu64"), ("i16x8_replace_lane", 2, "0xffffu64"), ("i32x4_replace_lane", 1, "0xffff_ffffu64")]: co(n, put(n, k, mask, "more", "y0"), 2)
co("i64x2_replace_lane", "if more == 0 { x0 = y0 } else { x1 = y0 }\nr[a] = x0\nr[a + 1] = x1", 2)
def cea(n): return "let e = (x0 & 0xffff_ffff) + c\nif e + %d > mem.len() { return 254 }\n" % n
co("v128_load64_zero", cea(8) + "r[a] = std.bytes.load_u64_le(mem, e)\nr[a + 1] = 0"); co("v128_load32_zero", cea(4) + "r[a] = std.bytes.load_u32_le(mem, e).to_u64()\nr[a + 1] = 0"); co("v128_load64_splat", cea(8) + "let v = std.bytes.load_u64_le(mem, e)\nr[a] = v\nr[a + 1] = v"); co("v128_load8_splat", cea(1) + "let v = mem[e].to_u64() * 0x0101_0101_0101_0101\nr[a] = v\nr[a + 1] = v")
V = "x0 = r[more & 65535]\nx1 = r[(more & 65535) + 1]\nlet lane = more >> 16\n"
co("v128_load8_lane", cea(1) + "let got = mem[e].to_u64()\n" + V + put("", 3, "0xffu64", "lane", "got"), 2); co("v128_load16_lane", cea(2) + "let got = std.bytes.load_u16_le(mem, e).to_u64()\n" + V + put("", 2, "0xffffu64", "lane", "got"), 2); co("v128_load32_lane", cea(4) + "let got = std.bytes.load_u32_le(mem, e).to_u64()\n" + V + put("", 1, "0xffff_ffffu64", "lane", "got"), 2); co("v128_load64_lane", cea(8) + "let got = std.bytes.load_u64_le(mem, e)\n" + V + "if lane == 0 { x0 = got } else { x1 = got }\nr[a] = x0\nr[a + 1] = x1", 2)
co("v128_store16_lane", cea(2) + "std.bytes.store_u16_le_slice(mut mem, e, (r[a + (more >> 2)] >> ((more & 3) * 16)).to_u16())", 2); co("v128_store32_lane", cea(4) + "std.bytes.store_u32_le_slice(mut mem, e, (r[a + (more >> 1)] >> ((more & 1) * 32)).to_u32())", 2); co("v128_store64_lane", cea(8) + "std.bytes.store_u64_le_slice(mut mem, e, r[a + more])", 2)

# --- the rest of the specification. Those the apps execute often have a version in C below.
def f32(e): return "std.f32.from_bits(%s.to_u32())" % e
G = "let x = %s\n" % f32("x0"); G2 = G + "let y = %s\n" % f32("y0"); F2 = F + "let y = std.f64.from_bits(y0)\n"
def b32(e): return "(%s).to_bits().to_u64()" % e
ROUND = [("ceil", "std.f64.ceil(%s)"), ("floor", "std.f64.floor(%s)"), ("trunc", "std.f64.trunc(%s)"), ("nearest", "nearest(%s)")]
FOP = [("add", "+"), ("sub", "-"), ("mul", "*"), ("div", "/")]
FREL = [("eq", "=="), ("ne", "!="), ("lt", "<"), ("gt", ">"), ("le", "<="), ("ge", ">=")]
for n, o in FREL: c1("f32_" + n, G2, "if x %s y { 1u64 } else { 0u64 }" % o)
for n, o in FOP: c1("f32_" + n, G2, b32("x %s y" % o))
# Every f32 is an f64, and so is what rounding to a whole number makes of it.
for n, e in ROUND: c1("f32_" + n, G, b32("(%s).to_f32()" % (e % "x.to_f64()")))
c1("f32_sqrt", G, b32("std.f32.sqrt(x)")); c1("f32_min", G2, b32("least32(x, y)")); c1("f32_max", G2, b32("most32(x, y)"))
c1("f32_abs", "", "x0 & 0x7fff_ffff"); c1("f32_neg", "", "(x0 ^ 0x8000_0000) & 0xffff_ffff"); c1("f32_copysign", "", "x0 & 0x7fff_ffff | y0 & 0x8000_0000")
c1("f64_nearest", F, "nearest(x).to_bits()"); c1("f64_min", F2, "least(x, y).to_bits()"); c1("f64_max", F2, "most(x, y).to_bits()")
c1("f64_promote_f32", G, "x.to_f64().to_bits()")
for n, e in [("i32_s", "x0.to_i32()"), ("i32_u", "x0.to_u32()"), ("i64_s", "x0.to_i64()"), ("i64_u", "x0")]: c1("f32_convert_" + n, "", b32("%s.to_f32()" % e))
for w, sg, low, high, to in [("i32", "s", "x > -2147483649.0", "2147483648.0", "x.to_i32().to_u32().to_u64()"), ("i32", "u", "x > -1.0", "4294967296.0", "x.to_u32().to_u64()"), ("i64", "s", "x >= -9223372036854775808.0", "9223372036854775808.0", "x.to_i64().to_u64()"), ("i64", "u", "x > -1.0", "18446744073709551616.0", "x.to_u64()")]:
    for f, get in [("f32", "let x = %s.to_f64()\n" % f32("x0")), ("f64", F)]:
        c1("%s_trunc_%s_%s" % (w, f, sg), get + "if !(%s && x < %s) { return 255 }\n" % (low, high), to)
    c1("%s_trunc_sat_f32_%s" % (w, sg), "let x = %s.to_f64()\n" % f32("x0"), "sat_%s%s(x)" % ("i" if sg == "s" else "u", w[1:]))

have = lambda n: n in cold
def v1(n, w, sg, e): lanes(n, w, sg, e); co(n, "r[a] = %s(x0, 0)\nr[a + 1] = %s(x1, 0)" % (n, n))
for w, shape in ((8, "i8x16"), (16, "i16x8"), (32, "i32x4")):
    lo, hi, most = -(1 << w - 1), (1 << w - 1) - 1, (1 << w) - 1
    for n, o in [("eq", "=="), ("ne", "!="), ("lt", "<"), ("gt", ">"), ("le", "<="), ("ge", ">=")]:
        for sg in ([0] if n in ("eq", "ne") else [1, 0]):
            name = "%s_%s%s" % (shape, n, "" if n in ("eq", "ne") else "_s" if sg else "_u")
            if not have(name): v2(name, w, sg, m(w, "x %s y" % o))
    v1(shape + "_abs", w, 0, "if x >> %d != 0 { 0 - x } else { x }" % (w - 1))
    if not have(shape + "_neg"): v1(shape + "_neg", w, 0, "0 - x")
    for n, o in [("add", "+"), ("sub", "-"), ("mul", "*")]:
        if not have("%s_%s" % (shape, n)) and (shape, n) != ("i8x16", "mul"): v2("%s_%s" % (shape, n), w, 0, "x %s y" % o)
    for n, o in [("min", "<"), ("max", ">")]:
        for sg in (1, 0):
            name = "%s_%s_%s" % (shape, n, "s" if sg else "u")
            if not have(name): v2(name, w, sg, "(if x %s y { x } else { y })%s" % (o, ".to_u%d()" % w if sg else ""))
    if w < 32:
        for n, o in [("add", "+"), ("sub", "-")]: v2("%s_%s_sat_s" % (shape, n), w, 1, "between(x.to_i32() %s y.to_i32(), %d, %d).to_u%d()" % (o, lo, hi, w))
        if not have(shape + "_add_sat_u"): v2(shape + "_add_sat_u", w, 0, "if x > %d - y { %du%d } else { x + y }" % (most, most, w)); v2(shape + "_sub_sat_u", w, 0, "if x < y { 0u%d } else { x - y }" % w)
        v2(shape + "_avgr_u", w, 0, "((x.to_u32() + y.to_u32() + 1) >> 1).to_u%d()" % w)
    for n, sg, o in [("shl", 0, "<<"), ("shr_s", 1, ">>"), ("shr_u", 0, ">>")]:
        if not have("%s_%s" % (shape, n)): sh("%s_%s" % (shape, n), w, sg, o)
    if w > 8:
        co(shape + "_all_true", "r[a] = if %s_eq(x0, 0) | %s_eq(x1, 0) == 0 { 1u64 } else { 0u64 }" % (shape, shape))
        co(shape + "_bitmask", "r[a] = signs(x0, %d) | signs(x1, %d) << %d" % (w, w, 64 // w))
v1("i8x16_popcnt", 8, 0, "x.to_u64().popcount().to_u8()")
v2("i16x8_q15mulr_sat_s", 16, 1, "between((x.to_i32() * y.to_i32() + 0x4000) >> 15, -32768, 32767).to_u16()")
co("v128_not", "r[a] = ~x0\nr[a + 1] = ~x1")
for wide, narrow, w in (("i16x8", "i8x16", 8), ("i32x4", "i16x8", 16), ("i64x2", "i32x4", 32)):
    for sg in ("s", "u"):
        for part in ("low", "high"):
            name = "%s_extend_%s_%s_%s" % (wide, part, narrow, sg)
            if not have(name): ext(name, w, sg == "s", part == "high")
            f = "wide%s%d" % ("i" if sg == "s" else "u", w); x, y = ("x1", "y1") if part == "high" else ("x0", "y0")
            times = (lambda p, q: "%s * %s" % (p, q)) if w == 32 else (lambda p, q: "%s_mul(%s, %s)" % (wide, p, q))
            co("%s_extmul_%s_%s_%s" % (wide, part, narrow, sg), "let p = %s\nlet q = %s\nr[a] = p\nr[a + 1] = q" % (times("%s(%s)" % (f, x), "%s(%s)" % (f, y)), times("%s(%s >> 32)" % (f, x), "%s(%s >> 32)" % (f, y))))
        if w < 32: v1("%s_extadd_pairwise_%s_%s" % (wide, narrow, sg), w * 2, 0, "(x.to_i%d().to_i%d() + (x >> %d).to_i%d().to_i%d()).to_u%d()" % (w, 2 * w, w, w, 2 * w, 2 * w) if sg == "s" else "(x & %d) + (x >> %d)" % ((1 << w) - 1, w))
for to, w in (("i8x16", 16), ("i16x8", 32)):
    for sg in ("s", "u"):
        name = "%s_narrow_%s_%s" % (to, "i16x8" if w == 16 else "i32x4", sg)
        if have(name): continue
        h = w // 2; low, high = (-(1 << h - 1), (1 << h - 1) - 1) if sg == "s" else (0, (1 << h) - 1)
        halves.append("""priv fn %s(p: u64) -> u64 {
    let z: u64 = 0
    let i: u64 = 0
    while i < 64 {
        z |= between((p >> i).to_i%d()%s, %d, %d).to_u%d().to_u64() << (i >> 1)
        i += %d
    }
    z
}""" % (name, w, ".to_i32()" if w == 16 else "", low, high, h, w))
        co(name, "r[a] = %s(x0) | %s(x1) << 32\nr[a + 1] = %s(y0) | %s(y1) << 32" % ((name,) * 4))
vw("i64x2_abs", lambda x, y: "if %s >> 63 != 0 { 0 - %s } else { %s }" % (x, x, x)); vw("i64x2_neg", lambda x, y: "0 - %s" % x); vw("i64x2_mul", lambda x, y: "%s * %s" % (x, y))
co("i64x2_all_true", "r[a] = if x0 != 0 && x1 != 0 { 1u64 } else { 0u64 }"); co("i64x2_bitmask", "r[a] = x0 >> 63 | (x1 >> 63) << 1")
vw("i64x2_ne", lambda x, y: m64("%s != %s" % (x, y))); vw("i64x2_le_s", lambda x, y: m64("%s.to_i64() <= %s.to_i64()" % (x, y))); vw("i64x2_ge_s", lambda x, y: m64("%s.to_i64() >= %s.to_i64()" % (x, y)))
def d(e): return "std.f64.from_bits(%s)" % e
S32 = "std.f32.from_bits(x)"; T32 = "std.f32.from_bits(y)"
for n, o in FREL:
    v2("f32x4_" + n, 32, 0, m(32, "%s %s %s" % (S32, o, T32)))
    if not have("f64x2_" + n): vw("f64x2_" + n, lambda x, y, o=o: m64("%s %s %s" % (d(x), o, d(y))))
for n, o in FOP: v2("f32x4_" + n, 32, 0, "(%s %s %s).to_bits()" % (S32, o, T32))
for n, e in ROUND: v1("f32x4_" + n, 32, 0, "(%s).to_f32().to_bits()" % (e % (S32 + ".to_f64()"))); vw("f64x2_" + n, lambda x, y, e=e: "(%s).to_bits()" % (e % d(x)))
v1("f32x4_abs", 32, 0, "x & 0x7fff_ffff"); v1("f32x4_neg", 32, 0, "x ^ 0x8000_0000"); v1("f32x4_sqrt", 32, 0, "std.f32.sqrt(%s).to_bits()" % S32)
vw("f64x2_neg", lambda x, y: "%s ^ 0x8000_0000_0000_0000" % x); vw("f64x2_sqrt", lambda x, y: "std.f64.sqrt(%s).to_bits()" % d(x))
for n, f in (("min", "least"), ("max", "most")): v2("f32x4_" + n, 32, 0, "%s32(%s, %s).to_bits()" % (f, S32, T32)); vw("f64x2_" + n, lambda x, y, f=f: "%s(%s, %s).to_bits()" % (f, d(x), d(y)))
v2("f32x4_pmin", 32, 0, "if %s < %s { y } else { x }" % (T32, S32)); v2("f32x4_pmax", 32, 0, "if %s < %s { y } else { x }" % (S32, T32))
vw("f64x2_pmin", lambda x, y: "if %s < %s { %s } else { %s }" % (d(y), d(x), y, x)); vw("f64x2_pmax", lambda x, y: "if %s < %s { %s } else { %s }" % (d(x), d(y), y, x))
for sg in ("s", "u"):
    i = "i" if sg == "s" else "u"
    v1("i32x4_trunc_sat_f32x4_" + sg, 32, 0, "sat_%s32(%s.to_f64()).to_u32()" % (i, S32)); v1("f32x4_convert_i32x4_" + sg, 32, 0, "x.to_%s32().to_f32().to_bits()" % i if sg == "s" else "x.to_f32().to_bits()")
    co("i32x4_trunc_sat_f64x2_%s_zero" % sg, "r[a] = sat_%s32(%s) | sat_%s32(%s) << 32\nr[a + 1] = 0" % (i, d("x0"), i, d("x1")))
    co("f64x2_convert_low_i32x4_" + sg, "r[a] = x0.to_%s32().to_f64().to_bits()\nr[a + 1] = (x0 >> 32).to_%s32().to_f64().to_bits()" % (i, i))
co("f32x4_demote_f64x2_zero", "r[a] = %s.to_f32().to_bits().to_u64() | %s.to_f32().to_bits().to_u64() << 32\nr[a + 1] = 0" % (d("x0"), d("x1")))
co("f64x2_promote_low_f32x4", "r[a] = %s.to_f64().to_bits()\nr[a + 1] = %s.to_f64().to_bits()" % (f32("x0"), f32("(x0 >> 32)")))
for n, k, t in (("i8x16", 3, 8), ("i16x8", 2, 16)): co(n + "_extract_lane_s", "r[a] = ((if c >> %d == 0 { x0 } else { x1 }) >> ((c & %d) * %d)).to_i%d().to_i32().to_u32().to_u64()" % (k, (1 << k) - 1, t, t))
for n, w in (("8x8", 8), ("16x4", 16), ("32x2", 32)):
    for sg in ("s", "u"): f = "wide%s%d" % ("i" if sg == "s" else "u", w); co("v128_load%s_%s" % (n, sg), cea(8) + "let v = std.bytes.load_u64_le(mem, e)\nr[a] = %s(v)\nr[a + 1] = %s(v >> 32)" % (f, f))
co("v128_load16_splat", cea(2) + "let v = std.bytes.load_u16_le(mem, e).to_u64() * 0x0001_0001_0001_0001\nr[a] = v\nr[a + 1] = v"); co("v128_load32_splat", cea(4) + "let v = std.bytes.load_u32_le(mem, e).to_u64() * 0x0000_0001_0000_0001\nr[a] = v\nr[a + 1] = v")
co("v128_store8_lane", cea(1) + "mem[e] = (r[a + (more >> 3)] >> ((more & 7) * 8)).to_u8()", 2)
# Globals but the one that points to the stack lie before the first frame.
co("global_get", "stack[base + a] = stack[w >> 32]"); co("global_get128", "stack[base + a] = stack[w >> 32]\nstack[base + a + 1] = stack[(w >> 32) + 1]")
co("global_set", "stack[w >> 32] = stack[base + a]"); co("global_set128", "stack[w >> 32] = stack[base + a]\nstack[(w >> 32) + 1] = stack[base + a + 1]")
# A function of the host: the loop ends with Stop.Asks, and Guest.answer goes on from there. In b and c the number of the function. Behind the escape, so it costs the others nothing.
co("ask", None)
assert len(cold) <= 512

# --- fused forms: same generator for both Blood and C ---
T = {
    "i64_xor_rr const64 i64_mul_rr": (1, "c"),
    "const32 store32": (0, "a"),
    "load128 store128": (0, "a"),
    "const64 i64_lt_s_rr select": (0, "c"),
    "gget i32_add_ri gset": (0, "b"),
    "i32_add_rr i32_xor_rr i32_rotl_ri": (1, "b"),
    "const64 i64_and_rr const64": (0, "c"),
}
forms = [l.split() for l in open(os.path.join(H, "forms.txt")) if l.strip() and not l.startswith("#")]

def fused(parts, table, Xcls):
    t = T.get(" ".join(parts)); out = []; at = 0
    if t:
        if Xcls.is_c:
            out.append("uint64_t t = 0;" + ("\nuint64_t th = 0;" if parts[t[0]] == "load128" else ""))
        else:
            out.append("let t: u64 = 0" + ("\nlet th: u64 = 0" if parts[t[0]] == "load128" else ""))
    for i, p in enumerate(parts):
        W = ("W" if Xcls.is_c else "w") if i == 0 else "w%d" % i
        src = {t[1]: "t"} if t and i == t[0] + 1 else None
        dst = "t" if t and i == t[0] else None
        sub = table[p](Xcls(W, at, src, dst))
        if i:
            if Xcls.is_c:
                if re.search(r"\b%s\b" % W, sub):
                    out.append("uint64_t %s = ip[%d];" % (W, at))
            else:
                out.append("let %s = code[pc%s]" % (W, " + %d" % (at - 1) if at > 1 else ""))
        out.append("{\n%s\n}" % sub)
        at += LEN[p]
    return "\n".join(out), at

# Rare instructions that our two apps still execute thousands of times: the loop in C has them too, behind a second jump, and need not go back to Blood
# for them. a b c, x0 x1 y0 y1 and more as in the bodies above. Those not listed here are left to cold().
CC = {
    "f32_demote_f64": "float s = (float)f64_of(x0);\nuint32_t u;\n__builtin_memcpy(&u, &s, 4);\nfp[a] = u;",
    "i32_div_s": "uint32_t x = (uint32_t)x0, y = (uint32_t)y0;\nif (y == 0u || (x == 0x80000000u && y == 0xffffffffu)) TRAP(exit_trapped);\nfp[a] = (uint32_t)((int32_t)x / (int32_t)y);",
    "i32_div_u": "if ((uint32_t)y0 == 0u) TRAP(exit_trapped);\nfp[a] = (uint32_t)x0 / (uint32_t)y0;",
    "i32_rem_u": "if ((uint32_t)y0 == 0u) TRAP(exit_trapped);\nfp[a] = (uint32_t)x0 % (uint32_t)y0;",
    "i64_div_u": "if (y0 == 0u) TRAP(exit_trapped);\nfp[a] = x0 / y0;",
    "i64_rem_u": "if (y0 == 0u) TRAP(exit_trapped);\nfp[a] = x0 % y0;",
    "i8x16_eq": "fp[a] = same8(x0, y0);\nfp[a + 1] = same8(x1, y1);",
    "i8x16_ne": "fp[a] = ~same8(x0, y0);\nfp[a + 1] = ~same8(x1, y1);",
    **{"f32_" + n: "fp[a] = f32_of(x0) %s f32_of(y0);" % o for n, o in FREL},
    **{"f32_" + n: "fp[a] = f32_bits(f32_of(x0) %s f32_of(y0));" % o for n, o in FOP},
    "f32_abs": "fp[a] = x0 & 0x7fffffffu;",
    "f32_neg": "fp[a] = (uint32_t)x0 ^ 0x80000000u;",
    "f64_promote_f32": "fp[a] = f64_bits((double)f32_of(x0));",
    "f32_convert_i32_s": "fp[a] = f32_bits((float)(int32_t)x0);",
    "f32_convert_i32_u": "fp[a] = f32_bits((float)(uint32_t)x0);",
    "f32_convert_i64_s": "fp[a] = f32_bits((float)(int64_t)x0);",
    "f32_convert_i64_u": "fp[a] = f32_bits((float)x0);",
    "global_get": "fp[a] = ctx->stack[W >> 32];",
    "global_set": "ctx->stack[W >> 32] = fp[a];",
    "v128_not": "fp[a] = ~x0;\nfp[a + 1] = ~x1;",
    "v128_and": "fp[a] = x0 & y0;\nfp[a + 1] = x1 & y1;",
    "v128_or": "fp[a] = x0 | y0;\nfp[a + 1] = x1 | y1;",
    "v128_xor": "fp[a] = x0 ^ y0;\nfp[a + 1] = x1 ^ y1;",
    "v128_andnot": "fp[a] = x0 & ~y0;\nfp[a + 1] = x1 & ~y1;",
    "i64x2_add": "fp[a] = x0 + y0;\nfp[a + 1] = x1 + y1;",
    "v128_any_true": "fp[a] = (x0 | x1) != 0u;",
    "i8x16_bitmask": "fp[a] = bits8(x0) | bits8(x1) << 8;",
    "i8x16_splat": "fp[a] = fp[a + 1] = (x0 & 255u) * 0x0101010101010101ULL;",
    "i32x4_splat": "fp[a] = fp[a + 1] = (x0 & 0xffffffffu) * 0x0000000100000001ULL;",
    "i64x2_splat": "fp[a] = fp[a + 1] = x0;",
    "i32x4_extract_lane": "fp[a] = (uint32_t)((c >> 1 == 0u ? x0 : x1) >> ((c & 1u) * 32u));",
    "i32x4_replace_lane": "uint64_t s = (more & 1u) * 32u;\nuint64_t keep = ~(0xffffffffULL << s), v = (y0 & 0xffffffffu) << s;\nif (more >> 1 == 0u) x0 = (x0 & keep) | v; else x1 = (x1 & keep) | v;\nfp[a] = x0;\nfp[a + 1] = x1;",
    "i64x2_replace_lane": "if (more == 0u) x0 = y0; else x1 = y0;\nfp[a] = x0;\nfp[a + 1] = x1;",
}
# Those of 128 bits, as the compiler's own vectors: strings, JSON and UTF-8 are read 16 and 32 bytes at a time by Blood's library, and each of these used to go back to Blood.
def vec(t, e, y=True): return "%s x%s;\n__builtin_memcpy(&x, fp + b, 16);\n%s%s z = (%s)(%s);\n__builtin_memcpy(fp + a, &z, 16);" % (t, ", y" if y else "", "__builtin_memcpy(&y, fp + c, 16);\n" if y else "", t, t, e)
for w, n in ((8, 16), (16, 8), (32, 4), (64, 2)):
    shape, u, i = "i%dx%d" % (w, n), "V%du" % w, "V%di" % w
    for op_, o in FREL:
        if op_ in ("eq", "ne"): CC["%s_%s" % (shape, op_)] = vec(u, "x %s y" % o)
        else: CC["%s_%s_s" % (shape, op_)] = vec(i, "x %s y" % o); CC["%s_%s_u" % (shape, op_)] = vec(u, "x %s y" % o)
    CC[shape + "_add"] = vec(u, "x + y"); CC[shape + "_sub"] = vec(u, "x - y"); CC[shape + "_mul"] = vec(u, "x * y"); CC[shape + "_neg"] = vec(u, "0 - x", False)
    for op_, t, o in (("shl", u, "<<"), ("shr_s", i, ">>"), ("shr_u", u, ">>")): CC["%s_%s" % (shape, op_)] = vec(t, "x %s (int%d_t)(y0 & %du)" % (o, w, w - 1), False)
    for sg, t in (("s", i), ("u", u)):
        for op_ in ("min", "max"): CC["%s_%s_%s" % (shape, op_, sg)] = vec(t, "__builtin_elementwise_%s(x, y)" % op_)
        for op_ in ("add", "sub"): CC["%s_%s_sat_%s" % (shape, op_, sg)] = vec(t, "__builtin_elementwise_%s_sat(x, y)" % op_)
    CC[shape + "_all_true"] = "%s x;\n__builtin_memcpy(&x, fp + b, 16);\nx = (%s)(x == 0);\nuint64_t z[2];\n__builtin_memcpy(z, &x, 16);\nfp[a] = (z[0] | z[1]) == 0u;" % (u, u)
for op_, o in FOP: CC["f64x2_" + op_] = vec("Vf64", "x %s y" % o)
for wide, w in (("i16x8", 8), ("i32x4", 16), ("i64x2", 32)):
    for sg in "su":
        for part, at in (("low", 0), ("high", 1)):
            CC["%s_extend_%s_i%dx%d_%s" % (wide, part, w, 128 // w, sg)] = "H%d%s x;\n__builtin_memcpy(&x, fp + b + %d, 8);\nV%d%s z = __builtin_convertvector(x, V%d%s);\n__builtin_memcpy(fp + a, &z, 16);" % (w, "i" if sg == "s" else "u", at, *(w * 2, "i" if sg == "s" else "u") * 2)
CC["i8x16_swizzle"] = "uint8_t x[16], y[16], z[16];\n__builtin_memcpy(x, fp + b, 16);\n__builtin_memcpy(y, fp + c, 16);\nfor (int i = 0; i < 16; i++) z[i] = y[i] < 16u ? x[y[i]] : 0u;\n__builtin_memcpy(fp + a, z, 16);"
CC["i8x16_shuffle"] = "uint8_t x[32], y[16], z[16];\n__builtin_memcpy(x, fp + b, 16);\n__builtin_memcpy(x + 16, fp + c, 16);\n__builtin_memcpy(y, ip + 1, 16);\nfor (int i = 0; i < 16; i++) z[i] = x[y[i] & 31u];\n__builtin_memcpy(fp + a, z, 16);"
CC["v128_bitselect"] = "uint64_t m0 = fp[more & 65535u], m1 = fp[(more & 65535u) + 1];\nfp[a] = (x0 & m0) | (y0 & ~m0);\nfp[a + 1] = (x1 & m1) | (y1 & ~m1);"
for n, k, mask in [("i8x16_extract_lane_u", 3, 255), ("i16x8_extract_lane_u", 2, 65535)]: CC[n] = "fp[a] = (c >> %d == 0u ? x0 : x1) >> ((c & %du) * %du) & %du;" % (k, (1 << k) - 1, 64 >> k, mask)
CC["i64x2_extract_lane"] = "fp[a] = c == 0u ? x0 : x1;"
CC["i16x8_splat"] = "fp[a] = fp[a + 1] = (x0 & 65535u) * 0x0001000100010001ULL;"
for n, size, e in [("load8_splat", 1, "v * 0x0101010101010101ULL"), ("load16_splat", 2, "v * 0x0001000100010001ULL"), ("load32_splat", 4, "v * 0x0000000100000001ULL"), ("load64_splat", 8, "v"), ("load32_zero", 4, None), ("load64_zero", 8, None)]:
    CC["v128_" + n] = "uint64_t e = (uint64_t)(uint32_t)x0 + c, v = 0;\nif (__builtin_expect(e + %du > memlen, 0)) TRAP(exit_oob);\n__builtin_memcpy(&v, mem + e, %d);\nfp[a] = %s;\nfp[a + 1] = %s;" % (size, size, e or "v", e or "0")
CC = {n: b for n, b in CC.items() if n in cold}
# One instruction on arm64; elsewhere it may be a call into the library for mathematics, which is not linked.
CC_ARM = {"f64_" + n: "fp[a] = f64_bits(__builtin_%s(f64_of(x0)));" % n for n in ("ceil", "floor", "trunc", "sqrt")}
CC_ARM.update({"f32_" + n: "fp[a] = f32_bits(__builtin_%sf(f32_of(x0)));" % n for n in ("ceil", "floor", "trunc", "sqrt")})
assert all(n in cold for n in [*CC, *CC_ARM])

def cold_c(n, body):
    return "DEF_OP(c_%s) {\n    UNUSED_ARGS;\n    COLD_ARGS;\n%s\n}" % (n, ind(body + "\nNEXT(%d);" % LEN[n], 1))

nf = min(len(forms), int(os.environ.get("FORMS", "40")))
for f in forms[:nf]:
    n = "f_" + "__".join(f); hot.append(n)
    b_body, ln = fused(f, B, XB)
    c_body, _ = fused(f, BC, XC)
    B[n] = b_body; BC[n] = c_body; LEN[n] = ln
assert len(hot) <= 254, len(hot)

num = {n: i for i, n in enumerate(hot)}; num.update({n: (255 if i < 256 else 254) | (i & 255) << 8 for i, n in enumerate(cold)})

def ind(s, d):
    o = []
    for l in s.split("\n"):
        l = l.strip(); k = d - (1 if l.startswith("}") else 0); o.append("    " * k + l); d = k + (1 if l.endswith("{") else 0)
    return "\n".join(o)

def arm_blood(n):
    b = B[n] if n.startswith("f_") else B[n](XB("w", 0))
    end = b.rstrip().rstrip("}").rstrip()
    ends = end.endswith("continue") and not re.search(r"if [^\n]*\{\n[^{}]*(\{[^{}]*\}\n)?continue\n\}(\n\})?$", b)
    if LEN[n] > 1 and not ends: b += "\npc += %d" % (LEN[n] - 1)
    return "%s => {\n%s\n}" % (n.upper(), b)

def c_terminates(b):
    end = b.rstrip()
    while end.endswith("}"):
        # Check if the closing brace belongs to an `if (...) { ... }` vs a plain fused block `{ ... }`
        # Strip trailing plain block braces only when the last statement inside is unconditional GOTO/TRAP/YIELD
        inner = end[:-1].rstrip()
        if re.search(r"if \([^{]*\{[^{}]*\}$", end):
            return False
        end = inner
    return end.endswith(");") and any(t in end.splitlines()[-1] for t in ("GOTO(", "TRAP(", "YIELD("))

def handler_c(n):
    b = BC[n] if n.startswith("f_") else BC[n](XC("W", 0))
    if not c_terminates(b):
        b += "\nNEXT(%d);" % LEN[n]
    return "DEF_OP(%s) {\n    UNUSED_ARGS;\n%s\n}" % (n, ind(b, 1))

# --- Write ops.blood ---
o = ["namespace guest_vm", "", "// Written by gen/guest_vm/gen.py: the numbers of the instructions and the tables of the fusing pass.", ""]
o += ["pub const %s: u64 = %d" % (n.upper(), num[n]) for n in hot + cold]
o += ["", "/// Words of an instruction: arms of the loop, then those behind the escape.", "pub const HOT_WORDS: [u8; 256] = [%s]" % ", ".join(str(LEN[hot[i]]) if i < len(hot) else "1" for i in range(256)), "pub const COLD_WORDS: [u8; %d] = [%s]" % (len(cold), ", ".join(str(LEN[n]) for n in cold))]
srcf = lambda p, k: {"a": 16, "b": 32, "c": 48}[k]
o += ["", "/// First form that begins with an instruction, plus one.", "pub const FORM_HEAD: [u8; 256] = [%s]" % ", ".join(str(next((j + 1 for j, f in enumerate(forms[:nf]) if num[f[0]] == i), 0)) for i in range(256))]
heads = sorted(set(num[f[0]] for f in forms[:nf]))
head_row = {op_id: idx + 1 for idx, op_id in enumerate(heads)}
o += ["pub const FORM_ROW: [u8; 256] = [%s]" % ", ".join(str(head_row.get(i, 0)) for i in range(256))]
pair_tbl = [0] * (len(heads) * 256)
for j, f in enumerate(forms[:nf]):
    r = head_row[num[f[0]]] - 1
    c = num[f[1]]
    if pair_tbl[r * 256 + c] == 0: pair_tbl[r * 256 + c] = j + 1
o += ["pub const PAIR_FORM: [u8; %d] = [%s]" % (len(pair_tbl), ", ".join(map(str, pair_tbl)))]
rows = []
for j, f in enumerate(forms[:nf]):
    nx = next((k + 1 for k in range(j + 1, nf) if forms[k][0] == f[0] and forms[k][1] == f[1]), 0); t = T.get(" ".join(f))
    rows.append((num["f_" + "__".join(f)], num[f[1]], num[f[2]] if len(f) > 2 else 255, nx, t[0] if t else 9, srcf(None, t[1]) if t else 0))
o += ["", "/// packed u64: op0|op1<<8|op2<<16|next<<24|t_at<<32|t_shift<<40", "pub const FORMS: [u64; %d] = [%s]" % (len(rows), ", ".join(str(r[0] | r[1]<<8 | r[2]<<16 | r[3]<<24 | r[4]<<32 | r[5]<<40) for r in rows)), ""]
# Code that was kept (kept.blood) is only good for the translator and the instructions it was made with. These files say what both are.
HERE = os.path.dirname(os.path.abspath(__file__)); VM = HERE + "/../../guest/vm/"
made = hashlib.sha256(b"\0".join(open(p, "rb").read() for p in [HERE + "/gen.py", HERE + "/forms.txt", HERE + "/heap.c", HERE + "/json.c", VM + "translate.blood", VM + "module.blood", VM + "kept.blood"]))
o += ["", "/// Which translator and which instructions: a sum of the files that say so.", "priv const MADE_BY: u64 = 0x%s" % made.hexdigest()[:16]]
open(os.path.join(OUT, "ops.blood"), "w").write("\n".join(o))

# --- Write run.blood ---
L = ["namespace guest_vm", "", "// Written by gen/guest_vm/gen.py: the portable Blood loop.", "", "@overflow(wrap)", "@inline(never)", "pub fn run(start: u64, mut stack: Vec<u64>, mut memory: Vec<u8>, mut tr: Translator, m: Module, mut global: u64, first: u64, mut fuel: u64) -> Stop {",
 "    let pc = start", "    let base = first", "    let limit = stack.len() - WINDOW", "    let r: [u64] = stack.slice_mut(base, base + WINDOW)", "    let mem: [u8] = memory.slice_mut(0, memory.len())", "    let code: [u64] = tr.code.view_of()", "    let ent: [u32] = tr.entry.view_of()",
 "    while pc < code.len() {", "        let w = code[pc]", "        pc += 1", "        match (w & 255).to_u8() {"]
L += [ind(arm_blood(n).replace(n.upper() + " =>", "%d =>" % num[n], 1), 3) + " // " + n for n in hot]
L += [ind("254 | 255 => {\nlet k = cold(w, code, pc, mut stack, base, mut memory)\nif k == 255 { return stop_trapped() }\nif k == 254 { return stop_oob() }\nif k == 253 {\ntr.asked = w >> 32\ntr.asked_base = base\nreturn stop_asks()\n}\nmem = memory.slice_mut(0, memory.len())\nr = stack.slice_mut(base, base + WINDOW)\npc += k.to_u64()\n}", 3), *(["            " + " | ".join(str(i) for i in range(len(hot), 254)) + " => return stop_bad_code()"] if len(hot) < 254 else []), "        }", "    }", "    .BadCode", "}", ""]
L += ["/// Rare instructions. Returns how many more words the instruction has; 255 is a trap, 254 an address outside the memory, 253 a question to the host.", "@overflow(wrap)", "@cold", "priv fn cold(w: u64, code: [u64], pc: u64, mut stack: Vec<u64>, base: u64, mut memory: Vec<u8>) -> u8 {", "    let r: [u64] = stack.slice_mut(base, base + WINDOW)", "    let mem: [u8] = memory.slice_mut(0, memory.len())", "    let a = w >> 16 & 65535", "    let b = w >> 32 & 65535", "    let c = w >> 48", "    if pc >= code.len() { return 255 }", "    let x0 = r[b]", "    let x1 = r[b + 1]", "    let y0 = r[c]", "    let y1 = r[c + 1]", "    let more = code[pc]", "    // 255 in the low byte: the first 256 of them, 254: the others.", "    match (w >> 8 & 255 | (~w & 1) << 8).to_u16() {"]
L += [("        %d => 253" % i if B[n] is None else ind("%d => {\n%s\n%d\n}" % (i, B[n], LEN[n] - 1), 2)) + " // " + n for i, n in enumerate(cold)]
L += ["        _ => 255", "    }", "}", ""]
for h in halves: L += ["@overflow(wrap)", "@inline(always)", h, ""]
open(os.path.join(OUT, "run.blood"), "w").write("\n".join(L))

# --- Write kernel.c ---
C_HEAD = """// Written by gen/guest_vm/gen.py: tail-call interpreter kernel (preserve_none + musttail).
// Allocates nothing; returns to Blood for lazy translation, memory.grow and cold instructions.
#include <stddef.h>
#include <stdint.h>

enum {
    STOP_DONE = 0,
    STOP_BAD_CODE = 1,
    STOP_OOB = 2,
    STOP_OVERFLOW = 3,
    STOP_INDIRECT = 4,
    STOP_UNREACHABLE = 5,
    STOP_TRAPPED = 6,
    STOP_INTERRUPTED = 7,
    STOP_ASKS = 8,
    STOP_PREPARE = 16,
    STOP_GROW = 17,
    STOP_COLD = 18,
    STOP_UNAVAILABLE = -1
};

#define GUESTVM_WINDOW 65540u

#if !defined(GUESTVM_NO_FAST) && defined(__clang__) && defined(__has_attribute)
#if __has_attribute(musttail) && __has_attribute(preserve_none) && (defined(__aarch64__) || defined(__x86_64__))
#define GUESTVM_FAST 1
#endif
#endif

#if defined(GUESTVM_FAST)

typedef struct {
    const uint64_t *code;
    const uint32_t *ent;
    uint64_t *stack;
    uint64_t *limit;
    const uint32_t *table;
    uint64_t table_len;
    const uint32_t *kind;
    uint64_t kind_len;
    uint64_t global;
    uint64_t heap;
    uint64_t drop_q;
    uint64_t out_pc;
    uint64_t out_base;
    uint64_t out_arg;
    uint64_t out_aux;
    uint64_t out_fuel;
    const uint8_t *put_ptr;
    uint64_t put_len;
    uint64_t take_import;
    uint64_t put_taken;
} GuestCtx;

#define ARGS const uint64_t *ip, uint64_t *fp, uint8_t *mem, uint64_t memlen, GuestCtx *ctx, const void *const *tb, uint64_t W, uint64_t fuel
typedef int32_t (*Handler)(ARGS) __attribute__((preserve_none));

static inline double f64_of(uint64_t u) { double d; __builtin_memcpy(&d, &u, 8); return d; }
static inline uint64_t f64_bits(double d) { uint64_t u; __builtin_memcpy(&u, &d, 8); return u; }
static inline float f32_of(uint64_t u) { uint32_t v = (uint32_t)u; float f; __builtin_memcpy(&f, &v, 4); return f; }
static inline uint64_t f32_bits(float f) { uint32_t u; __builtin_memcpy(&u, &f, 4); return u; }
static inline uint16_t ld16(const uint8_t *p) { uint16_t v; __builtin_memcpy(&v, p, 2); return v; }
static inline uint32_t ld32(const uint8_t *p) { uint32_t v; __builtin_memcpy(&v, p, 4); return v; }
static inline uint64_t ld64(const uint8_t *p) { uint64_t v; __builtin_memcpy(&v, p, 8); return v; }
static inline void st16(uint8_t *p, uint16_t v) { __builtin_memcpy(p, &v, 2); }
static inline void st32(uint8_t *p, uint32_t v) { __builtin_memcpy(p, &v, 4); }
static inline void st64(uint8_t *p, uint64_t v) { __builtin_memcpy(p, &v, 8); }

typedef uint8_t V8u __attribute__((vector_size(16)));
typedef int8_t V8i __attribute__((vector_size(16)));
typedef uint16_t V16u __attribute__((vector_size(16)));
typedef int16_t V16i __attribute__((vector_size(16)));
typedef uint32_t V32u __attribute__((vector_size(16)));
typedef int32_t V32i __attribute__((vector_size(16)));
typedef uint64_t V64u __attribute__((vector_size(16)));
typedef int64_t V64i __attribute__((vector_size(16)));
typedef double Vf64 __attribute__((vector_size(16)));
typedef uint8_t H8u __attribute__((vector_size(8)));
typedef int8_t H8i __attribute__((vector_size(8)));
typedef uint16_t H16u __attribute__((vector_size(8)));
typedef int16_t H16i __attribute__((vector_size(8)));
typedef uint32_t H32u __attribute__((vector_size(8)));
typedef int32_t H32i __attribute__((vector_size(8)));
/* As same8 and bits8 in guest.blood. */
static inline uint64_t same8(uint64_t x, uint64_t y) {
    uint64_t d = x ^ y, low = 0x7f7f7f7f7f7f7f7fULL;
    return (~(((d & low) + low) | d | low) >> 7) * 255u;
}
static inline uint64_t bits8(uint64_t x) { return ((x >> 7 & 0x0101010101010101ULL) * 0x0102040810204080ULL) >> 56; }

#define APART (~(uint64_t)0)
/* As compare in guest.blood: the difference of the first two bytes that differ, as an i32; APART if it would have read outside. */
static __attribute__((noinline)) uint64_t compare(const uint8_t *mem, uint64_t memlen, uint64_t a, uint64_t b, uint64_t n) {
    uint64_t far = a > b ? a : b, i = 0;
    for (; i + 8u <= n && far + i + 8u <= memlen; i += 8u) {
        uint64_t x = ld64(mem + a + i) ^ ld64(mem + b + i);
        if (x != 0u) {
            i += (uint64_t)__builtin_ctzll(x) >> 3;
            return (uint32_t)mem[a + i] - (uint32_t)mem[b + i];
        }
    }
    for (; i < n; i++) {
        if (far + i >= memlen) return APART;
        if (mem[a + i] != mem[b + i]) return (uint32_t)mem[a + i] - (uint32_t)mem[b + i];
    }
    return 0u;
}

@HEAP@
#define GOTO(p) do { \\
    const uint64_t *q_ = (p); \\
    uint64_t w_ = *q_; \\
    __attribute__((musttail)) return ((Handler)tb[w_ & 255u])(q_, fp, mem, memlen, ctx, tb, w_, fuel); \\
} while (0)
#define NEXT(n) GOTO(ip + (n))

#define DEF_TRAP(fn_, code_) static __attribute__((noinline, cold, preserve_none)) int32_t fn_(ARGS) { \\
    (void)mem; (void)memlen; (void)tb; (void)W; \\
    ctx->out_pc = (uint64_t)(ip - ctx->code); \\
    ctx->out_base = (uint64_t)(fp - ctx->stack); \
    ctx->out_fuel = fuel; \\
    return (code_); \\
}
DEF_TRAP(exit_done, STOP_DONE)
DEF_TRAP(exit_bad_code, STOP_BAD_CODE)
DEF_TRAP(exit_oob, STOP_OOB)
DEF_TRAP(exit_overflow, STOP_OVERFLOW)
DEF_TRAP(exit_indirect, STOP_INDIRECT)
DEF_TRAP(exit_unreachable, STOP_UNREACHABLE)
DEF_TRAP(exit_trapped, STOP_TRAPPED)
DEF_TRAP(exit_interrupted, STOP_INTERRUPTED)

#define DEF_YIELD(fn_, why_) static __attribute__((noinline, cold, preserve_none)) int32_t fn_(ARGS) { \\
    (void)ip; (void)mem; (void)memlen; (void)tb; (void)W; \\
    ctx->out_base = (uint64_t)(fp - ctx->stack); \
    ctx->out_fuel = fuel; \\
    return (why_); \\
}
DEF_YIELD(exit_prepare, STOP_PREPARE)
DEF_YIELD(exit_grow, STOP_GROW)
DEF_YIELD(exit_cold, STOP_COLD)
static __attribute__((noinline, preserve_none)) int32_t exit_asks(ARGS) {
    (void)ip; (void)mem; (void)memlen; (void)tb; (void)W;
    ctx->out_base = (uint64_t)(fp - ctx->stack);
    ctx->out_fuel = fuel;
    return STOP_ASKS;
}

#define TRAP(fn_) do { __attribute__((musttail)) return fn_(ip, fp, mem, memlen, ctx, tb, W, fuel); } while (0)
/* As spent in guest.blood: n bytes were read or written in one instruction. */
#define SPEND(n_) SPEND_TO(n_, 1u)
/* 2 are left where a call may follow at once: with 1 it would pause, do the same again and never get on. */
#define SPEND_TO(n_, least_) do { uint64_t cost_ = (uint64_t)(n_) >> 8; if (fuel > (least_)) fuel = cost_ < fuel - (least_) ? fuel - cost_ : (least_); } while (0)
/* Out of fuel: p_ is where it goes on. */
#define PAUSE(p_) do { const uint64_t *to_ = (p_); __attribute__((musttail)) return exit_interrupted(to_, fp, mem, memlen, ctx, tb, W, fuel); } while (0)
#define YIELD(fn_, pc_idx_, arg_, aux_) do { \\
    ctx->out_pc = (pc_idx_); \\
    ctx->out_arg = (arg_); \\
    ctx->out_aux = (aux_); \\
    __attribute__((musttail)) return fn_(ip, fp, mem, memlen, ctx, tb, W, fuel); \\
} while (0)

#define DEF_OP(name_) static __attribute__((preserve_none)) int32_t h_##name_(ARGS)
#define COLD_ARGS uint64_t a = (uint16_t)(W >> 16), b = (uint16_t)(W >> 32), c = W >> 48; \\
    uint64_t x0 = fp[b], x1 = fp[b + 1], y0 = fp[c], y1 = fp[c + 1]; \\
    (void)a; (void)c; (void)x0; (void)x1; (void)y0; (void)y1
#define more (ip[1])
#define UNUSED_ARGS (void)ip; (void)fp; (void)mem; (void)memlen; (void)ctx; (void)tb; (void)W; (void)fuel
"""

C_TAIL = """
DEF_OP(bad_code) { UNUSED_ARGS; TRAP(exit_bad_code); }
DEF_OP(back) { UNUSED_ARGS; YIELD(exit_cold, (uint64_t)(ip + 1 - ctx->code), W, 0u); }
DEF_OP(ask) {
    UNUSED_ARGS;
    uint64_t f = W >> 32;
    if (__builtin_expect(f == ctx->take_import, 1)) {
        uint64_t at = fp[0] & 0xffffffffu;
        uint64_t n = fp[1] & 0xffffffffu;
        if (__builtin_expect(n == ctx->put_len && n <= memlen && at <= memlen - n, 1)) {
            if (n > 0u) __builtin_memcpy(mem + at, ctx->put_ptr, (size_t)n);
            ctx->take_import = UINT64_MAX;
            ctx->put_len = 0u;
            ctx->put_taken = 1u;
            uint64_t ret_pc = fp[2];
            uint64_t ret_base = fp[3];
            ip = ctx->code + ret_pc;
            fp = ctx->stack + ret_base;
            W = *ip;
            __attribute__((musttail)) return ((Handler)tb[W & 255u])(ip, fp, mem, memlen, ctx, tb, W, fuel);
        }
    }
    YIELD(exit_asks, 0u, f, 0u);
}
DEF_OP(cold) { UNUSED_ARGS; __attribute__((musttail)) return ((Handler)tb[256u + (W >> 8 & 255u)])(ip, fp, mem, memlen, ctx, tb, W, fuel); }
DEF_OP(cold2) { UNUSED_ARGS; __attribute__((musttail)) return ((Handler)tb[512u + (W >> 8 & 255u)])(ip, fp, mem, memlen, ctx, tb, W, fuel); }

/* By the low byte of a word; behind these, by the next byte, those with 255 and then those with 254 in the low one. */
static const void *const HANDLERS[768] = {
%s
};

int32_t guest_vm_available(void) { return 1; }

int32_t guest_vm_run(
    const uint64_t *code, size_t code_len,
    const uint32_t *ent, size_t ent_len,
    uint64_t *stack, size_t stack_len,
    uint8_t *mem, size_t mem_len,
    const uint32_t *table, size_t table_len,
    const uint32_t *kind, size_t kind_len,
    const uint8_t *put, size_t put_len,
    uint64_t *state, size_t state_len
) {
    (void)ent_len;
    if (state_len < 8u || code_len == 0u || stack_len < GUESTVM_WINDOW || kind_len > ent_len) return STOP_BAD_CODE;
    uint64_t pc = state[0];
    uint64_t base = state[1];
    if (pc >= code_len || base > stack_len - GUESTVM_WINDOW) return STOP_BAD_CODE;
    GuestCtx ctx;
    ctx.code = code;
    ctx.ent = ent;
    ctx.stack = stack;
    ctx.limit = stack + (stack_len - GUESTVM_WINDOW);
    ctx.table = table;
    ctx.table_len = (uint64_t)table_len;
    ctx.kind = kind;
    ctx.kind_len = (uint64_t)kind_len;
    ctx.global = state[2];
    ctx.heap = state[5] & 0xffffffffULL;
    ctx.drop_q = state[5] >> 32;
    ctx.out_pc = pc;
    ctx.out_base = base;
    ctx.out_arg = 0u;
    ctx.out_aux = 0u;
    ctx.put_ptr = put;
    ctx.put_len = (uint64_t)put_len;
    ctx.take_import = state[7];
    ctx.put_taken = 0u;
    const uint64_t *ip = code + pc;
    uint64_t *fp = stack + base;
    uint64_t w = *ip;
    int32_t rc = ((Handler)HANDLERS[w & 255u])(ip, fp, mem, (uint64_t)mem_len, &ctx, HANDLERS, w, state[6]);
    state[0] = ctx.out_pc;
    state[1] = ctx.out_base;
    state[2] = ctx.global;
    state[3] = ctx.out_arg;
    state[4] = ctx.out_aux;
    state[6] = ctx.out_fuel;
    state[7] = ctx.put_taken;
    return rc;
}

#else

int32_t guest_vm_available(void) { return 0; }

int32_t guest_vm_run(
    const uint64_t *code, size_t code_len,
    const uint32_t *ent, size_t ent_len,
    uint64_t *stack, size_t stack_len,
    uint8_t *mem, size_t mem_len,
    const uint32_t *table, size_t table_len,
    const uint32_t *kind, size_t kind_len,
    const uint8_t *put, size_t put_len,
    uint64_t *state, size_t state_len
) {
    (void)code; (void)code_len; (void)ent; (void)ent_len;
    (void)stack; (void)stack_len; (void)mem; (void)mem_len;
    (void)table; (void)table_len; (void)kind; (void)kind_len;
    (void)put; (void)put_len;
    (void)state; (void)state_len;
    return STOP_UNAVAILABLE;
}

#endif
"""

c_handlers = [handler_c(n) for n in hot]
tbl_entries = []
for i in range(256):
    if i < len(hot): nm = "h_" + hot[i]
    elif i == 255: nm = "h_cold"
    elif i == 254: nm = "h_cold2"
    else: nm = "h_bad_code"
    tbl_entries.append("    (const void *)%s," % nm)
for i in range(512):
    n = cold[i] if i < len(cold) else ""
    tbl_entries.append("    (const void *)%s," % ("h_ask" if n == "ask" else "h_c_" + n if n in CC else "ON_ARM(h_c_%s)" % n if n in CC_ARM else "h_back"))
c_handlers += [cold_c(n, CC[n]) for n in cold if n in CC]
c_handlers += ["#if defined(__aarch64__)", *[cold_c(n, CC_ARM[n]) for n in cold if n in CC_ARM], "#define ON_ARM(h) h", "#else", "#define ON_ARM(h) h_back", "#endif"]
with open(os.path.join(H, "heap.c")) as f:
    C_HEAD = C_HEAD.replace("@HEAP@\n", f.read() + open(os.path.join(H, "json.c")).read() + "\n")
c_src = C_HEAD + "\n" + "\n".join(c_handlers) + "\n" + (C_TAIL % "\n".join(tbl_entries))
open(os.path.join(OUT, "kernel.c"), "w").write(c_src)

print(len(hot), "arms,", len(cold), "cold,", len(rows), "forms (Blood + C)")