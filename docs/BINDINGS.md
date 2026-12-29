# The bindings: how they are made, and how far they are

What they look like, and why: [Apple](APPLE_API.md), [Linux](LINUX_API.md), [Windows](WINDOWS_API.md), [Android](ANDROID_API.md).
`bindings/apple/bloodobjc` is our fork of `pkg/objc` of Blood. In every other package `sdk/`, `package.blood` and `skipped.tsv` are generated: change the generator in `gen/`, not them.

## How generation works

```
SDK headers ──gen/apple/objc2 (libclang)──▶ ir.tsv ──gen/apple/bindgen──▶ bindings/apple/*/sdk
```

`ir.tsv` has one line for each class, method, argument, enum value and comment, with selectors, type
encodings and nullability as clang gives them. What `bindgen` cannot map safely it leaves out and
lists in `skipped.tsv`.

To read the headers it takes Xcode and MoonBit (`moon`). `scripts/verify.sh` reads them, writes the bindings, checks and runs the live tests; `scripts/verify.sh fast` does so without the headers, the simulator and the leaks.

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
class are compared with the C headers ([more](LINUX_API.md)).

Windows: 23 packages with 57,931 methods, functions, types and enums; 2,456 are left out. The 44 live tests
ran on Windows 11 on x86-64: files and the registry, streams, windows and their messages, shortcuts, text, a picture drawn with Direct2D and
written as a PNG, a texture and a shader of Direct3D 11, COM objects of one's own, classes and events of the Windows Runtime, and WinUI 3 with
a control of one's own, the mouse, the keyboard, a Chinese input method, a spring on an element, and what a program for people who cannot
see is told of WinUI and of a window that draws itself. An example has controls of WinUI and a picture by Direct2D in one window, and `ui_winui` shows a first page of `ui`. Drawing over and over leaves no memory behind, and the structs are compared with the
headers of the SDK ([more](WINDOWS_API.md)).
