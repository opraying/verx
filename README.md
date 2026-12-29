# verx

Independent workspace for bindings in [Blood](https://github.com/anomalyco/blood) to Apple's frameworks, to GTK on
Linux and to Windows. The Apple part is generated from the same clang-IR pipeline that produces `mbt-objc2`'s MoonBit bindings.

This directory is deliberately separate from `mbt-platforms` and `mbt-objc2`:
those repositories are read-only inputs here. Everything Blood-side lives in this workspace.

## Layout

```
verx/
├── gen/                    # Generators, one directory per platform
│   ├── python-retired/     # the first one, kept to look things up; do not run
│   ├── apple/
│   │   ├── generate.sh     #   runs the two below for all frameworks
│   │   ├── frameworks.tsv  #   which frameworks, and the systems that have them
│   │   ├── objc2/          #   reads the SDK headers through libclang
│   │   └── bindgen/        #   writes the Blood packages; itself written in Blood
│   ├── linux/
│   │   ├── generate.sh     #   runs the one below for all libraries
│   │   ├── libraries.txt   #   which libraries
│   │   └── bindgen/        #   reads GObject introspection files, writes the Blood packages
│   └── windows/
│       ├── generate.sh     #   fetches the metadata, runs the one below
│       ├── packages.tsv    #   which packages, and the parts of the metadata in them
│       └── bindgen/        #   reads Windows.Win32.winmd, writes the Blood packages
├── workspace.blood         # which packages there are, and the Blood that they are for
├── core/                   # no system: layout, styles, state, decoding, the interfaces of system services
├── ui/                     # the UI for every system; its backends in apple/, windows/, linux/ and android/
├── caps/                   # system services, by the same folders
├── apps/                   # apps, each with its entries for every system in cmd/: see apps/README.md
├── bindings/               # one directory per platform
│   ├── apple/
│   │   ├── bloodobjc/  #   OUR fork of upstream pkg/objc (namespace stays `objc`, the
│   │   │               #   compiler keys ObjcBlock recognition on it)
│   │   └── foundation/ #   coregraphics, quartzcore, metal, avfaudio, corevideo, coremedia, avfoundation, avkit, security, servicemanagement, speech, usernotifications, webkit, appkit and uikit have the same files
│   │       ├── sdk/            # GENERATED, one file for each class — do not edit
│   │       ├── package.blood   # GENERATED — do not edit
│   │       ├── skipped.tsv     # GENERATED: what is left out, and why
│   │       └── *.blood         # by hand: conversions, helpers, live tests
│   ├── linux/          #   glib, gobject, gio, cairo, pango, gdk, gsk, gtk, adw…; not in workspace.blood
│   └── windows/        #   win32, kernel, com, windowing, direct2d, direct3d11…; not in workspace.blood
├── e2e/                    # programs that run by themselves and are right or wrong
├── probes/                 # programs to look at or to measure with
├── blood-src/              # shallow clone of anomalyco/blood (gitignored input)
└── scripts/
    ├── refresh-inputs.sh   # re-clone/update blood-src
    ├── verify.sh           # read the headers -> generate -> check -> live tests -> simulator -> leaks
    ├── apple.py            # apps, libraries for several systems, and live tests in simulators
    ├── linux.py            # the Linux bindings and programs, on Linux with GTK
    ├── windows.py          # the Windows bindings: checked here, run on a machine with Windows
    ├── leaks.py            # the live tests under `leaks`
    └── oldest_system.sh    # whether a program starts on the oldest system it says it supports
```

## Docs

- [The Apple bindings](docs/APPLE_API.md): what they look like, and why
- [The Linux bindings](docs/LINUX_API.md): GTK and libadwaita, and how signals work
- [The Windows bindings](docs/WINDOWS_API.md): Win32, COM and DirectX, and how messages work
- [Layers](docs/LAYERS.md) and [packages](docs/PACKAGES.md): what lies where, and what may depend on what
- [Routes and navigation](docs/NAVIGATION.md): pages as an enum with addresses, and how each platform shows them
- [How a UI is written](docs/UI.md) and [motion](docs/MOTION.md)
- [Blood idioms](docs/BLOOD_IDIOMS.md): how we write Blood
- [Limits of Blood](docs/BLOOD_DEFECTS.md): what it does not take, habits, caches and what costs time
- [Problems of the Blood compiler](docs/blood_issues/README.md): one page and one runnable example for each, and our way round

## Quick start

Prerequisites: Blood 0.0.22 (`~/.blood/bin/blood`), Xcode, and MoonBit (`moon`) for the part that
reads the headers.

```sh
./scripts/refresh-inputs.sh   # only to read the sources of Blood
./scripts/verify.sh           # read the headers, write the bindings, check, run the live tests
./scripts/verify.sh fast      # without the headers, the simulator and the leaks; both check Android too, if its NDK is here
./scripts/apple.py app probes/apple/uikit_demo --name UikitDemo --run   # a UIKit app in the iPhone simulator
./scripts/apple.py app probes/tour/cmd/ios --name UiPhone --run       # the same `ui` as on macOS, in the iPhone simulator
```

## How generation works

```
SDK headers ──gen/apple/objc2 (libclang)──▶ ir.tsv ──gen/apple/bindgen──▶ bindings/apple/*/sdk
```

`ir.tsv` has one line for each class, method, argument, enum value and comment, with selectors, type
encodings and nullability as clang gives them. What `bindgen` cannot map safely it leaves out and
lists in `skipped.tsv`.

## Status

2026-12-24, Apple silicon. How many live tests ran on this Mac, and in the simulators of the 27.2 systems:

| Package | Methods and functions | Left out | macOS | iOS | tvOS | visionOS | watchOS |
|---|---|---|---|---|---|---|---|
| foundation | 6,203 | 209 | 237 | 206 | 206 | 206 | 206 |
| coregraphics | 717 | 89 | 11 | 10 | 10 | 10 | 10 |
| uniformtypeidentifiers | 185 | 0 | 1 | 1 | | | |
| corelocation | 340 | 1 | 3 | 3 | | | |
| corebluetooth | 194 | 0 | 1 | 1 | | | |
| quartzcore | 832 | 6 | 24 | 24 | 24 | 24 | |
| metal | 2,935 | 24 | 5 | 5 | 5 | 5 | |
| avfaudio | 1,251 | 36 | 9 | 10 | 9 | 9 | 9 |
| corevideo | 279 | 10 | 4 | 4 | 4 | 4 | 4 |
| coremedia | 615 | 96 | 6 | 6 | 6 | 6 | 6 |
| avfoundation | 4,379 | 4 | 6 | 5 | 5 | 5 | 2 |
| avkit | 500 | 0 | 1 | | | | |
| security | 936 | 109 | 6 | 4 | 4 | 4 | 4 |
| localauthentication | 105 | 0 | 2 | 2 | | | |
| servicemanagement | 23 | 0 | 2 | | | | |
| speech | 121 | 0 | 3 | 3 | 0 | 3 | |
| usernotifications | 185 | 0 | 3 | 4 | 1 | 3 | 3 |
| webkit | 813 | 2 | 5 | 5 | | 5 | |
| appkit | 14,515 | 88 | 145 | | | | |
| uikit | 11,050 | 111 | | 18 | 17 | 17 | |
| mediaplayer | 656 | 0 | 2 | 2 | | | |
| photos | 455 | 9 | 1 | 1 | | | |
| pdfkit | 694 | 0 | 1 | 1 | | | |
| vision | 841 | 18 | 3 | 2 | | | |
| corehaptics | 137 | 3 | 1 | 1 | | | |
| gamecontroller | 855 | 37 | 2 | 2 | | | |
| quicklookui | 65 | 3 | 1 | | | | |

uniformtypeidentifiers, corelocation, corebluetooth, localauthentication, mediaplayer, photos, pdfkit, vision, corehaptics and gamecontroller are new: their tests have not run in the other simulators
yet. One package serves all systems that have the framework. For devices it is compiled and put into libraries; it has
not run on one.

A method is written once, on the class that declares it. What the 277 live tests of the first generator's
packages checked is checked here, save for that generator's own plumbing.

The live tests leak nothing, run 20 times each under `leaks`, and programs start on macOS 15.0, iOS 18.0 and
their like: what came later can only be called after a check of the system's version. No older system was at hand to
try it on.

Linux: 15 packages for GTK 4.14, GLib 2.80, libadwaita 1.5 and WebKitGTK 2.44, with 11,541 methods and functions; 646 are
left out. The 69 live tests run on the real libraries: signals, lists, drawing, files, an application of GTK and one of
libadwaita, widgets, lists and streams of one's own, values of any type, vectors and matrices, templates, and pages of the web. They pass on Ubuntu 24.04 and Debian 12 on x86-64; all but the pages also on
Debian 13, and earlier on 64-bit ARM. Programs start with GTK 4.8 too: the 827 functions that came later can only be called after
a check. A loop over the common sorts of calls leaves no memory behind, and the size and alignment of each struct and the table of each
class are compared with the C headers ([more](docs/LINUX_API.md)).

Windows: 23 packages with 57,931 methods, functions, types and enums; 2,456 are left out. The 44 live tests
ran on Windows 11 on x86-64: files and the registry, streams, windows and their messages, shortcuts, text, a picture drawn with Direct2D and
written as a PNG, a texture and a shader of Direct3D 11, COM objects of one's own, classes and events of the Windows Runtime, and WinUI 3 with
a control of one's own, the mouse, the keyboard, a Chinese input method, a spring on an element, and what a program for people who cannot
see is told of WinUI and of a window that draws itself. An example has controls of WinUI and a picture by Direct2D in one window, and `ui_winui` shows a first page of `ui`. Drawing over and over leaves no memory behind, and the structs are compared with the
headers of the SDK ([more](docs/WINDOWS_API.md)).

## Conventions

See `AGENTS.md`.

## License

Apache License 2.0, see [LICENSE](LICENSE). What comes from others keeps its own license, which lies beside it: `vendor/*`, `bindings/apple/bloodobjc`, `gen/apple/objc2`, and the notices in
`bindings/linux/glib` and `bindings/windows`.