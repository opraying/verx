---
title: Windows
category: Systems
order: 5
description: Set up the tools, build on Windows or from another system, and package a .zip or .msix.
---
On Windows, a Verx app is a WinUI 3 app. Windows, text input, menus and dialogs come from the Windows App SDK, and Direct3D 12 draws GPU content. The package `ui_winui` does this.

## What you need

| You build on | You need |
| --- | --- |
| Windows | The C++ build tools of Visual Studio |
| macOS or Linux | `verx sdk install windows --accept-license` |
| Both, for WinUI | `verx sdk install winappsdk --accept-license` |

Your users need Windows 10 version 2004 (build 19041) or newer. Targets are `windows-x64` and `windows-arm64`. Use `--arch x64,arm64` with `sdk install` to get both.

```sh
verx doctor -t windows-x64
```

## Run it

On Windows:

```powershell
verx dev
```

From a Mac or Linux you can build and package a Windows app, but not run it. Copy the result to a Windows computer or a virtual machine.

## What is native

- Windows with Mica and the caption buttons of Windows 11
- Text input, menus, dialogs, file panels, the clipboard
- Notifications in the notification center, progress on the taskbar button, media controls
- Narrator and other screen readers, through UI Automation

The components of `ui_kit` are not controls of WinUI: Verx builds them itself, in the style of the [theme](/docs/themes). The theme `winui3` follows the look of Windows 11.

## Package it

```json
"windows": {
  "ui_backend": "winui3",
  "formats": ["zip"]
}
```

```sh
verx pack -t windows-x64 --release
```

| Format | What it is |
| --- | --- |
| `zip` | A folder with the program and everything it needs. The user unpacks and starts it |
| `msix` | A Windows package that can be installed and uninstalled. It needs a signature |
| `exe` | The folder without the archive, to put into an installer of your own |

The Windows App SDK is included, so users do not have to install a runtime.

## Sign it

Verx does not sign Windows packages yet. Do it with Microsoft's tool on Windows, with a certificate for code signing:

```powershell
signtool sign /fd SHA256 /a /tr http://timestamp.digicert.com /td SHA256 tasks-1.0.0-windows-x64.msix
```

For a `.zip`, sign the `.exe` before you pack it into the archive. Without a signature, SmartScreen warns the user at the first start, and an `.msix` cannot be installed.

## Update it

An app from a `.zip` can update itself. See [updates and crashes](/docs/updates-and-crashes). It cannot do that in `Program Files`, since it never asks for administrator rights.

## Limits

- Your own native views (`u.own`) are not supported yet.
- The share sheet takes text and addresses, not files.
- The user can put at most 65,534 letters into a `u.input`. A long line with many emoji takes seconds to show: 16 KB of them about seven on our machine. Use `u.text_area` for long texts.
- Text that is dragged from another app cannot be dropped into a field.
- The service [safe](/api/safe) for passwords is not available yet.
- Crash reports are not available yet.

## Where to go next

- [Packaging](/docs/packaging) to build on GitHub's Windows machines.
- [Themes](/docs/themes) to use `winui3` on Windows only.