# Apple binding generator

Reads the macOS, iOS, tvOS, visionOS and watchOS SDK headers through libclang.
`gen/apple/generate.sh` runs it for every framework and hands its `ir.tsv` to
`gen/apple/bindgen`, which writes the packages in `bindings/apple`.

```sh
gen/apple/objc2/emit.sh QuartzCore .scratch/out    # ir.tsv, and Blood code that is not used
```

Needs Xcode and `moon`: this is still the MoonBit program from `mbt-objc2`. The plan is
to rewrite it in Blood; `clang_ir.c`, the libclang front end, can stay as it is.

## Where it came from

Copied on 2026-12-23 from `mbt-objc2` `955f9c1` (Apache-2.0, see `LICENSE`). That repository
is frozen and only a reference: changes are made here, and nothing here reads from it.
The `translation-config.toml` files, one per framework, originate in the Rust `objc2` project.

| Path | What |
|---|---|
| `Objc2Tools/` | The generator. `emit_blood.mbt` writes Blood, `TRANSLATOR.md` explains the rules |
| `Objc2Encode/` | Parser for Objective-C type encodings |
| `<Framework>/translation-config.toml` | Skips, renames and nullability for 198 frameworks |
| `crate-deps.tsv` | Which framework depends on which, taken from the `Cargo.toml` files |
| `known.tsv` | Which framework owns each class. In `mbt-objc2` this is rebuilt from the generated MoonBit |
| `scripts/min-os.env` | Oldest OS versions supported |

## What was changed

- Dependencies are read from `crate-deps.tsv`.
- With `--blood-out`, no MoonBit files, `moon.pkg` or READMEs are written.
- A `renamed` entry in a config is final. Before, a later step could shorten it again.
- Hand-written MoonBit no longer influences names. It did so for three methods, whose names
  are now set in `Foundation/translation-config.toml`.
- Seven tests are gone: they checked generated MoonBit files and the MoonBit package layout.

With these changes Foundation, AppKit, QuartzCore and UIKit come out byte for byte the same
as from `mbt-objc2`. The other frameworks were not compared.

## Tests

```sh
cd gen/apple/objc2 && . scripts/min-os.env && moon test Objc2Tools Objc2Encode --target native --release
```
