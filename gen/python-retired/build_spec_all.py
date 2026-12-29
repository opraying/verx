#!/usr/bin/env python3
"""Build full-class specs for Foundation / AppKit from mbt-objc2 generated files.

Class universe: `pub struct X(Object)` in the generated .mbt file(s).
Superclasses: derived from generated `Cls::as_<Super>` helper sets —
deepest non-protocol ancestor (protocol = no NSObject ancestor).
Manual overrides documented below. Output replaces classes/superclasses
in a spec JSON, preserving package/overrides keys.

Usage:
  build_spec_all.py --mbt-generated FILE[,FILE] --spec gen/apple/python/spec.json [--in-place]
  build_spec_all.py --mbt-generated FILE[,FILE] --spec gen/apple/python/spec_appkit.json --in-place (extra classes appended)
"""
import argparse
import json
import re

MANUAL_SUPER = {
    "NSConstantString": "NSString",
    "NSSimpleCString": "NSString",
    "NSDistantObject": "NSProxy",
    "NSProtocolChecker": "NSProxy",
}


def build_spec(paths):
    srcs = [open(p).read() for p in paths]
    src = "\n".join(srcs)
    structs = []
    seen = set()
    for name in re.findall(r"pub(?:\(all\))? struct (\w+)\(Object\)", src):
        if name not in seen:
            seen.add(name)
            structs.append(name)
    lower = {s.lower(): s for s in structs}
    anc = {}
    for cls, sup in re.findall(r"pub fn (\w+)::as_(\w+)", src):
        sname = lower.get(sup.lower(), sup)
        if sname != cls:
            anc.setdefault(cls, set()).add(sname)

    def reaches_nsobject(c, guard=frozenset()):
        if c == "NSObject":
            return True
        if c in guard:
            return False
        return any(reaches_nsobject(a, guard | {c}) for a in anc.get(c, ()))

    def depth(c, guard=frozenset()):
        if c == "NSObject" or c in guard:
            return 0
        ds = [depth(a, guard | {c}) for a in anc.get(c, ()) if reaches_nsobject(a)]
        return 1 + max(ds) if ds else 0

    superclasses = {}
    for c in structs:
        if c == "NSObject":
            continue
        if c in MANUAL_SUPER:
            superclasses[c] = MANUAL_SUPER[c]
            continue
        cands = [a for a in anc.get(c, ()) if reaches_nsobject(a)]
        if not cands:
            # protocol (no NSObject ancestor) or rootless: chain to NSObject
            superclasses[c] = "NSObject"
        else:
            superclasses[c] = max(cands, key=lambda a: depth(a))
    classes_sorted = sorted(structs, key=len, reverse=True)
    return classes_sorted, superclasses


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mbt-generated", required=True, help="comma-separated generated .mbt files")
    ap.add_argument("--spec", required=True)
    ap.add_argument("--in-place", action="store_true")
    args = ap.parse_args()
    paths = [p.strip() for p in args.mbt_generated.split(",") if p.strip()]
    classes, supers = build_spec(paths)
    spec = json.load(open(args.spec))
    spec["classes"] = classes
    spec["superclasses"] = supers
    out = json.dumps(spec, indent=2) + "\n"
    if args.in_place:
        open(args.spec, "w").write(out)
    print(f"classes={len(classes)} superclasses={len(supers)} spec={args.spec} in_place={args.in_place}")


if __name__ == "__main__":
    main()
