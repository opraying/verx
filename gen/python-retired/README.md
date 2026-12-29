# The first Apple generator, retired

Do not run it. It wrote bindings by reading the finished MoonBit code of `mbt-objc2`; by default it writes a
`gen.blood` and a `package.blood` into `blood-ws/bindings/apple/foundation`, over what is there now.

`gen/apple/objc2` and `gen/apple/bindgen` took its place: they read the SDK headers. Nothing uses these files
any more. They are kept to look things up, since the first designs refer to them (`docs/PHASE2_DESIGN.md` and `docs/lanes/`, in the git history before 2026-12-27).
