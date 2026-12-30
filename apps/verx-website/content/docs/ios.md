---
title: iOS and iPadOS
category: Systems
order: 3
description: Run in the simulator and on a device, sign with a provisioning profile, and make an .ipa.
---
On an iPhone and iPad, a Verx app is a UIKit app: `UINavigationController`, sheets, the keyboard and text selection are those of the system. The package `ui_uikit` does this.

## What you need

| | |
| --- | --- |
| To develop | A Mac with Apple Silicon, and Xcode 26 or later with an iOS simulator |
| To run on a device | A certificate and a provisioning profile from your Apple Developer account |
| Your users need | iOS 18 or newer. `apple.ios.min_os` changes it |

## Run it in the simulator

```sh
verx devices                          # lists simulators and attached devices
verx dev -t ios-sim-arm64
```

`verx` uses the simulator that is running, or starts one for an iPhone. To choose another, name it with `-d`, such as `-d "iPad Air"`.

## Run it on a device

Connect the iPhone, unlock it, trust the Mac and turn on developer mode under Settings › Privacy & Security. An iPhone only accepts apps signed with a certificate and a profile that names the device:

1. In your Apple Developer account, register the app id (`app.id` in `verx.jsonc`) and the device, and create a development profile.
2. Download the `.mobileprovision` file and name it in an environment variable.
3. Run:

```sh
export VERX_APPLE_MOBILEPROVISION=~/profiles/tasks.mobileprovision
VERX_APPLE_SIGN_IDENTITY=auto verx run -t ios-arm64 -d "My iPhone"
```

`auto` takes the certificate that the profile names from your keychain. `apple.ios.mobileprovision` in `verx.jsonc` does the same as the variable, for a profile in the project folder.

## What is native

- Navigation bars, the swipe back, zoom transitions, sheets with detents
- Text input with the system keyboard, autocorrection and dictation
- Scrolling, menus, alerts, the share sheet
- VoiceOver, and the settings for text size and motion

The components of `ui_kit` are not controls of UIKit: Verx builds them from views and layers, in the style of the [theme](/docs/themes). [Native controls](/docs/native-controls) shows how to use those of the system. The theme `apple-hig` follows the look of iOS, and [ui_ios](/api/ui_ios) has page headers and lists in that style.

## Design for a phone

- Use `pb-safe` and `pt-safe` where content reaches the edge of the screen.
- Name the `split` layout in [navigation](/docs/navigation), and an iPad shows two columns where an iPhone shows one.
- Set what is typed with `u.typing`, so that the right keyboard appears.
- `todo.feel(.Tap)` gives haptic feedback.

## Configure the app

```json
"apple": {
  "ios": {
    "min_os": "18.0",
    "orientations": ["portrait", "landscape-left", "landscape-right"],
    "formats": ["ipa"],
    "info_plist": { "UIBackgroundModes": ["audio"] }
  }
}
```

Reasons for the camera or the location go under `capabilities.reasons`. Verx writes them into `Info.plist`, and it writes the privacy manifest that Apple requires. If your app sends data to a server, describe that under `apple.privacy`, since only you know it.

## Make an .ipa

```sh
verx pack -t ios-arm64 -f ipa --release
```

For the App Store, use a distribution certificate and an App Store profile, and raise `build_number` for each upload. Upload the file with Apple's app Transporter.

> [!NOTE]
> The framework is tested in the simulator. Builds for devices are made and their signature is checked, but no release has been submitted to the App Store yet. Test on real devices before you ship.

## Share content with your app

An app can contain a share extension, a second small program that appears in the share sheet of other apps. `apple.extensions` and `apple.groups` in `verx.jsonc` describe it. Its interface is written with UIKit, not with Verx. [`apps/inbox`](https://github.com/opraying/verx/tree/main/apps/inbox) is an example.

## Classes that Apple does not document

Verx looks up three classes of the system by name that are not in Apple's documentation, on iPhone, iPad and Mac:

| Class | What it is for | Without it |
| --- | --- | --- |
| `CAFilter` | `blur-*`, `grayscale` and the other filters | Nothing is filtered |
| `CABackdropLayer` | `backdrop-blur-*` and the other filters of what is behind a box | What is behind shows as it is |
| `CAPortalLayer` | [Shared elements](/docs/motion) that fly above everything | They fly inside their own place and can be cut off |

Every app contains these names, also one that uses none of the three. Apple's rules for the App Store allow only documented interfaces, so a review may object. No app made with Verx has been through a review yet.

## Limits

- No widgets, live activities or App Clips.
- Longer background work is limited to what [recipes for system features](/docs/recipes-system) describes.
- tvOS, watchOS and visionOS are at an early stage and have no target in `verx`.

## Where to go next

- [Packaging](/docs/packaging) and [updates and crashes](/docs/updates-and-crashes).
- [Accessibility](/docs/accessibility): test with VoiceOver.