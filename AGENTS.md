# verx workspace rules

Apps in Blood for every system: the UI, the bindings, the interpreter for guests and the tools. It stands alone: nothing here reads from another
repository. The MoonBit versions (`mbt-*`) are given up; do not port from them or change them.

## Layout invariants

- `gen/<platform>/` — generator source: for Apple, `gen/apple/objc2` reads the SDK headers and
  `gen/apple/bindgen` writes the packages. Generated are `bindings/apple/*/sdk/`,
  `package.blood` (but for `bloodobjc`) and `skipped.tsv`: never hand-edit, change the generator.
- `verx`, the tool that makes, runs and packs apps, is a repository of its own, `verx-toolchain`, usually beside this one. It has copies of `core/updates`, `core/crossing`,
  `guest/release` and `gen/android/hostgen`: change them here, then `scripts/shared.py take` there. Scripts here use the installed one or what `VERX` names, `scripts/verx.sh`.
  What it has to know of the framework stands in `framework.json` and `guest/vm/natives.tsv`; `scripts/places.py check` holds the first to what is here.
- `gen/emit` — what the generators of all systems share: names, the layout of a page, the folder and manifest of a package.
  All of them are one workspace, `gen/workspace.blood`.
- `gen/apple/frameworks.tsv` — the frameworks there are bindings for, each after those it uses, and
  the systems that have it.
- `gen/guest_vm/gen.py` writes `run.blood`, `kernel.c` and `ops.blood` of `guest/vm`, the interpreter for apps compiled to Wasm (an experiment):
  `scripts/guest.py gen`, `check`; `docs/GUEST_INTERPRETER.md`. `scripts/pack.py` makes an app with its guests; `scripts/pack.py test` after a change to it.
- `gen/web` writes `hosts/web/ui/src/wire.gen.ts`, the types and operations of guests in TypeScript: never by hand, `gen/web/generate.sh`. The rest of `hosts/web/ui` is by hand.
  `scripts/web.py check` after a change to it or to what crosses to a guest, `scripts/web.py test` in a browser.
- An app that names a folder in `app.resources` of its `verx.jsonc` has a `package.blood` and an `assets.blood` there that verx writes: never by hand, change the pictures and run `verx build`.
- The other files in `bindings/apple/*/` are handwritten: helpers and tests. Their selectors,
  extern services and `.m` files are taken into `package.blood` by the generator.
- For Linux, `gen/linux/bindgen` reads GObject introspection files and writes `sdk/`, `package.blood` and
  `skipped.tsv` of `bindings/linux/*`; `gen/linux/libraries.txt` lists the libraries. These packages
  are not in `workspace.blood`: `scripts/linux.py` runs them on Linux, in a workspace of their own.
  Who adds a library to `libs` of a package in `bindings/linux` or `hosts/linux` adds it to the table in `verx_toolchain/stubs.blood` of verx-toolchain too: without it
  the app links on Linux with GTK alone, and not from a Mac, from Windows or for another processor. `docs/LINUX_API.md`, "Running it".
- For Windows, `gen/windows/bindgen` reads Microsoft's metadata and writes the same three of `bindings/windows/*`;
  `gen/windows/packages.tsv` lists the packages of Win32 and COM, `gen/windows/winrt.tsv` those of the Windows Runtime and WinUI.
  `answered.txt` there names more interfaces that programs may implement, `optional.txt` what may be missing. They are not in `workspace.blood`: `scripts/windows.py`
  checks them in a workspace of their own, and runs them on the machine that `WINDOWS_SSH` names. Never write its address
  into a file. `libraries.tsv` and `wrong.txt` beside it are written by that script too.
- For Android, `gen/android/bindgen` reads `android.jar` and the sources of the SDK and writes `sdk/`, `stubs/`, `package.blood` and
  `skipped.tsv` of `bindings/android/android`; `gen/android/classes.txt` lists the classes. `bindings/android/jni` below it is by hand.
  `gen/android/hostgen` makes an app's Java classes of the stubs when it is packed. Not in `workspace.blood` either: `scripts/android.py check` and `test`.
