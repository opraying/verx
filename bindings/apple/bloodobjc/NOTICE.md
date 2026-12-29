# Fork notice

This package is a fork of the `objc` package from
[Blood](https://github.com/anomalyco/blood) (`pkg/objc`), copyright the Blood
contributors, distributed under the MIT License (see `LICENSE` in this directory).

Fork changes (blood-objc workspace, 2026-12-23):

- Renamed package `objc` → `bloodobjc`. The **namespace intentionally stays
  `objc`**: the Blood compiler keys its ObjC block/handle recognition on that
  namespace (verified empirically 2026-12-23: renaming the namespace to
  `bloodobjc` makes `@objc_block` maker lowering refuse with
  `[lower] unsupported effects`). Package ownership is ours; the namespace
  label is a compiler contract, like `std`.
- `retained.blood`: added `Id.upcast_to`, `Retained.upcast_to`, and
  `with_upcast` (marked "Fork addition" in source). Upstream only exposes the
  scoped `Id<AnyObj>` borrow (`with_any`); generated subclass bindings need
  real superclass views.
- Added `object.blood` and `constant.m`: `Ref`, `Owned`, `CocoaError` and exported
  constants, for the bindings `gen/apple/bindgen` writes.
- Added `subclass.blood` and `subclass.m`: classes made at run time whose methods are Blood closures.
- Dropped upstream `*_tests.blood` files (integration coverage lives in
  `bindings/apple/foundation/live_tests.blood`).
- Replaced upstream `package.blood` batches with this workspace's manifest.

Everything else is verbatim upstream code, including the sealed-handle design.
The compiler-provided parts (`@objc`/`@objc_block` lowering, `blood_objc_try`
runtime symbols, `std.ffi` types) remain Blood compiler/std contracts and are
not part of this fork.
