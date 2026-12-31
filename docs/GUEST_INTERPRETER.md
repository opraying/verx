# Our interpreter for guests (an experiment)

Apps written in Blood can be compiled to Wasm and replaced without a new version in the store. Where no code may be made at run time (iPhone, iPad), an
interpreter runs them. Decided on 2026-12-26: it is our own, in Blood, made for the Wasm that Blood writes. Nothing else in this repository depends on it yet.
The innermost loop may be a small kernel in C, written by the same generator. Not decided: whether the package that is sent holds Wasm or our own code.

| Where | What |
| --- | --- |
| `guest/vm` | the interpreter: `module` reads a file, `validate` says whether it is WebAssembly that we can run, `translate` makes our code of a function at its first call, `run` is the loop, `guest` the interface |
| `gen/guest_vm` | `gen.py`, the table of instructions, `forms.txt`, the fused ones, `heap.c`, the guest's allocator, and `json.c`, two functions that read JSON. They write `run.blood`, `kernel.c` and `ops.blood`: never edit those |
| `apps/gallery/guest_trial` | the same work for a guest everywhere, with the times it took |
| `apps/gallery/guests` | the page "Guest Runtime" of the galleries on iPhone, iPad and Mac |
| `probes/guest_bench` | the same as a program for this machine |
| `scripts/guest.py` | everything there is to do with it; `-h` lists it |
| `scripts/pack.py` | makes an app with its guests, and finds what does not fit: "To pack an app" below |
| `e2e/field/cmd/run`, `field_plain`, `field_check` | the hard cases in a terminal: with the network of Apple, with only Blood's own things (Linux, Windows), and what `pack.py` asks for both |
| `guest/check` | what `pack.py` asks an app before that |
| `guest/vm/natives.tsv` | which functions of a guest the interpreter does itself, and the prints of those that its C was written after. `verx` reads it in the workspace of the app, so what changes here needs no other `verx`; its `format` says whether a `verx` can read it. Before a print goes in: `scripts/guest.py natives`, which makes the same calls to the C and to the function of a guest and compares both memories |
| `scripts/guest_pack.py` | what is done to a guest after the compiler, for `scripts/pack.py`: names out, our section `blood.native` in. |
| `scripts/guest_reference.mjs` | the same work in Node; what it draws is what ours has to draw |

## Working on it

    scripts/guest.py guests                       # the two apps; needs Node and wasm-ld 23
    scripts/guest.py keep before                  # the program as it is now
    ...                                           # change gen/guest_vm/gen.py or guest/vm
    scripts/guest.py gen; scripts/guest.py check
    scripts/guest.py spec                         # the official tests, for whoever changed an instruction or the translator
    scripts/guest.py fuzz                         # damaged modules, after that
    scripts/guest.py bench 20 --with before       # the loop in C, that in Blood, and what was kept, in turn
    scripts/guest.py profile complex              # which instructions the time goes to
    scripts/guest.py asm load32 br_i32_eq_ri      # what LLVM made of them in the loop in Blood
    scripts/guest.py mac                          # the page on this Mac
    scripts/guest.py app --profile FILE           # and for a device; then `xcrun devicectl device install app`
    scripts/guest.py phone UDID                   # cold starts there. It counts: a Mac is noisy

A wrong result cannot be fast: the drawing operations are compared with those that Node gave for the same file when it was packed.

## Design

- Code is 64-bit words, `op:16 a:16 b:16 c:16`; a, b and c are slots of a frame. The frame of a called function begins at its arguments, so calls copy nothing.
- A function is translated in one pass when it is first called. Most of an app is never called.
- A comparison and the branch after it are one instruction. Forty pairs and triples that are executed often are fused; that happens after the first frame.
- Instructions with a number below 254 are arms of the loop. The others go to `cold`, which keeps the loop small.
- Values that a block leaves meet in the slots they would have on the stack: whoever branches there brings them. The Blood compiler makes no such blocks, and pays nothing.
- The loop is written twice from one table: `kernel.c`, with tail calls, where Clang has `musttail` and `preserve_none` (arm64 and x86-64), and `run.blood` for
  everything else. `Guest.open_with` chooses. The C allocates nothing. For translating, for more memory and for instructions it does not have it goes back to Blood, which
  calls it again.
- Functions of Blood's runtime whose meaning is fixed are run by the loop itself, without a frame: `memcmp`, `__multi3`, and in C also the allocator and two functions that read JSON. The packer finds
  them by name in a build with symbols and lists them in the section `blood.native`. They stay in the file: an engine that does not know the section runs them as they are.
- The allocator works on the guest's own list of free blocks. So the packer compares its functions, instruction by instruction, with those `heap.c` was written after. If
  the compiler gets another allocator, the packer says so and the guest's own functions run. `heap.c` only does what happens often, and leaves the rest to them too.
- `scripts/guest.py check` runs both loops side by side, then takes and gives back memory twenty thousand times, and compares every byte of the guests' memory.
- `json.c` works in the same way: `json_derive_next_field` (the next key of an object, and which field that is) and `stop_at_slow` (the end of a plain piece of a string), of Blood's
  library. The jumps of the first are a little different in each guest, so of it the packer compares what it reads, writes and calls, and that no argument is unused; the functions
  it calls are compared instruction by instruction. **It has to be written after the library of the toolchain, not after `blood-src`**, which may be newer: the first try was, read a table of
  another layout, and every text came out empty. With another toolchain: read both functions there (`git -C blood-src log -- std/json`), and only then change the prints, in `guest/vm/natives.tsv`.
  The job `Reads` of `scripts/guest.py field` reads 3000 damaged texts natively and in both loops, and compares the results and the mistakes.
- Vectors of 128 bits: the loop in C has what Blood's library uses for strings, JSON and UTF-8. An instruction that it lacks costs a way back to Blood and in again:
  look at `h_back` in `HANDLERS` when a guest is slow for no reason.
- Bounds are checked. The systems of iPhone and iPad give an app 4 GiB of addresses at once, too few for the trick with guard pages.

## Code that is kept

Translating was the largest part of the first frame. `Guest.keep` gives back the code of all functions that were
translated until then, fused, and where each begins, for a file beside that of the guest. `Guest.open_as` takes it over; what is not in it is translated at its first call as before. The code has no addresses in it, so the packer on a Mac can make it for an iPhone, and it is the same for both loops.

- Who installs a guest does what `guest_trial.kept_of` does: check the file, work in the app once, `keep`, write what it gives beside the file.
  Not into the package that is sent: compressed or not, it is more to send than the device needs for making it.
- It is only used if `MADE_BY` fits, a sum that `gen.py` makes of the translator, its instructions and `kept.blood`; so after an update of the app the guest is translated again,
  and somebody should keep it anew. A second sum finds damage. In both cases nothing is refused: it is as if nothing had been kept.
- The loops trust code. That is why it is given by itself and never comes with a guest, and its file must lie where only the app writes.

iPhone 12 Pro Max, the middle of 12 cold starts, in turn, without and with it, in milliseconds. The time to read the file is in neither:

| | first frame, SQLite app | first frame, UI app | fusing after it | file |
| --- | --- | --- | --- | --- |
| translated at the start | 12.27 | 16.62 | 2.31 and 1.61 | 7.1 and 2.3 MB |
| **kept** | **5.71** | **10.39** | 0 | 9.6 and 3.8 MB |
| kept, with less work for styles | 4.82 | 8.16 | 0 | 9.5 and 3.7 MB |

