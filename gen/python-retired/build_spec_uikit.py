#!/usr/bin/env python3
"""Lane variant of build_spec_all.py for UIKit (round7-uikit scratch only).

Why a variant instead of reusing build_spec_all.py as-is:
  build_spec_all.build_spec(paths) derives superclasses over the UNION of
  the given generated files. For UIKit that union MUST include Foundation
  (and, for the 62 shared TextKit/collection-layout structs, AppKit):
  in the UIKit file alone every `as_nsobject` target is spelled lowercase
  (`nsobject`) and NSObject is not a struct in that file, so the ancestor
  resolution in build_spec_all never reaches the literal "NSObject" and
  ALL 753 classes collapse to superclass NSObject (verified in lane).

This variant therefore:
  1. runs build_spec derivation over the combined inputs (F+A+UI),
  2. restricts `classes` to the structs declared in the --own-file
     (UIKit) generated file,
  3. restrict `superclasses` to those classes (values may still name
     cross-framework ancestors, e.g. NSObject / NSMutableAttributedString
     — exactly the appkit precedent),
  4. emits a fresh spec_uikit.json in the spec_appkit.json schema.

Usage:
  build_spec_uikit.py --mbt-generated F.mbt,A.mbt,UI.mbt \
      --own-file UI.mbt --spec-out gen/apple/python/spec_uikit.json
"""
import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_spec_all import build_spec  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mbt-generated", required=True,
                    help="comma-separated generated .mbt files (derivation universe)")
    ap.add_argument("--own-file", required=True,
                    help="generated .mbt whose (Object) structs own this spec")
    ap.add_argument("--spec-out", required=True)
    args = ap.parse_args()

    paths = [p.strip() for p in args.mbt_generated.split(",") if p.strip()]
    all_classes, all_supers = build_spec(paths)

    own_src = open(args.own_file).read()
    own = []
    seen = set()
    for name in re.findall(r"pub(?:\(all\))? struct (\w+)\(Object\)", own_src):
        if name not in seen:
            seen.add(name)
            own.append(name)
    # Keep build_spec_all's ordering (longest-name-first) restricted to own.
    classes = [c for c in all_classes if c in seen]
    supers = {c: all_supers[c] for c in classes if c in all_supers}

    universe = set(all_classes)
    unresolved = sorted({s for s in supers.values()
                         if s not in universe and s != "NSObject"})
    outside_own = sorted({s for s in supers.values() if s not in seen})

    spec = {
        "comment": (
            "Round7-uikit lane spec (NOT main-tree): classes are the "
            "(Object) structs of mbt-objc2 generated/UIKit/ui-kit.generated.mbt; "
            "superclasses derived over Foundation+AppKit+UIKit union by "
            "build_spec_all logic (UIKit-only derivation collapses to NSObject "
            "because as_nsobject is lowercase and NSObject is absent). "
            "62 structs are also declared in the AppKit generated file "
            "(shared TextKit/collection-layout); see lane FINDINGS.md."
        ),
        "package": {
            "name": "uikit",
            "entry": "uikit.main",
            "deps": ["bloodobjc", "foundation", "appkit"],
            "frameworks": ["UIKit", "Foundation"],
            "bridge_out": True,
        },
        "classes": classes,
        "superclasses": supers,
        "return_overrides": {},
        "param_overrides": {},
    }
    with open(args.spec_out, "w") as f:
        f.write(json.dumps(spec, indent=2) + "\n")

    from collections import Counter
    cnt = Counter(supers.values())
    print(f"own_classes={len(classes)} superclasses={len(supers)} "
          f"distinct_supers={len(cnt)} spec={args.spec_out}")
    print(f"supers_outside_own={outside_own}")
    print(f"unresolved_supers={unresolved}")
    print(f"direct_NSObject={cnt.get('NSObject', 0)}")


if __name__ == "__main__":
    main()
