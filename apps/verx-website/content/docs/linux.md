---
title: Linux
category: Systems
order: 6
description: Install the libraries, build for x64 and arm64, and package a .deb, .rpm or AppImage.
---
On Linux, a Verx app is a GTK 4 app with libadwaita. The header bar, dialogs, text input and menus are those of GNOME, and the app also runs on KDE and other desktops. The package `ui_gtk` does this.

## What you need

You can build for Linux on macOS, Linux and Windows. One command installs the tools, and no GTK packages are needed on the computer that builds:

```sh
verx sdk install linux
verx doctor -t linux-x64
```

On a Linux computer that has the development packages of GTK, Verx uses those instead. An app built that way needs a system at least as new as yours.

Your users need GTK 4.8, libadwaita 1.2 and GLib 2.74 or newer, for instance Debian 12 or Ubuntu 24.04. Targets are `linux-x64` and `linux-arm64`.

## Run it

On Linux, with GTK 4 and libadwaita installed (on Debian and Ubuntu, `libgtk-4-1` and `libadwaita-1-0`):

```sh
verx dev
```

It works with Wayland and X11. From another system, build a package and open it on a Linux computer or in a virtual machine.

## What is native

- Header bars and dialogs from libadwaita, menus and text input from GTK
- Input methods through IBus and Fcitx
- Notifications, media controls and progress in the dock, over D-Bus
- Orca, through the accessibility API of GTK

The components of `ui_kit` are not widgets of GTK: Verx builds them itself, in the style of the [theme](/docs/themes). The theme `adwaita` follows the look of GNOME, and [ui_gnome](/api/ui_gnome) has rows and tabs in that style.

## Package it

```json
"linux": {
  "formats": ["deb", "appimage"],
  "categories": ["Office"],
  "maintainer": "Tasks <tasks@example.org>"
}
```

| Format | For |
| --- | --- |
| `deb` | Debian, Ubuntu and what is based on them |
| `rpm` | Fedora, openSUSE |
| `appimage` | One file for many distributions, without installation |
| `tar.gz` | A folder to unpack |

Packages contain a `.desktop` file and your icon, so the app appears in the application menu.

## Limits

- HTTP: a client that uses the settings of the system is in preparation. See [data and queries](/docs/data).
- No Flatpak yet. Notifications and the check of the owner's identity would need portals there.
- No share sheet, because the desktops have none. No dictation.
- Your own native views (`u.own`), passwords in [safe](/api/safe), crash reports and self-updating are not supported yet.
- GPU content is copied into the window for each frame.

## Where to go next

- [Packaging](/docs/packaging) to build both architectures in CI.
- [Themes](/docs/themes) to use `adwaita` on Linux only.