An app that has a guest behind its window calls `guest_shell.show` (2026-12-29), which does all of this and is the same on every system: the app gives it a layer for its windows and one for its work. `apps/gallery/cmd/macos_guest` is the shortest example. Within it, or by hand (2026-12-27): `guest_host.Runner.open_kept(file, guest_ui_host.kept_in(place), …)` at the start, and `guest_ui_host.Shelf`, which writes the file on a thread of its own
after 5, 50 and 500 turns if there is more by then. The kept file is taken only if the length and the sum of the guest in the app are those it names, and only if this version of the translator made it; else the guest is
checked and translated as at the first start. The thread of the windows makes a copy for that, 0.2 to 0.4 ms. iPhone 12 Pro Max, in milliseconds, opening and first turn:

| | without | with |
| --- | --- | --- |
| a page with 30 comments | 1.9 + 4.6 | **0.14 + 1.8** |
| the Reader | 7.0 + 14 to 21 | **4.5 + 12.8** |

Until 2026-12-28 the kept file had the whole guest in it once more. Now it is only the code: not read, compared and written a second time at each start, and the tables here are from before.

The turn in which the Reader gets its stories takes 12 ms either way: that is the guest's own work.

What is left of the first frame of the UI app is the guest itself: 34 % finding styles (42 % before the last line), 15 % layout, 10 % building the tree, spread over many functions (Node with its simplest
compiler). Keeping the guest's memory as well would bring little: opening a second window in the same instance and drawing it is only 6 % faster, as the UI library keeps what it
knows about styles for each window. That is work for the UI library, and native apps would gain from it too.

What gave the last line, in `fabric`, `tailwind` and `ui_host`, and native apps have it too (13 % fewer instructions over nine pages of the
gallery): the key of a resolved style is compared as it is instead of being written out as text for every node; a class is read once, however
many strings have it; a design is only told apart from another when something was read with the first. Room for 64 nodes in advance gave nothing.

## Where the time of a guest goes

`Runner.time_functions(true)`, later `Runner.times_of(40)` (`Keeper` has both): the share of each function by itself, with all it called, and its name. The guest is stopped every 300 calls and jumps back, and what went
by since is that of the function it is in: no other build, and it works on a phone. It needs the names, which `work/NAME.symbols.wasm` of a pack still has. It takes longer that way; only the shares count.

What it found on the first day (2026-12-27; the program is that of the comparison with Hermes): 65 % of a turn with 300 rows went into writing the bytes of the tree one by one, and 32 % of reading JSON into
taking them so. `Vec<u8>` crosses in one piece now, and the bytes are the same.

Reading JSON, 117 KB on an iPhone 12 Pro Max, the middle in milliseconds: 4.05 at first, 2.36 with bytes in one piece, **0.97** with the vectors and `json.c` (Hermes: 0.29, by a parser in C++).
On the Mac the vectors alone were 2.25 to 2.0. What is left is mostly the code that `@derive(std.Json)` makes for each type. Counting in a map of strings: 7.9 to 7.6 (Hermes 1.9).

What the wire weighs: a function that reads or writes a large type has all its small steps in it, as the compiler puts them there. So `crossing.put` and its like are `@inline(never)`, and a guest does not provide
`guest_ui.Pages.Far` any more, which could read whole frames that no guest gets: `Pages.Tell.call` asks and does not look at the answer. 204 to 176 KB compressed, and the first page takes a third less.

## How large a guest is, and what would make it smaller

Measured 2026-12-29 with the Reader (2.25 MB packed, 2220 functions) and, for the speed, `guest_complex` on a Mac; 24 rounds in turn, middle values. Nothing was changed after it but this text.

| | Reader | with `zstd -19` | a frame | first frame, code kept | first frame, code not kept |
|---|---|---|---|---|---|
| as it is | 2,248 KB | 565 KB | 0.36 ms | 8.0 ms | 13.6 ms |
| `--opt 2` | 4 % less code | — | 0.36 ms | 8.0 ms | 13.5 ms |
| `--opt s` | 16 % less code | — | 0.53 ms | 9.5 ms | 15.3 ms |
| `--opt z` | 1,715 KB | 462 KB | 0.67 ms | 11.4 ms | 17.3 ms |

- **Not `--opt z`, but for browsers**, where it is on: a frame takes 1.9 times as long, for a quarter of the size. It also gives the allocator and the reader of JSON another shape, so `blood.native` no longer
  knows them; the times above are with the allocator known again. Blood refuses `--pgo` for Wasm, so it cannot be told what runs often. What `z` saves is spread out: the 70 functions that shrink most are less than half of it.
  `@cold` on single functions was therefore not tried.
- **Addresses in as few bytes as they need** (`wasm-ld --compress-relocations --strip-debug`): 4 % less in the app, under 1 % of a download, and the prints in `guest_pack` for JSON would have to be taken anew. Not done.
- **The same function twice**: 161 of them, about 30 KB. Not done.
- **On the way is where it can be small.** `guest_updates` asks for the file as it is (`Accept-Encoding: identity`), so a new version of the Reader is 2.25 MB. What it could be:

| | `zstd -19` | `zstd -3` | `std.compress.zstd` |
|---|---|---|---|
| packed alone | 565 KB | 682 KB | 676 KB |
| one small change, with the version before as the dictionary | 11 KB | 21 KB | 21 KB, in pieces of 32 KB with 32 KB around |
| a day of changes in the whole framework, likewise | 143 KB | 248 KB | 291 KB, in pieces of 32 KB with 128 KB around |

  Blood reads each of its own in 1 to 3 ms on a Mac, and what came out was the same byte for byte. Its encoder finds little in a large dictionary (138 KB instead of 21 for the small change), hence the pieces; they should also
  bring a guest of more than 8 MB, the largest window, within reach, which was not tried. Which size of pieces is best depends on the change: `verx release` can make several and keep the smallest.

## What did not change

`u.unless_same(value) { mut u => … }` in the rows of a long list: the row only runs if `value` is another, or the window is. The guest takes the bytes of such a row from the tree before, so that what it sends is there in full: a
frame which is never shown does no harm; the window compares those bytes with what it shows and does not look into rows that are the same. A row with something of its own in it (a state, a timer, a list, a drawing, a dialog) runs every
time. When an event is looked up, rows without the node are passed over. In each pass one of them runs all the same, in turn, about 20 µs here: if it is not what it was, that is reported and all is declared anew.

iPhone 12 Pro Max, one press, the middle of 40 in milliseconds, the guest alone and with the window:

| | before | the wire alone (Mac) | with `unless_same` | Hermes and React, and with `memo` |
| --- | --- | --- | --- | --- |
| 30 rows | 0.65, 0.75 | - 19 % | **0.21, 0.27** | 0.80, 0.14 |
| 300 rows | 5.4, 6.3 | - 21 % | **0.95, 1.3** | 7.6, 0.79 |
| opened and first page | 6.9 | - 37 % | **4.7** | 1.9 |

For a native app it is worth little: all of the view of 300 rows is about 0.5 ms there.

## Apps with a guest: what is ours to build

Decided by the user on 2026-12-26. Code common to all targets only says `needs { Service }`. A native target provides the real layer, the guest
target one that sends the call to the host. So a guest is one more target, and the app does not notice. What was tried with a small package:

| What | What Blood does |
|---|---|
| The guest needs a service nobody provides | `blood check` refuses it and names the service |
| The guest uses a package with C in it | `blood check` passes; only `wasm-ld` fails, naming a C symbol |
| `extern service Host { fn count(…) -> u32 = "host_count" }` in a guest | fails to link, unless `BLOOD_WASM_LD` is a script that adds `--allow-undefined-file=LIST`; then it is an import `env.host_count`. `scripts/pack.py` makes both |

- **A service that can cross** takes and returns data: no pointers and no closures, numbers for what the host keeps, many things in one call, and
  an answer later for what takes long. `webgpu.Gpu` nearly is one already (lists of `Op` and `Command`, ids); `wait` and large buffers are not.
- **Built since:** a generator that makes both ends of a service from its declaration (`crossing.Crosses`), the version of each operation in the guest, so that an older app refuses it, and
  a command that says which package is only for native targets (`scripts/pack.py`).