- What the bindings look like, and why: `docs/APPLE_API.md`, `docs/LINUX_API.md`, `docs/WINDOWS_API.md`, `docs/ANDROID_API.md`.
- A package that needs the bindings of one system to compile is in the folder of that system: `hosts/apple`, `hosts/linux`…; all
  others are outside `hosts`. Of an app it is `cmd/SYSTEM`. At the end of a name, `_apple` is for the Mac, iPhone and iPad, `_appkit` for the Mac alone,
  `_uikit` for iPhone and iPad.
- `apps/` are apps that somebody uses, `e2e/` what runs by itself and is right or wrong, `probes/` what is looked at or measured. How each is laid out,
  and what may need what: `apps/README.md`; `scripts/places.py check` after a new package there.
- Plans, gaps, who does what, evaluations, references, benchmarks, trials, scripts for one time and reports are not kept here but in `blood-workspace`, a folder beside this
  checkout with a README of its own, for those who work on this. Nothing here may depend on it. `docs/` is what a user or a reader of the code needs.
- `core`, `graphics`, `data`, `fx`, `fx_sys`, `caps`, `ui`, `guest`, `server`, `hosts`, `apps` — hand-written packages in layers; who owns which, and what may depend
  on what, is in `docs/LAYERS.md`, and `scripts/places.py check` refuses what goes against it. Nothing outside `hosts` leads to a system, not even for
  its tests: a system comes in as a layer of a service, and the package of the service has one that stands for it. A folder does not repeat
  the one above it: `guest/vm` has the package `guest_vm`. `bindings/<platform>/` holds the bindings only.
- `blood-src/` — shallow clone of `anomalyco/blood`, input only (gitignored).
- The standard library is the one of the toolchain. Leave no copy of it in `std/` at the root: Blood then finds neither.
- `bindings/apple/bloodobjc/` — our tracked fork of upstream `pkg/objc` (MIT, see its
  NOTICE.md). Its **namespace stays `objc`** on purpose: the compiler keys ObjcBlock
  recognition on that namespace (renaming breaks `@objc_block` lowering). Package name
  is `bloodobjc`; generated code references `objc.*` types/services as upstream did.

## What not to write

- **An interface that Blood has.** Before a new package, look in `blood-src/std` and `blood-src/pkg`. What has a
  directory there (`http`, …) gets a driver for each system from us, a layer of *its* service, and no second interface beside it.
- **Glue in Objective-C, C, Java for what a binding can do.** Use the packages in `bindings/`. If something is missing there, extend the
  generator; `hosts/apple/http` is a delegate, a condition and a session in plain Blood.

## Which Blood, and what it keeps on disk

- The version is the `toolchain` of `workspace.blood` and `gen/workspace.blood`. `blood` changes over to it by itself; if a
  machine does not have it, `blood toolchain install VERSION`. Do not change the default of the machine, nor call a toolchain by its path.
- What is built lies in `~/.cache/blood/v1/ws`, one store for each checkout, and no longer in the checkout. It does not shrink by
  itself, and stays when the checkout is deleted. `scripts/stores.py` lists the stores:
  - a new worktree: `scripts/stores.py seed DIR` from one that has built, and the first check takes seconds instead of minutes;
  - when a piece of work is done: `scripts/stores.py drop` in its worktree, *before* `git worktree remove`;
  - `scripts/stores.py clean` for those whose checkout is gone.
- Never share one store between checkouts with `BLOOD_DB`: Blood tests the sources of the other one, and says that all is well.
- Check with `blood check` alone, never with the name of a package: with a name Blood reads the whole workspace, 13 seconds of processor or more, and keeps nothing of it, so
  each run costs that again. Alone it costs the same once, and then 0.3 seconds until the next new function, constant or file.
  Only when a `package.blood` was just changed is the whole one dear (400 seconds of processor): then the package first, and all of it before the merge. `docs/blood_issues/033-named-check-keeps-nothing.md`.
