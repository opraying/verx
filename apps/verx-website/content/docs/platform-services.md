---
title: Platform services
category: Systems
order: 1
description: Files, the clipboard, notifications, sound, location: one interface for each, and who answers it.
---
What a system can do is a service: an interface without a system behind it. The app asks for it by name in its types, and the package that starts the app says who answers.

```blood whole
namespace copies

pub struct Model { note: str = "" }
pub enum Msg { Copied(bool) }

pub fn copy(text: str) -> Msg needs { clipboard.Clipboard } {
    .Copied(clipboard.Clipboard.write(clipboard.Clip { text: .Some(text.clone()) }, false))
}
```

```blood whole
namespace copies

test "what is copied can be pasted" {
    provide { clipboard.Clipboard.Memory } {
        let _ = copy("tea")
        assert clipboard.Clipboard.read().text == .Some("tea")
    }
}
```

In the test the clipboard is a value in memory. On a Mac the same code runs with `provide { clipboard_appkit.AppKit }`. If nobody provides it, the program does not compile.

## What there is

| Service | What for |
| --- | --- |
| [file_panel](/api/file_panel) | Let the user choose files and folders, save, and read them |
| [clipboard](/api/clipboard) | Text, HTML, pictures and files that were copied |
| [notices](/api/notices) | Notifications, with buttons, and what became of each |
| [outward](/api/outward) | Open an address, share, keep the screen on |
| [playing](/api/playing) | What is playing, and the keys for it |
| [emblem](/api/emblem) | The number or the progress on the icon |
| [device](/api/device) | Battery, heat, network, and what device it is |
| [sounds](/api/sounds) | Play files, record |
| [spoken](/api/spoken) | Read text aloud, take dictation |
| [location](/api/location) | Where the device is |
| [permissions](/api/permissions) | What the user has allowed: look, ask, open the settings |
| [identity](/api/identity) | Whether it is the owner: finger, face, code |
| [safe](/api/safe) | Keys, tokens and passwords |
| [formats](/api/formats) | Numbers, money, dates and lists as the reader writes them |
| [images](/api/images) | Read and write pictures |
| [pads](/api/pads) | Game controllers |
| [around](/api/around) | What others offer in the local network |
| [lasting](/api/lasting) | WebSockets and events from a server, joined again when they break |

Each has a layer for tests. Most have one for macOS, iOS, Linux, Windows and Android, and several for the browser. Those that are missing: the safe is on Apple's systems only so far, and dictation is not there on Linux.

## When it does not work

Whatever is asked of a device, there are five ways in which it may not come, and they are the same everywhere: `trouble.Trouble { kind, why }`.

| Kind | What happened | What an app does |
| --- | --- | --- |
| `Refused` | The user or the system does not allow it | Say why it is needed, and offer the settings |
| `Missing` | This device has no such thing | Go another way |
| `Cancelled` | The user left without an answer | Say nothing |
| `NotNow` | It is locked, or somebody else has it | Try later. Nothing is lost |
| `Failed` | It was tried and went wrong | Show `why` and let them try again |

`why` is a sentence for people, and another one on each system. An app goes by the kind.

```blood
let panel = file_panel.FilePanels.choose(file_panel.Wanted {}) catch { t => return .Some(.Trouble(t)) }
```

## Hearing of a change

Many answers come later: a file was chosen, the battery is low, a sound is over. The service rings a bell with a name, the view hears it, and the app asks again.

```blood
if u.rang(device.CHANGED) { msg = .Some(.Look) }
```

## What the app has to say of itself

Systems want a sentence for each thing that needs leave. They stand in `verx.jsonc`, once for all of them:

```json
"capabilities": {
  "reasons": {
    "location": "To show the weather where you are.",
    "microphone": "To record your notes."
  }
}
```

`verx check` says what is missing before you build.

## A service of your own

Declare one, and give it a layer for each system in `cmd/` and one for tests.

```blood whole
namespace printing

pub shareable service Printer { fn print(text: str) -> bool }

/// For tests: it always has paper.
pub layer Printer.Willing: Printer { fn print(text: str) -> bool { !text.is_empty() } }
```

`shareable` means that work in the background may use it too.
