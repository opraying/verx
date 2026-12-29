---
title: macOS
category: Systems
order: 2
description: Build, sign, notarize and distribute an app for the Mac.
---
On a Mac, a Verx app is an AppKit app: `NSWindow`, the menu bar, text fields and scroll views of the system, and layers animated by Core Animation. The package `ui_appkit` does this, and your `cmd/macos` opens the window.

## What you need

| | |
| --- | --- |
| To develop | A Mac with Apple Silicon, and Xcode 26 or later |
| To distribute outside the store | A membership in the Apple Developer Program |
| Your users need | macOS 15 or newer. `apple.macos.min_os` changes it |

Targets are `macos-arm64` and `macos-x64`. A Mac with Apple Silicon builds both.

You can also build and sign Mac apps on Linux, for instance in CI, with Apple's SDKs from a private repository of your own. The [instructions](https://github.com/opraying/verx-toolchain/tree/main/templates/apple-sdks) are in the repository of the tool.

## Run it

```sh
verx dev                       # rebuild and reopen at each save
verx run -t macos-x64          # the Intel version, under Rosetta
```

## What is native

- Text fields and text areas, with input methods, spelling and the context menu
- Scrolling, and swiping between pages on the trackpad
- The toolbar: titles and items of [navigation](/docs/navigation) go there
- Alerts, file panels, menus and popovers in windows of their own
- VoiceOver, through the accessibility API of AppKit

The components of `ui_kit`, such as buttons and lists, are not controls of AppKit: Verx builds them from views and layers, in the style of the [theme](/docs/themes). [Native controls](/docs/native-controls) shows how to use those of the system. The theme `apple-hig` follows the look of macOS, and [ui_macos](/api/ui_macos) has more controls in that style.

## Use what only a Mac has

```blood
// Menus in the menu bar, beside those every app has:
let chosen = u.menu_bar([ui.BarMenu { title: "Task", entries: [.Keys("new", "New Task", "cmd+n"), .Line, .Destroys("delete", "Delete")] }])

// A shortcut that works in front of any other app:
if u.hotkey("cmd+shift+space") == .Some(.Pressed) { msg = .Some(.Capture) }
```

`u.tray` puts an item into the menu bar, and `computer.open_at_login(true)` opens the app at login. Several windows, minimum sizes and a remembered position are fields of `ui_host.Shell` and `WindowLook`.

## Package it

```json
"apple": {
  "team_id": "ABCDE12345",
  "macos": { "min_os": "15.0", "category": "public.app-category.productivity", "formats": ["dmg"] }
}
```

```sh
verx pack -t macos-arm64,macos-x64 --release
```

Formats are `app`, `dmg` and `pkg`. There is one package for each processor.

## Sign it

Without a certificate, Verx signs *ad hoc*. Such an app runs on your own Mac, and Gatekeeper blocks it elsewhere.

**On your Mac**, name the identity in your keychain. `security find-identity -v -p codesigning` lists them:

```sh
VERX_APPLE_SIGN_IDENTITY="Developer ID Application" verx pack -f dmg --release
```

**On a CI machine**, use files instead of a keychain. Verx signs with them itself, also on Linux:

| Variable | Points to |
| --- | --- |
| `VERX_APPLE_CERT_PEM` | A PEM file with the certificate and its chain |
| `VERX_APPLE_KEY_PEM` | A PEM file with the private key |
| `VERX_APPLE_INSTALLER_CERT_PEM`, `…_KEY_PEM` | The "Developer ID Installer" certificate and key, for a `.pkg` |

The hardened runtime, which notarization requires, is on by default.

## Notarize it

Apple checks apps that are distributed outside the store. Store your credentials once:

```sh
xcrun notarytool store-credentials notary --apple-id you@example.org --team-id ABCDE12345
```

Then, for each release:

```sh
xcrun notarytool submit dist/macos-arm64/tasks-1.0.0-macos-arm64.dmg --keychain-profile notary --wait
xcrun stapler staple dist/macos-arm64/tasks-1.0.0-macos-arm64.dmg
```

The second command attaches the result, so the app also opens offline. `verx pack` does not call these tools; the field `notarize` in `verx.jsonc` has no effect yet.

## Entitlements and permissions

Reasons for the camera, the microphone or the location go under `capabilities`, as [platform services](/docs/platform-services) describes. Verx derives the entries of `Info.plist` and the entitlements from them. Add others under `apple.macos.entitlements` and `apple.macos.info_plist`.

## Limits

- One package for both processors (a universal binary) is not made yet.
- An app in the App Sandbox can only read files that the user chose.
- Uploading to the Mac App Store is not part of Verx.

## Where to go next

- [Updates and crashes](/docs/updates-and-crashes): let the app update itself.
- [Packaging](/docs/packaging): builds for all systems in CI.