- **Styles and layout** may move to the host later: classes stay in the guest and can be updated, the engine then cannot. Not measured.

### To pack an app

An app is packed by `verx`, with what `"guest"` in its `verx.jsonc` says: which package becomes which file, and the program that is asked whether they fit (`"check"`). It looks for the same mistakes as `scripts/pack.py`, which this section is about. That one is the older of the two, reads an `app.json`, and is still there for the programs in `e2e/`; no app has an `app.json` any more.

    scripts/pack.py build e2e/notes/cmd/native                     # the guests, and the app with them in it: .scratch/pack/notes_native
    scripts/there.py linux --get .scratch/pack/notes_native scripts/pack.py build e2e/notes/cmd/native --on linux
    scripts/there.py windows --get .scratch/pack/notes_native python scripts/pack.py build e2e/notes/cmd/native --on windows
    scripts/pack.py build e2e/field/cmd/plain --on android --release --run --there   # NAME.apk, started on the emulator of the machine that WINDOWS_SSH names
    scripts/pack.py guest e2e/notes/cmd/native --for shipped.ops   # only the guests, for an update over the air
    scripts/pack.py test                                                 # small apps with one mistake each

The folder of an app has an `app.json`: its program, its guests (file and package), the system, and a program of a few lines with `guest_check.run(has(), answer)`. `scripts/pack.py -h` has all of it. The app can be in any
workspace of Blood that has `guest_side`, `guest_host` and `guest_check`.

- **What becomes Wasm** is what the package of a guest reaches, and the compiler decides that, not a list: a package that is a dependency and is never called is not in the file. What the guest gets by `S.Far` stays in
  the app. The command prints how many bytes each package has in the Wasm (code that the compiler moved into its caller counts there), and which packages are only in the app.
- **What it finds**, each by name and before there is an app: a package with C that is not for Wasm, or a function that only the app has, with the way that leads to the package and the services to use instead; the
  system in a guest (`std.sys.Host`); a service that nobody provides; an operation that the app lacks, or has with other types; one that `guest_needs` forgot, which otherwise ends the guest at its first question; a
  function that our interpreter cannot run; no linker, or an old one. The app itself says what it has, on this machine, with the code that opens guests on a device.
- **For versions that were shipped:** `build` writes `NAME.ops` beside the app. Keep it with each version; `--for` refuses a guest that this version would not open.
- After a mistake there is no `files/`, so an older guest is not taken for the new one.
- **An operation that the app says it has, and does not answer** (2026-12-27), is found too, whether a guest needs it or not: `NAME.ops` promises it to guests that come later. Before, a guest ended there with "it asked something
  that nobody answers".
  - The program that checks gives `guest_check` the function with which the app answers its guests. That is asked about each operation in `has` with a question that only looks: `S.reply` says that it knows the operation, and
    neither reads nor calls anything. So nothing happens on the machine that packs, and the services behind may be `S.Far` with nobody there (`guest_check.Nobody`).
  - With a `guest_host.Front` there are two functions, and `guest_check.run_with_front` follows a question from the first to the second (`e2e/field/cmd/check`).
  - An app that uses a service before it hands the question to `S.reply` cannot be looked at like this; `pack.py` says at which operation.
  - It sees the function that the program for checking names. An app that answers with another one in some place has to have that checked too. That an operation is answered does not say that it works: that is for tests.
- **A guest needs only what its code asks for** (2026-12-27). `guest_needs` names whole services with `S.ops()`, but the compiler leaves out operations that are never called. `pack.py` looks which numbers of operations
  stand in the code outside that list, and writes those into the file, in a section `blood.needs`; `guest_host` goes by it, and calls `guest_needs` only where there is none. So a service may get new operations, or
  other types in some, and a new guest that does not use them still runs in older apps. `notes_guest` asks for 3 of 8 operations, `field_guest` for 39 of 42; the command prints it.
  - What the code *can* reach counts, also if it is never reached, unless the guest only tries it, see below.
  - Whatever is not certain counts as asked for. If a guest suddenly asks for all operations of its services, the compiler has put the list elsewhere: look at `asked` in `scripts/pack.py`.
  - A guest that asks for something else than it said ends there, with the number of the operation, also in an app that could answer it: so that it is noticed at home and not in an older app.
  - Apps built before this do not know the section and still want whole services. None was shipped.
- **To do without an operation** (2026-12-27): `shelf.Shelf.Try.count() ?? 1`. `Crosses` writes such a function for every operation. It asks and does it in one, with one question to the host: `.None` if the app has no
  such operation, and then nothing was done; the operation's own failures come as ever. It needs `crossing.Offers`, which the guest gets by `crossing.Offers.Far` and `crossing.Offers.ops()` like any service; the host has
  nothing to do, as `guest_host` answers from the `has` of the app. Natively `crossing.Offers.All` always has it, and `crossing.Offers.Without(ops)` is an older app, to test the other way without a guest.
  - An operation that a guest uses **only** by `Try` is not required: it goes into a section `blood.may`. `pack.py` prints which those are, and with `--for` which of them the shipped app lacks. Of a service that the app does
    not have at all, every operation has to be used like that.
  - **No use without asking gets into an older app.** `Try` has a number of its own for the operation, so in the compiled guest it cannot be taken for a plain call. One plain call anywhere, in any package, makes the operation
    required, and an app that lacks it does not open the guest.
  - **`pack.py` refuses a guest that does both**, since asking is then of no use, and names each place in the source that calls it plainly (also places that the compiler left out). Where it is meant, because a package only
    tries what the app cannot do without, the operation goes under `"needs"` in `app.json`.
  - `shelf.Shelf.Has.count()` only says whether it is there, to show a button or not. `if Has.count() { count() }` is refused like any other plain call: whether each is behind its question cannot be seen in compiled code,
    and in the source only by guessing.
  - An operation with other types is another one: `Try` and `Has` say no in an app that has the old one.
- **Apps for Linux** (2026-12-27) are made on Linux, for the C in them needs its headers and libraries: there directly, or from a Mac by `there.py` as above. The folder that comes back has `NAME-linux-x64.tar.gz` (or `arm64`, after the machine).
  - In it are `bin/NAME`, `share/NAME/` with the guests and what `--with` names, and with an `"id"` in `app.json` `share/applications/ID.desktop`. It runs from wherever it is unpacked, also into `/usr/local` or `~/.local`:
    `guest_host.installed(std.sys.Process.self_path()?, "notes.wasm")` says where the file is. The same app gives the same archive, byte for byte.
  - It needs `clang` 19 and `wasm-ld` 20 or newer (`sudo apt install clang-20 lld-20` on Ubuntu 24.04); `BLOOD_CC` and `BLOOD_WASM_LD` name others. An older `clang` leaves out the fast loop of the interpreter without a word, so
    `pack.py` refuses it, and the program that checks says which loop it has.
  - The command prints which glibc the app needs and which libraries of the system, and refuses one that lies elsewhere than in `/lib` and `/usr/lib`. What is built on Ubuntu 24.04 wants glibc 2.38, which Debian 12 does not have:
    build on the oldest system that the app is for.
  - LLVM 20, which Blood uses on Linux, writes the allocator of a guest a little differently than the LLVM 23 on a Mac. Both were compared with `heap.c`, and both kinds of guests get the fast one.
  - Not there: an icon, packages of distributions (deb, rpm, Flatpak), and cross-building from a Mac.
