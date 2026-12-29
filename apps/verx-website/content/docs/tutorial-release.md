---
title: Tutorial 5: an icon and a release
category: Tutorial
order: 6
description: Give the app an icon, package it for each system, and sign it.
---
In the last part the [task app](/docs/tutorial-tests) becomes something you can give to others: it gets an icon, and a package for each system.

## Step 1: Add an icon

Put a square PNG of 1024 × 1024 pixels at `assets/icon.png`. Verx makes the sizes and formats of each system from it. Name it in the `app` part of `verx.jsonc`, and leave the rest of the file as it is:

```json
"app": {
  "name": "Tasks", "slug": "tasks", "id": "org.example.tasks",
  "version": "0.1.0", "build_number": 1, "icon": "assets/icon.png"
}
```

| Field | Used for |
| --- | --- |
| `name` | What people see below the icon |
| `slug` | File names, such as `tasks-0.1.0-macos-arm64.dmg` |
| `id` | How the system tells your app from others. Do not change it after the first release: to the system, that would be another app. The entry packages for Linux and Windows contain it too |
| `version` | What people see as the version |
| `build_number` | Stores want a higher one with each upload |

Check the file without building:

```sh
verx check
```

## Step 2: Make a package

On a Mac, make a disk image:

```sh
verx pack -f dmg --release
```

`--release` optimizes the code and removes debug symbols. The result is `dist/macos-arm64/tasks-0.1.0-macos-arm64.dmg`. Open it and drag the app to your Applications folder. It has your icon now.

For the other systems, name the target:

| System | Command | Result, in `dist/` |
| --- | --- | --- |
| Linux | `verx pack -t linux-x64 -f tar.gz --release` | `linux-x64/tasks-0.1.0-linux-x64.tar.gz` |
| Windows | `verx pack -t windows-x64 -f zip --release` | `windows-x64/tasks-0.1.0-windows-x64.zip` |
| Android | `verx pack -t android-arm64 -f apk --release` | `android-arm64/tasks-0.1.0-android-arm64.apk` |

Most of them can be made on any computer; `verx doctor -t TARGET` says what yours is missing. [Packaging](/docs/packaging) lists all formats.

See what is inside, who signed it, and what the app asks for:

```sh
verx inspect dist/macos-arm64/tasks-0.1.0-macos-arm64.dmg
```

## Step 3: Sign it

Each system has its own rules for apps from the internet. This step is about macOS; the pages about [Windows](/docs/windows), [Android](/docs/android) and [iOS](/docs/ios) describe theirs, and Linux needs nothing.

Without a certificate, the app is signed *ad hoc*: it runs on your Mac, and Gatekeeper blocks it on others. To distribute it, you need a membership in the Apple Developer Program and a certificate of the kind "Developer ID Application". With the certificate in your keychain, name it in an environment variable:

```sh
VERX_APPLE_SIGN_IDENTITY="Developer ID Application" verx pack -f dmg --release
```

Then send the disk image to Apple for notarization, with Apple's own tool:

```sh
xcrun notarytool submit dist/macos-arm64/tasks-0.1.0-macos-arm64.dmg --keychain-profile notary --wait
xcrun stapler staple dist/macos-arm64/tasks-0.1.0-macos-arm64.dmg
```

[The page about macOS](/docs/macos) shows how to set up the profile `notary`, and how to sign on a CI machine.

## Step 4: Put it on an iPhone

Connect the phone, turn on developer mode in its settings, and ask Verx for its name:

```sh
verx devices
verx run -t ios-arm64 -d "My iPhone" --release
```

An iPhone only runs apps that are signed with a certificate and a provisioning profile. [The page about iOS](/docs/ios) shows how to get both, and how to make an `.ipa` for the App Store.

## Step 5: Commit it

```sh
git add -A
git commit -m "Tasks 0.1.0"
git tag v0.1.0
```

`dist` and `.verx` are ignored already: they can be built again.

## What you have built

An app with two pages, a database, tests, an icon and a package. The finished version is [`apps/tasks`](https://github.com/opraying/verx/tree/main/apps/tasks) in the repository of the framework, where it is compiled and tested with every change.

Some things to try next:

- **Search**: a second input that filters the list. [Recipes for data](/docs/recipes-data) shows how to debounce it.
- **Sort by dragging**: `ui_kit.sortable`. See [recipes for input](/docs/recipes-input).
- **Your own colors**: [themes](/docs/themes).