- What leads to no binding (`core`, most of `ui`, `guest`, `ui_gallery`: `scripts/near.py --list`) is checked and tested faster in a workspace without them: `scripts/near.py check`,
  `scripts/near.py test ui/engine/taffy -k grid`. After a changed function 7 seconds of processor and 2 GB instead of 13 to 31 and 4; the first time 300. The whole `blood check` is still needed before a merge.
  Keep it so: such a package takes no dependency, not even for its tests, that leads to `bindings/`. A new test belongs to the lowest layer that owns the behaviour, with one more that shows it in the whole.
- `cannot read safe package tree`: run `blood pkg fetch`. A conflict in `package.lock`: take the one of `main`, then `blood pkg update`.
- What a test writes goes to `tmp` (`std.os.temp_dir("tmp", …)`), which is there in every checkout and ignored by git.
- What else changed with a version, limits of the language and what costs time: `docs/BLOOD_DEFECTS.md`. Read its newest
  section before writing Blood, and add what you find. How to move to the next version is there too.
- What the compiler itself gets wrong, and how we get around it: `docs/blood_issues/`, a page and an example for each.
  `scripts/blood_issues.py` runs the examples and says which are mended; run it at every new version. Nothing of it is reported upstream.

## Temporary files

Use `.scratch/` inside this workspace (gitignored) for one-off experiments.
Do not write to `/tmp` or `$HOME` except what Blood itself keeps there (`~/.blood`, `~/.cache/blood`, `~/.cache/blood-pkgs`).

## Where things run

The Mac does what needs macOS or Xcode. Linux, Windows, the Android emulator and the simulators of Apple's other systems run on
the machine that `WINDOWS_SSH` names, to which `scripts/there.py` sends a checkout; the folders there are as here. Who does what,
and where: `../blood-workspace/docs/OWNERSHIP.md`, "在哪台机器上跑".

## Verification

```sh
./scripts/verify.sh        # read the headers, write the bindings, blood check and test
./scripts/verify.sh fast   # the same without the headers, the iPhone simulator and the leaks; both check Android too, if its NDK is here
./scripts/apple.py -h      # apps, XCFrameworks and live tests for iOS, tvOS, watchOS and visionOS
gen/linux/generate.sh fast && scripts/linux.py verify   # the same for Linux: from a Mac behind scripts/there.py linux
gen/android/generate.sh && scripts/android.py check      # the same for Android; scripts/android.py test on a device
scripts/linux.py --on debian-12 verify                   # and what is built is run on an older system
gen/windows/generate.sh && scripts/windows.py verify     # Windows; `check` instead of `verify` without such a machine
```

A test or a build takes 3 to 20 GB, and there are 32. Put `scripts/turn.py` before every `blood test`, `blood build`, `blood check` of
everything and every script above: it starts them when there is memory for them, among all checkouts. Checking one package
(`blood check ui/kit`) goes without. An app holds no turn while it is open: `scripts/turn.py verx pack -f app -t TARGET`, then `verx run --no-build -t TARGET` without it.
While you write, only check your package. When a thing is done, run the tests that concern it (`-k WORD`): a third of the time and memory.
Write the tests that would catch a real mistake, not one for each function. All tests run once, before `main` moves.
After a package was added or its `deps` changed, everything is checked anew, about a minute: check your own packages until you land.

On a branch run `blood check` only (`scripts/near.py check` for what leads to no binding). Tests and builds run for all in a
round on `main`, by the session that merges: say what has to run when you hand over, see `../blood-workspace/docs/OWNERSHIP.md`, "提交".
The gate of a round is `blood check` + `blood test` (test alone skips unreached code such as `main`, caught by check).

## Generator rules

- Selectors and C symbols must come from the IR, the `.gir` or the metadata verbatim — never reconstructed from snake_case names.
- Every `@objc`/`@objc_class` name emitted must also appear in the generated
  `ffi.symbols` allowlist in `package.blood` (generator maintains both together).
- Type-mapping decisions go in the generator (`model.blood`) with a comment why.