- **Apps for Windows** (2026-12-27) are made on Windows, there directly or from another machine by `there.py` as above. The folder that comes back has `NAME-windows-x64.zip`.
  - In it everything lies in one folder: `NAME.exe`, the guests, what `--with` names, and the parts of Microsoft's C++ runtime that the program needs (`vcruntime140.dll` for `notes_native`), for not every Windows has them. It
    runs from wherever it is unpacked, also from a folder with letters of another country; `guest_host.installed` finds the guests there with the same line as on Linux. The same app gives the same archive.
  - It needs the build tools of Visual Studio 2022 with `vcvars64.bat` run (`there.py` does that), and LLVM 23 or newer (`winget install LLVM.LLVM`). The `clang` of llvm-mingw, which Blood takes when it finds that one, makes no
    Wasm; `pack.py` refuses it, and one before 19. `BLOOD_CC` and `BLOOD_WASM_LD` name others.
  - The command prints which libraries of Windows the app needs, those that are only loaded later too. It refuses one that is neither a part of Windows nor beside the program, and the runtime for debugging, which may not be given
    to others. It looks at what the program names, not at what it opens itself with `LoadLibrary`: such a file goes in with `--with`.
  - A program is one for a terminal, and opens one when it is started from the desktop, unless its package has `windows: Link { ld_flags: ["-Wl,/SUBSYSTEM:WINDOWS"] }`. The command says which it is.
  - Nothing is signed, so Windows may warn when somebody opens an app that came from the net.
  - Not there: an icon, an installer or MSIX, and cross-building from a Mac. An app with windows (WinUI) and guests was not packed yet: it needs the runtime of the Windows App SDK on the machine. Nor was an app for arm64, or a
    Windows other than 11.
- **Apps for Android** (2026-12-27) are made on a Mac: `NAME.apk`, for arm64 and Android 9 (API 28) or newer. `scripts/android.py` makes them, as any other app for Android, and `pack.py` puts the guests in and looks at the result.
  - `app.json` has `"android"`: the folder of the program for Android, seen from `app.json`. It is a package that exports `app_main`. A folder and not a name, for packages for Android are in no workspace of other systems. The guests, the
    program that checks and `has` are those of the app for other systems, so one `app.json` does for all (`e2e/field/cmd/plain` with `e2e/field/cmd/android`); an app that is only for Android leaves `"host"` out.
  - The guests and what `--with` names are assets in the APK, which have no path: `guest_android.installed("notes.wasm")` reads one, in the place of `guest_host.installed`. Any thread may ask.
  - Guests run beside the first thread, which has to go on with `jni.Loop.run`: Android ends an app that does not answer. `guest_field` shows how.
  - It needs the SDK, a JDK, and an NDK with `clang` 19 or newer; 30.0.16248370 was used (`sdkmanager "ndk;30.0.16248370"`). The NDK 27 has `clang` 18, with which the fast loop is left out without a word, so `pack.py` refuses it.
    The newest one in the SDK is taken; `ANDROID_NDK_HOME` names another.
  - `pack.py` looks at the libraries in the finished APK, since Android only finds out when the app is started: a library that is neither in it nor a part of Android 9, a function that Android 9 does not have, and one that is laid
    out for pages of 4 KB, which devices with 16 KB do not load. It prints which libraries of the system the app uses.
  - Without `--release` it is built faster and runs slower, as for Apple. `"id"` may have only letters, digits and `_` between its dots. The same app gives the same file.
  - `scripts/guest.py field android --there` runs the hard cases in such an app: all 57 hold, on the fast loop. That was on an emulator with Android 15 on a PC, which translates the code for arm64, so its times say nothing, and
    neither a phone nor an older Android was tried. While others load that PC, cases with a limit of 100 or 200 ms can fail there, as they should. With several emulators open there, `ANDROID_SERIAL` names the one to use. The network in it is Blood's own, not `http_android`.
  - Not there: a key for a store and an AAB, a number for the version (it is always 1), other processors than arm64, and making it on Linux or Windows. The app is signed with the key for debugging and can be debugged.
- **Not there:** the code that `Guest.keep` adds (the device does that when it installs a guest), and a signature for a guest that is sent.

### Calls to the host

A guest that calls a function of the host stops with `Stop.Asks`. `Guest.asked` says which one, a place in `m.imports`, `Guest.arg` its arguments, `Guest.read` and
`Guest.write` reach the memory, and `Guest.answer` goes on. The answer may come much later: the guest does not notice, and no thread waits. Nothing else can be called in that
guest until then. `Guest.serve` is for a host that answers everything at once. The interpreter knows no service, only names; the host refuses a guest that wants a name it
does not have before anything runs. Only functions can be imported, with at most 64 arguments, one result and no vectors, and not used by the start function.

### Services

`@derive(crossing.Crosses)` on a service writes both ends of it: `S.Far`, a layer for the guest, and `S.reply` for the host. Nothing is written by hand for a service, and the
app only says `needs { S }`. What crosses is data: numbers, text, structs, enums, options, lists, tuples, also those of other packages. A `mut` parameter, a function or a linear
value is refused by the compiler.

| Package | What |
|---|---|
| `core/crossing` | the deriver, values as bytes, and `Table`: things that stay with the host and that the guest has a number for |
| `guest/side` | the guest's end: `need`, `told`, `tell`, and the three functions of the host that every guest has, whatever services it uses |
| `guest/host` | the host's end: `Runner` opens, calls, stops and limits a guest |
| `caps/events` | what the host says by itself: the network, pushes, bells |
| `guest/random` `guest_clock` | `std.sys.Random` and `std.sys.Clock` for guests, over the host's |
| `guest/env` | `std.sys.Env` for guests: only the settings and secrets that the host names |
| `guest/http` | `http.Client` for guests, over the host's client |
| `e2e/notes` | one app natively and as a guest, with the SQLite of the host: `scripts/guest.py notes` |
| `e2e/field` | the stress example: `scripts/guest.py field`, on a device `field DEVICE`, and the page "Guest Stress" of `gallery_phone` |

- **Versions.** The number of an operation is a hash of its name and of its types down to the last field, also the private ones. The guest says at the start which it needs; the host refuses it by name if one is
  missing or different. A host may have more.
- **Threads.** A `Runner` stands still while the host answers. Work that waits gets a runner of its own with `Runner.again`, on a thread of its own; the first one's translated code is copied, not
  made anew. Two guests share no memory: what both need goes through the host.
- **Stopping.** `goes_on` is asked every million calls and jumps back, and at every question to the host. A host that waits has to hear a stop by itself.
- **Limits for a guest.** `Limits.pages` holds from the beginning: a file that begins with more is refused, and what it does while it is opened counts too. A job in the background is one of
  `Runner.again_for_work`: it has `work_pages` (64 MiB) and may itself work for `work_ms` (five minutes) in all, then it ends with `End.TooBusy`; the time of the answers does not count, so it may wait
  all day. All jobs together have `work_pages` as often as the app lets them run at once (`line.serve_saying(n, lasting, …)`; in `guest_shell.Opening`: `jobs` and `lasting`).
  Whenever the app has taken what a job said (`say`), its `work_ms` begin anew, and `answer_ms` does not count while it waits for that. A file has at most `file_bytes` (64 MiB) and 100000 types.
  An app that needs more says so where it opens the guest: `guest_host.Limits { work_pages: 2048, work_ms: 900_000 }`; 0 for `work_ms` is no end, and no job gets more than `pages`. The number of types
  is `MAX_TYPES` in `validate.blood`, the same for all.
- **The database of a guest** is opened with `database_sqlite.Options.for_guest()`: no statement gets at another file (`attach`, `vacuum into`) or at what the whole program shares, none works for longer than 30 seconds
  (`query_ms`, `sql.Error.Timeout`), and the rows of one answer have at most 64 MiB (`rows_bytes`). An app that sets these fields itself chooses others. With `Options {}` nothing of this holds.
- **Limits for what crosses.** With one question, or as what it says in the end, a guest hands over at most `Limits.ask_bytes` (64 MiB), or it ends with `End.TooMuch`. The lists of one message have at most
  256 MiB here (`MOST_HELD` in `crossing`): what is a byte in the message can be a hundred in memory. A larger one counts as damaged.
