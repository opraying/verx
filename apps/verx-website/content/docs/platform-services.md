---
title: Platform services
category: Systems
order: 1
description: Use files, the clipboard, notifications, location and more through one interface on every system.
---
A platform service is an interface to something the operating system can do. Your app calls the interface, and the entry package of each system provides the implementation. The app stays free of platform code, and tests provide a fake.

## Use a service

A function that calls a service names it in `needs`:

```blood whole
namespace copies

pub struct Model { note: str = "" }
pub enum Msg { Copied(bool) }

pub fn copy(text: str) -> Msg needs { clipboard.Clipboard } {
    .Copied(clipboard.Clipboard.write(clipboard.Clip { text: .Some(text.clone()) }, false))
}
```

In a test, a clipboard in memory takes its place:

```blood whole
namespace copies

test "what is copied can be pasted" {
    provide { clipboard.Clipboard.Memory } {
        let _ = copy("tea")
        assert clipboard.Clipboard.read().text == .Some("tea")
    }
}
```

To only copy, `todo.copy_text` in `update` is enough and needs no service. Text that is written in Markdown, such as the answer of a model, can go there with its lists, tables and links. A mail or a document takes the HTML, and a code editor the text, which has no marks of Markdown:

```blood
let blocks = markdown.parse(answer)
todo.copy_text(markdown.to_text(blocks), markdown.to_html(blocks))
```

On a Mac, the entry package provides the real one:

```blood
provide { ui_appkit.AppKit, clipboard_appkit.AppKit } { … }
```

If you forget to provide a service, the app does not compile, and the error names the service. An implementation in the framework is called a **layer**; its name ends in the system it is for, such as `clipboard_gtk` or `clipboard_uikit`.

Call services from the function that handles your commands (`todo.cmds`, on the main thread) or your work (`todo.work`, in the background), not from `view` or `update`. [Recipes for system features](/docs/recipes-system) has complete examples.

## The services

| Service | What for | Missing on |
| --- | --- | --- |
| [file_panel](/api/file_panel) | Let the user choose files and folders, save, and read them | |
| [photo_panel](/api/photo_panel) | Let the user choose photos, or take one | iPhone, iPad, Mac and browsers only; no camera on the Mac |
| [clipboard](/api/clipboard) | Text, HTML, images and files | |
| [notices](/api/notices) | Notifications with buttons | |
| [outward](/api/outward) | Open an address, share, keep the screen on | No share sheet on Linux |
| [device](/api/device) | Battery, temperature, network, device type | |
| [location](/api/location) | Where the device is | |
| [identity](/api/identity) | Fingerprint, face or passcode of the owner | |
| [permissions](/api/permissions) | Look up and request permissions | Linux |
| [safe](/api/safe) | Passwords, keys and tokens | Android, Windows, Linux |
| [sounds](/api/sounds) | Play and record audio | |
| [spoken](/api/spoken) | Read text aloud, dictation | No dictation on Linux |
| [playing](/api/playing) | Now playing, media keys | |
| [emblem](/api/emblem) | Number and progress on the app icon | Android |
| [formats](/api/formats) | Numbers, money and dates for the user's region | |
| [images](/api/images) | Decode and encode images | macOS and iOS have it in the package `pictures` |
| [pads](/api/pads) | Game controllers | |
| [around](/api/around) | Devices and services in the local network (Bonjour) | |
| [lasting](/api/lasting) | WebSockets and server-sent events, reconnected automatically | |

Browsers provide some of them: files, the clipboard, notifications, sharing, formats and storage.

## Handle a refusal

A service can fail for reasons that are not errors in your app. They are the same five everywhere, in `trouble.Trouble { kind, why }`:

| Kind | What happened | What to do |
| --- | --- | --- |
| `Refused` | The user or the system denies it | Explain why you need it, and offer to open the settings |
| `Missing` | This device cannot do it | Offer another way |
| `Cancelled` | The user closed the panel | Nothing |
| `NotNow` | The device is locked, or something else uses it | Try again later |
| `Failed` | It was tried and went wrong | Show `why`, and let the user try again |

`why` is a sentence for people that differs between systems. Decide by `kind`. `t.worth_saying()` is `false` for `Cancelled`, so you do not show a message the user does not expect.

## Wait for an answer

Many answers come later: a file was chosen, the network came back. The service then rings a **bell**, an event with a name. The view listens for it, and you ask the service again:

```blood
if u.rang(device.CHANGED) { msg = .Some(.Look) }       // in view; .Look asks device.Device.network()
```

## Explain permissions

Systems show a sentence when they ask the user for a permission. Write it once in `verx.jsonc`:

```json
"capabilities": {
  "reasons": {
    "location": "To show the weather where you are.",
    "microphone": "To record your notes."
  }
}
```

`verx check` reports a missing reason before you build. Say what the user gets from it; Apple rejects apps with reasons such as "The app needs your location".

Ask for a permission when the user does something that needs it, never at launch. The user can revoke it at any time, so handle `Refused` every time.

## Write a service of your own

Declare the interface, and give it an implementation for each system in `cmd/` and one for tests:

```blood whole
namespace printing

pub shareable service Printer { fn print(text: str) -> bool }

/// For tests: it always has paper.
pub layer Printer.Willing: Printer { fn print(text: str) -> bool { !text.is_empty() } }
```

`shareable` allows background work to use it too. In `cmd/macos` you implement it with the [bindings](/api/bindings) of AppKit, in `cmd/windows` with those of Windows.

## Where to go next

- [Recipes for system features](/docs/recipes-system): notifications, links, background work.
- The pages of [macOS](/docs/macos), [iOS](/docs/ios), [Android](/docs/android), [Windows](/docs/windows), [Linux](/docs/linux) and the [web](/docs/web).
