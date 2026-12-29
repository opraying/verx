#!/usr/bin/env python3
"""Refresh the class list of spec_quartzcore.json from mbt-objc2's generated file.

Superclasses need Foundation in the derivation (NSObject is not declared in
the QuartzCore file), so both files are read and only QuartzCore's own
classes are kept. Every other spec key is handwritten and preserved.

Usage: build_spec_quartzcore.py FOUNDATION.mbt QUARTZCORE.mbt SPEC.json
"""
import json
import re
import sys

from build_spec_all import build_spec

# iOS/tvOS only: the class does not exist on macOS.
EXCLUDE = {"CAEAGLLayer"}


def main():
    foundation, own, spec_path = sys.argv[1:]
    classes, supers = build_spec([foundation, own])
    declared = set(re.findall(r"pub(?:\(all\))? struct (\w+)\(Object\)", open(own).read())) - EXCLUDE
    spec = json.load(open(spec_path))
    spec["classes"] = [c for c in classes if c in declared]
    spec["superclasses"] = {c: supers[c] for c in spec["classes"]}
    with open(spec_path, "w") as f:
        f.write(json.dumps(spec, indent=2) + "\n")
    print(f"classes={len(spec['classes'])}")


if __name__ == "__main__":
    main()