- **Limits for one answer.** `Limits.answer_ms` (three minutes) and `answer_bytes` (64 MiB); 0 is none. Beyond them the guest ends with `End.TooLong` or `End.TooLarge`, which name the operation. Each
  answer has the whole time for itself, and the guest's own work does not count.
  - Time: one more task for each `tell`, which sleeps until an answer can be late and then cancels the scope around it. `std.tasks.sleep`, channels and `http_apple` hear that; the `provide` around the
    runner is not cancelled, so everything is closed as ever. SQLite hears it if it was opened with `Options.for_guest()`. **Without that it does not**: a long query runs to its end, and then the guest ends. The same goes for every answer where there is no second thread
    (`Tasks.Deterministic`, or a pool that has no more). What was asked for may have been done.
  - The time in which the whole program stood still does not count: iOS does that to apps in the background. Tried on a Mac by stopping the process for six seconds in the middle of an answer; on a
    device it was not tried.
  - Bytes: looked at when the answer is made and before the guest gets it. It saves the guest's memory, not the host's.
  - Three minutes is longer than the timeouts that `http` has by itself, so a slow server is an error the guest can handle. A request without any timeout, or a large `execute_all`, can run into it. One
    `events.Events.wait` ends after a minute at most (`events.LONGEST`), with nothing: ask again. A host with a limit below that ends guests that only wait.
- **Ending badly.** A crash, too much memory, too deep a recursion or nonsense in an answer end that guest with an `End`; it cannot be called again. What it had open goes with the `provide` around it:
  a `Table` in a layer, transactions with `database.Tidy`.
- **Copies.** Everything is copied, but for the first `[u8]` parameter of an operation, which the host reads where it lies. Big things are better kept in a `Table` and read in pieces.

- **Services that only the main thread may use.** They are not `shareable`, and the compiler keeps them from every other thread. `@derive(crossing.Crosses)` goes on them as on any other; a guest in the
  background reaches them through a `guest_host.Front`: on the guest's thread, inside `provide { guest_host.Front.Visit(front) }`, `guest_host.Visiting.ask` puts the question into a queue, wakes the main thread (`Waking`, which the app provides) and waits; there
  `front.answer` answers those that wait, one after the other. The guest and the app's code notice nothing. Native code in the background goes the same way with `Front.Line` and `S.Far`.
  - Waiting for that thread counts for `answer_ms`. Whoever is told to stop, or is out of time, takes its question back: it is not done later. One that is being answered then is done, and nobody hears it.
  - `front.end()` when the main thread goes; whoever still asks ends. A guest that runs on the main thread itself has to be given the services directly: `ask` gives nothing there, instead of waiting for
    itself. The main thread must not `join` a guest that needs it: `join` may run the job right there.
  - The windows stand still during an answer, so it has to be quick. What waits for the user needs one operation that begins and one that looks.
  - These services are those of the app and go on without the guest, so the main thread is told: each `Visit` has a number, never used again, and the second closure of `front.answer` hears of every number
    that has gone, however it went, after its last question and before the next one of anybody else. There the app closes what that one left open.
  - Each question takes a turn of the windows: 349 µs on the iPad in the gallery, against 1 µs for a service that any thread may use. Ask for much at once.
- **Clipboard, panels for files, messages.** `caps/clipboard`, `caps/file_panel` and `caps/notices` cross as they are; app code is the same natively and in a guest. The first, the panels and the messages are for the
  main thread, `file_panel.Files` for any. The host puts a layer of each package between (`e2e/field/host/front.blood` has all of it in `Desk`):
  - `FilePanels.For(who, owners)`: a panel belongs to the guest that opened it. To others it is `Over`, they cannot close it, and while the user is busy with it they get none. `owners.left(who)` closes it.
  - `Notices.For(who, owners)`: each hears of its own messages and takes back only those. A message **stays** when its guest has gone, for it is the user's; what becomes of it afterwards is news for number 0, the app.
    The app must ask for its news whenever `notices.NEWS` rings, also if only guests post.
  - `Clipboard.UpTo(most)` and `Files.UpTo(most)`: what is larger is left out, or cannot be read. Otherwise a large picture that another app has copied ends the guest. A quarter of the guest's memory is safe: it holds the
    answer and what it read out of it. `answer_bytes` alone does not help: with 64 MB of memory a guest died of 60 MB, which that limit allows.
  - The app uses the same layers with number 0, or it takes panels away from guests. Bells go to them with `board.tell(.Rang(file_panel.ANSWERED))`.
  - **A guest can read every path that the app can read**, not only what the user gave: that is what `Files.ByPath` does, and nothing checks the address that a guest sends. On iPhone and iPad that is the
    app's own folders, so its database, its settings and what other guests left there; on a Mac without a sandbox everything the user can read. By the user's word of 2026-12-27 there is no limit yet. Only guests of one's
    own may have `file_panel.Files`; for one from elsewhere the host needs a layer that refuses, or leaves `Files` out of `has`: then such a guest is not opened. `scripts/pack.py` does not warn of it. A folder the user gave stays readable until the app
    ends, and copies of files stay in its temporary folder, as natively.
- **Sounds, the microphone, reading aloud, hearing, the place, permissions, controllers, the keys for playing, who holds the device, what is around, the icon** (2026-12-27): `sounds`, `spoken`, `location`, `permissions`,
  `pads`, `playing`, `identity`, `around` and `emblem` cross as they are; all are for the main thread. Tried with both ends in one program, not yet by a guest on a device. What a guest left on has to go off with it:
  - `Sounds.For`, `Microphone.For`, `Reader.For`, `Ear.For` and `Locator.For` keep guests apart, and `left`, `microphone_left`, `reader_left`, `ear_left` close what one of them left open. One records at a time, and one listens.
  - The other six have no such layer. With one guest the app calls `Pads.end`, `Players.end`, `Identity.end` and so on when it goes; with several at once they get in each other's way.
  - `Sounds.open` and `Microphone.start` take any path the app may use, as `file_panel.Files` above.
- **What the host says by itself.** A guest in the background calls `events.Events.wait(ms)` and stands still until there is something. The host tells a `Board`, from any thread; each guest listens through
  a layer of its own, `Events.Of(board)`. The network is told as it is now, not how it got there; a bell once, however often it rang; pushes in order, 100 at most, then the oldest go and `Lost(n)` says how
  many. A guest that does not listen costs the host no memory beyond that.
- **HTTP.** The app needs `http.Client` as ever; its guest target provides `guest_http.ToHost`, the host `guest_http.ForGuest` around each guest. Bodies are streamed, and only as fast as the guest reads.
  Those left open (64 at most) are closed with the guest, also when it crashed. A guest reaches only the hosts that the app names in `guest_hosts.Only(["api.example.com"])`, by the user's word of 2026-12-31:
  without a list neither `ForGuest` nor `guest_shell.show` compiles, `[]` is none and `["*"]` every one. `show` gives the same list to `Rights.picture_hosts`. `ForGuest` follows redirects by itself and holds every step to the list, so `http.Client.Redirects`
  must not be between it and the client of the system: it would go on without asking, and nothing here can tell. Names are compared, not where they lead. Server-sent events come through the same client; WebSockets do not cross. Films, sounds (`Sounds.For` takes the list) and web pages are held to it by their address;
  a web page is shown at all only with `guest_hosts.WithWebPages`, and where it goes by itself is asked by each platform (`ui_host.page_may_go`, sent as `PAGE_HOSTS`): on Linux for the frames in it too, for WebKitGTK does not tell them apart, and on Android not for a form that is sent.
  What is on a page, and where the players of the systems go from the address of a film or a sound, is held by nothing. `apps/verx-website/content/docs/guests.md` has a table of every way out; `guest_acts`, asked by `guest_shell.House` for every answer, lets a guest open something and read the clipboard once for each
  action of the user (`is_of_user` of the events of the window, which the guest cannot write), for 5 seconds, and refuses `Around.stand`; `Opening.freely` allows them. Writing to the clipboard is open.
  It adds about 50 KB of code to a guest, more than a quarter of it texts for errors, besides JSON if the app reads that.
- **Failures with many shapes** are read anew in every operation that has them. Give such a type a `Wire` of its own with `@derive(crossing.Wire)` and a private field, as `guest_http.Failure`: that was 25 KB.

Pushes: `hosts/apple/notices` hears them from the system. In a simulator `simctl push` came through to the guest, nine of nine. **Real ones from Apple were not tried**: our profile has no `aps-environment`.
The app asks for its token with `Pushes.register`; guests do not get it. On the iPad the network was seen as the system tells it, and pushes only as the program made them; the network did not change while we looked.

Put off, by the user's word of 2026-12-27, until events and HTTP were there; all four are done:

1. ~~a limit for the time and the bytes of one answer~~, 2026-12-27;
2. ~~services that only the main thread may use, from a guest in the background~~, 2026-12-27;
3. ~~`Crosses` on the clipboard, files and notices~~, 2026-12-27;
4. ~~a command that builds host and guest, decides what goes into the Wasm and checks what it needs~~, 2026-12-27, below.

Streams as such are not there either: a `Table` and a read operation do it.

An M1 Max that was not idle, 2026-12-27, SQLite in memory, for each note; two runs, which differ that much:

| | an empty question and its answer | write (one insert) | read (one of many rows) |
|---|---|---|---|
| native | | 0.8 to 1.8 µs | 0.15 µs |
| guest, loop in C | 0.5 to 1.0 µs | 6.5 to 12.6 µs | 1.1 to 1.8 µs |
| guest, loop in Blood | 2.3 µs | 23 to 25 µs | 2.3 to 3.9 µs |

The bare way to the host and back is 20 ns; the rest is the guest's work with bytes. By hand it was 4.8 and 1.1 µs, on a quieter machine.

`field` has 57 cases, all of them as they should be on the M1 Max and on an iPad Pro M1, 2026-12-27: nine jobs that must say the same as natively in both loops; five guests that crash, recurse, eat memory or
leave a transaction; eight threads at once in one database; three that are stopped in the middle (0 to 10 ms after they were told); a thousand restarts with things left open (0.4 s on the iPad); an app that
lacks an operation; 200 damaged files; four with events (60 pushes in order, 100000 that nobody takes, stopped while it waits, one guest called 200 times); four with a server on the same device (eleven checks
that must come out as natively: JSON, a megabyte there and back, a stream, 404, cookies, a broken answer, too slow, too large, nobody there, a bad address, six at once; eight guests at once; stopped after 14 ms while the
server is silent; twenty that crash in the middle of an answer, after which the server sees every connection closed). On the iPad they were run by `field DEVICE`; "Run all" on the page was not tapped. HTTPS was not in it.
Six are for the limits: exactly as many bytes as allowed and one more; an answer that is broken off; many answers that take longer only together; a query that takes too long, whose transaction is taken back;
the same with one thread for everything; a silent server. With the limit broken on purpose in three ways the cases for it failed.
Six are for the main thread: eight guests in both loops and two native jobs at once, each 420 questions; that thread busy for too long; a guest out of time while it is being answered; stopped while it waits; a guest on
that thread itself; that thread goes. In the suite it is the thread that runs the suite, with `field DEVICE` the real one. With the real loop of the windows: `guest-screen` after the name of the gallery (or "Ask"
on the page), 2100 questions, `NSThread` says it was the main thread. Whether frames were late meanwhile was not measured. It found one fault: a guest that only asks the host could not be stopped.
Eleven are for the clipboard, files and messages, with the layers for tests: every way a panel can go, and the rest, as natively in both loops; ten at once that post 600 messages; a panel left open by a guest that ends, crashes, is
stopped at work, is stopped while it waits, or is out of time while the panel opens; three hundred guests one right after the other; one that meddles with another one's panel; the largest picture and the largest file, and one byte more.
Broken on purpose in five ways, the cases for it failed each time.
With the panels of UIKit: `guest-panels` after the name of the gallery. Ten times the app looked whether a panel was over its window, and it was as it should be, in a simulator (but for the very first one, which had not come up
after 1.5 s; it gets 5 s now) and on the iPad. It found two faults: a guest was refused a panel because the one before had only just gone, and `file_panel_uikit` lost a panel that was opened while another one went
away, also natively. In the simulator, by touch: a file chosen and read, messages allowed and shown, messages refused, copy and paste (`guest-post`, `guest-copy`). **On the iPad** those four were not tried: they ask the user, or
replace what the user had copied. The buttons are on the page. Saving with the panel of UIKit was not tried from a guest, nor were the systems other than Apple's.

What is not used costs nothing. `notes_guest` declares `host_socket` and never calls it: it is not in the file. An app that does not provide a database has no SQLite in it
(`guest_bench` has none of its symbols, `notes_native` 694). The two apps from before, which call no host, are as fast as they were.

### An app in a guest, its window native

The whole app is in the guest: views, state, what it does. The window, layout, controls, text and scrolling are native. `apps/reader/app` is one, a reader for Hacker News: lists, stories with their comments, search,
what is kept, all of it without a network too. It is an app of `ui` like any other and does not say where it runs. Its targets:

| Package | What it is |
| --- | --- |
| `apps/reader/app` | the app: `needs { database.Database, http.Client, device.Device, outward.Outward }`. `Msg` and `Work` have `@derive(crossing.Wire)`; nothing else is different from a native app |
| `apps/reader/cmd/guest` | 15 lines: which services come from the host, and `guest_ui.serve` |
| `apps/reader/host` | what a host has for it, and the check for `scripts/pack.py` |
| `guest/dev` | how `verx dev` gives an app that runs its new guest: the window, the database, the place in the app and what its model says with `@derive(crossing.Keeps)` stay (the guest answers with `guest_ui.serve_kept`; a field that has another type now begins anew, and `verx dev` says which), and one that ends before it shows anything is refused. Not in a finished app: `on.blood` |
| `verx/words.blood` of verx-toolchain | words changed without compiling: in the copy that `verx dev` compiles, the functions of the app look their texts and classes up in a table, one constant for each file. If a save changes only such words, the code comes out the same letter for letter, and the table in the guest is replaced: seen in about a second even on a busy machine. Compiled as before: constants (`const LISTS = …`), what a `match` or `is` compares with, annotations, defaults of fields, strings with `\u{…}` or over several lines, and every file outside of the folder of the app. If Blood refuses the copy, it is compiled once more as it was written, so mistakes are told of the source itself. `scripts/guest.py reload` tries it, and that the picture is the one of a compiled guest |
| `guest/store` | `fx.store.Store` of a guest on the disk of the app: a folder of its own for each, a sum in front of every value. Full and damaged are the errors that the browser gives |
| `guest/shell` | an app whose pages are a guest, from its file to the last window, on every system: `guest_shell.show`, with a layer for the windows and one for the work. If the guest does not open, the window says why |
| `guest/ui_updates` | newer versions of the guest behind an open window: see `UPDATES.md` |
| `apps/reader/cmd/macos`, `apps/reader/cmd/ios` | the Mac app with the guest, and the one for iPhone and iPad; `cmd/ios_native` is the latter without a guest, `cmd/macos_play` the former, and by a script without a window either of both |

**Where it is cut.** At `ui_host.App`: `guest_ui.Distant` is such an app for the loop of any platform, so no platform knows of guests. A press becomes a `Poke`, `update` makes a command of it, `perform` calls the guest
(`guest_ui_host.Keeper`; `guest_ui.window(…, allowed)` names the controls of the app, `u.own`, that the guest may have: none by default), and the tree that comes back is shown in the same turn of the loop. The guest answers with the whole tree it declared, only if its bytes are others than last time, or with the nodes that are others when only a part of the view was declared (`u.part`): see "Only a part" below; comparing trees, classes,
layout and views are the host's. What a view may ask of the window (`ui_host.Shown`: sizes, scrolling, what is focused) comes along as a `Sight`, only if it changed.

What else a guest may do is in `Scene.rights` (`ui_host.Rights`): from which files its pictures are read, shortcuts of the whole system, items in the menu bar, the menu in the Dock, filling the screen and keeping the window
open. **Without a word all of it is allowed**, but for web pages (`Rights.web_pages`) and for pictures and films from the web, whose address could carry away what the guest knows. Those come only from the hosts in `Rights.picture_hosts`, which `guest_shell.show` takes from `guest_hosts.Only`, `["a.example", "localhost:8080"]`, or
`["*"]` for any, and by default from none; every address that a server sends on to is held to the same list. In a browser no scene of ours stands between the guest and the page, so there it is `img-src` in the `Content-Security-Policy`: `serving.POLICY` lets in only the site itself, and the pages of `ui_server` say nothing of pictures. An app takes away what it does not want, `w.scene.rights = ui_host.Rights { full_screen: true, ..ui_host.Rights.none() }`. What is refused does not happen, and `Scene.problems`
says so once. It holds on every platform, as all of them hear of it from the scene. Not in it yet: copying, coming to the front and quitting.

**Only a part.** Both sides keep the bytes of the whole tree, and its number. A `Turn` says which number the host `holds`. When a list in a `u.part` needs other rows, and nothing else happened, the guest declares that part alone and sends
`Frame.parts`: in the tree with the number `on`, the node with this key is now these bytes. Both put them into theirs (`Leaves.put_in`), so `unless_same` goes on as before. The whole tree comes when the numbers are not the same, when the host cannot
use what came (it asks again, once), and always for a host that says no number: browsers and servers. What is put together is held to the limits of a tree that comes at once, and with `App.compare`, as in `verx dev` and `scripts/guest.py gallery`, it is compared
with the whole view now and then.

**Work in the background** is bytes too: each job runs in a guest of its own on another thread, so nothing of it holds up the page.
**A guest that ends** takes its page with it. A new one begins, once; if that ends before it showed anything, the reason is shown in the window.
**The version** of all this is one operation, `guest_ui.Pages`: guests made with another version are refused when they are opened. Name it in `has()` and in `guest_needs`.

What one has to know:

- A view that says it hears presses or keys is believed to use them: whether it did is known too late for a key to go on to somebody else.
- Name a design with `Themes.window_as`: making and comparing one for every frame is dear.
- A guest has no clock that knows the date; `ui_reader` asks the database.
- What `perform` asks is answered on the thread of the windows, so it must not wait. That belongs into `Work`.
- Web pages, films and pictures of drawings (2026-12-27): only what to do with them crosses, how they are doing, and the pixels of a picture. A guest may show `https://`, `http://`, HTML of its own and films in a
  `data:video/` address; everything else is refused, files above all, however it is written (`Source.is_harmless`, `Scene.guarded`), and since 2026-12-31 so are hosts that the app does not name and, without `Rights.web_pages`, every web page. That WebKit takes no link from such a page to a file is left to WebKit and was not tried.
  With one answer a guest gets four pictures at most, and 16 MB together; for the others it hears that they could not be drawn. A film that nobody asks about with `Ui.played` wakes no guest.
- Not over the line yet: `Ui.classes`. It is reported as a problem of the scene.
- `scripts/acts.py mac` and `phone` do in real windows everything that counts as an act of the user, with `e2e/acts` as the guest, and see that it may open an address and read the clipboard then, and not by a clock, a message or as it opens. After a change to `guest_acts`, or a new kind of event.
- `scripts/guest.py gallery` is how we know that a page looks the same: `e2e/gallery_twin` does the same things to every page natively and in a guest (36 steps: pressing, typing, scrolling, dragging) and
  compares every view after each. There are no exceptions. `apps/gallery/cmd/macos_guest` is the same guest in a window.
- `scripts/guest.py gallery speed [PAGE [HIGH]]` says how long a frame takes while the longest list of a page is scrolled, or the longest that is `HIGH` high: natively and in a guest, in time of this
  thread alone, without what the controls of the system cost. Where a scroll brings no new row the view of a guest does not run (2026-12-28); where it does all of the page runs, and that is nearly all of the time.
- Damage must not end the app (2026-12-28). `scripts/guest.py broken` changes bytes of what the guests of all pages send, with odd numbers among them, while the pages are used: 25 rounds, 30000 damaged messages taken.
  It found three ends of the app: a kind of view that there is not, a place in the window that no guest knows (both are `Damaged` now), and brackets with other scripts in a class (`[你_好]`), which ended a native app too.
  `scripts/guest.py field` asks every service damaged questions, 1.6 million of them once: no end. The kept translated code is tried cut off at every length and with every byte changed: the guest opens without it.
  `scripts/guest.py own` does the same to a control that an app brings itself, with the `PDFView` of a Mac: what the app allows is shown and heard, a path and more than a megabyte are refused,
  120 damaged values end nothing, and a guest that may not have it is told so or gets an empty box.
  What the pages `shader` and `particles` want of the GPU is damaged too and done by the real one, without a window (2026-12-29): 520 rounds, 4700 damaged requests, and the app went on. The guest hears what was wrong.
  Left out is what would keep the GPU of this machine busy: a changed shader with a loop, and more than 5 million corners or 100000 groups in a frame, which is less than a guest may ask for.
  Not tried: views of the system itself with odd numbers (the pages ran without a window).
- Views for the GPU: the guest says what to make and the commands (`webgpu.Frame`), the host makes it and repeats the commands with every frame of the display. While something only moves the guest is not
  called and nothing crosses. `guest_ui/purse.blood` is what the host allows: only the guest's own things, 256 MB and 4096 things for a page, and in a frame 16 million corners and a million groups of work.
  Indirect draws and dispatches are refused: their numbers are in a buffer where a shader may write them, so nobody can count them before. If the GPU is lost twice within a minute, the page says so and
  draws again when the user presses something; a shader without an end, or one that does very much for each dot, can still take the GPU from the app once. No `webgpu.Device` of one's own: `ask`, `map` and `wait` are not over the line.

`scripts/guest.py reader` packs it, does the same steps natively and as a guest on the same database without a server, with real views of AppKit but no window, and compares the pictures: six, and every pixel is the
same. A story with 1000 comments, one folded, 40000 points down and back, as wide as a phone. `guest_ui`'s own tests do the same with pictures in text after every step of a small app.

How long the thread of the windows is busy, in milliseconds, on an M1 with much else going on, so only for the order of size, 2026-12-27:

| | native | guest |
| --- | --- | --- |
| open the file of 2.3 MB | | 7 |
| until the list is there | 48 to 65 | 80 to 99 |
| a story with 1000 comments | 13 to 19 | 30 to 43 |
| fold a comment | 1.4 to 2.4 | 5 to 7 |
| jump to rows not seen yet | 14 to 19 | 17 to 20 |

A call of the guest is 3 to 4 ms in the middle, all of them counted; its memory 1.8 to 3.6 MB. Of the file 100 KB are the app; `std` 486, `ui_kit` 444, `guest_ui` 406 and `tailwind` 239 are the rest that matters: not worked on yet.
On an iPhone it was run in a simulator, with fingers of XCUITest: the lists, a story with 1100 comments, keep, back from the edge, the settings in a sheet, dark, search with the keyboard. The bars, the sheet
and the search field are those of UIKit without a word about it in the app. Calls of the guest while scrolling take 1.5 to 5 ms there, and the first one 21 to 24. On an iPhone 12 Pro Max the user went through it by hand, 2026-12-27, a release build, 1804 turns: 2.2 ms in the middle, 95 % under 5.4 ms, 99 % under 10.6 ms. Six took longer than a frame of 60 Hz, up to 159 ms.
Which of the two it was, the guest or what it asks of the app, was not measured there. It is now: `Keeper.last` says both, and `READER_TIMES=1` prints it for each turn. In a simulator the one long turn was that of a link: 102 ms, 100 of them `outward.open`, which waited for the browser. It does not wait for a web page any more, and the same turn takes 11 ms the first time and 2 after that. On the iPhone it has not been tried again. The file opens in 12 ms, the first turn takes 25. Memory of the guest 1.8 to 3 MB.
Not run on the other systems.

## Guests from elsewhere

- `Guest.open_with` checks everything first: the file, and the types of every instruction of every function. `module`, `translate` and the loops trust what passed. This
  takes about as many instructions as one and a half first frames of the SQLite app (18 ms on an M1), so it belongs where a guest is installed: `validate_bytes`.
- `Guest.open_installed`, for an app `guest_host.Runner.open_installed`, checks the sections but not the code, for a file that was checked and cannot have been changed since: in the app, or behind a signature or a hash that
  is compared. Our page does that, and the packer does the check. An app gives what it kept along, `Runner.open_installed(file, guest_ui_host.kept_in(place), …)`: with it nothing is checked either way, so it only
  saves time at the first start and the first one after an update of the app.
- `Guest.fuel` is how many calls and jumps back a guest may still make; 256 bytes that one instruction fills, copies, compares or adds to the memory count as one of them (`spent`, `SPEND` in kernel.c). The last one ends with `.Interrupted`; with more fuel
  `Guest.go_on` goes on as if nothing had been. `guest_host` sets it, the page "Guest Runtime" does not. Costs at most 1.4 % more instructions on a Mac, in cycles nothing beyond the noise.
- The names in `blood.native` are believed. A guest that names a wrong function harms itself only: the loop checks every address.

How it was tried, 2026-12-26. Every file that the official tests say is to be refused is refused (`scripts/guest_spec.py SUITE --damaged`): 1592 for 1.0, 2865 for 2.0, 2766 for 3.0;
five more of 1.0 are allowed since 2.0. `scripts/guest_fuzz.py 400 --files 3000` changed 1435 modules of those tests 400 times each: 93359 were still modules,
690750 calls gave the same in both loops, down to every byte of memory, and the 8610 that WABT was asked about it accepts too. The two apps, 3000 times each: the same.
`kernel.c` and `heap.c` ran under the address and undefined behaviour sanitizers, 400000 instructions with random operands and 700000 calls of the allocator, without a finding;
fused forms are not in that. Found and mended on the way: with a destroyed list of free blocks `heap.c` joined blocks where the guest's own allocator does not.

## Where it stands

iPhone 12 Pro Max, 2026-12-26, each number the middle of 12 cold starts, in milliseconds. Rows were not all measured at the same time; the two of now were, in turn:

| | first frame, SQLite app | twenty inserts | first frame, UI app | one frame |
| --- | --- | --- | --- | --- |
| this one, as it was | 17.8 | 28.7 | 21.4 | 0.68 |
| **this one now, loop in C** | **11.8** | **19.2** | **16.8** | **0.34** |
| this one now, loop in Blood | 13.8 | 28.3 | 22.3 | 0.61 |
| the same design in C, `switch` | 15.5 | 30.8 | 20.4 | 0.79 |
| the same design in C, tail calls | 14.2 | 21.2 | 16.6 | 0.49 |
| wasmi 2.0 | 27.2 | 22.5 | 25.7 | 0.55 |

After the first round of tuning, the same evening, 10 cold starts before and after: translating 7.19 → 6.38 and 4.96 → 4.48, fusing 3.71 → 2.50 and
2.47 → 1.65, twenty inserts 29.1 → 28.5, a frame 0.67 → 0.68. So 9 to 13 % fewer instructions (measured on a Mac) did not make the loop faster.

`memcmp` and `__multi3` run by the loop itself, the same iPhone, the middle of 10 cold starts without and with: first frame 14.59 → 13.79 and 23.37 → 22.76,
twenty inserts 29.05 → 28.35, a frame of the UI app 0.68 → 0.61. On a Mac only that last one is beyond the noise.

`wasm-opt` (Binaryen 134) is not used: files 8 to 9 % smaller, but the same size once compressed.

Two minutes without a pause did not slow it down. On a Mac 40 to 47 % of the time is spent fetching and dispatching: LLVM made one indirect branch for all
instructions, and that is the first thing to work on. Tried without success, on a Mac:

- Making LLVM copy the branch into every arm: it does so for a computed `goto`, never for a `match`, whatever its shape.
- Handlers as Blood functions that call each other last: they do become jumps, but slices go through memory and tables of functions are refused; 17 to 34 % slower.
- A masked index in place of the check of `pc`: fewer instructions, up to 4 % slower, because it lies on the way to the next branch.
- `--lto`, `--opt s`, `--opt z`: nothing, or slower. `--pgo` gives about 3 % and works across apps; not used yet.

What each step brought on the iPhone, twenty inserts and a frame of the UI app: tail calls 28.1 → 21.6 and 0.61 → 0.47; rare instructions in C as well 21.6 → 21.4 and
0.47 → 0.46; the allocator 21.4 → 19.2 and 0.46 → 0.34. Before that last step the allocator was 30 % of all instructions of the UI app and 12 % of the SQLite app.

Tried and left out, both by themselves on an M1: slots stored times eight, no faster; the distance of a handler in place of its number, 2 to 7 % fewer cycles but a slower
start, and a jump to anywhere within 64 KiB if a word is wrong.

What of the specification there is (2026-12-26): every instruction of WebAssembly 1.0, and of 2.0 all but those for references, for several tables and for
segments that are copied later (`memory.init`, `table.*`); so all vectors, several results, blocks with values. Of 3.0 nothing: no garbage collection, threads,
exceptions, tail calls, memories of 64 bits, relaxed vectors. Those are not wanted either, but for tail calls perhaps. `scripts/guest.py spec` runs the official tests, each in both
loops, with fused forms and without, and with the kind of each trap compared:

| Tests of | passed | wrong | not run |
| --- | --- | --- | --- |
| 1.0 | 9525 | 0 | 179, all for imports or a global that the test reads from outside; 6 files WABT cannot read, which are in 2.0 |
| 2.0 | 45115 | 0 | 3505, nearly all in the files on tables, references, imports and segments copied later |
| 3.0 | 48523 | 0 | 6953, and 47 files that WABT cannot read |

They overlap, so the numbers do not add up. Not run means that the module has something we refuse, by name, and with it all tests of that module. A module is refused as a whole, also if only one of its functions has such a thing.

`scripts/guest.py guests` translates every function of an app and refuses to pack it if one cannot be run. The new instructions cost the two apps nothing: the same code is
made of them, and the executed instructions of a Mac differ by less than 1 %.

Limits that a larger app may meet: a function with more than 65000 slots, 4096 pages of memory (256 MiB, `MAX_PAGES`). Each is refused with a name. A function in which a branch does not reach
with 16 bits is translated again without the forms that have such a one.

Missing: imports of memories, tables and globals, and several memories or tables, are refused with a name. On Android only `field` was run, not the official tests; on Linux and on Windows (x86-64, 2026-12-27) the official tests of 1.0, 2.0 and 3.0 have no wrong one in either loop, and `field`
and the tests of the packages pass.