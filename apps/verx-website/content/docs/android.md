---
title: Android
category: Systems
order: 4
description: Install the SDK, run on a device or an emulator, and make an APK or an app bundle.
---
On Android, a Verx app is a native library with a thin activity. Everything it does is Blood, including the calls to Android's classes; you do not write Java or Kotlin, and there is no Gradle project. The package `ui_android` does this.

## What you need

| | |
| --- | --- |
| To develop | A Mac or a Linux computer, and a JDK. Windows has not been tested yet |
| The Android SDK and NDK | `verx sdk install android --accept-license` gets both |
| Your users need | Android 9 (API 28) or newer, on arm64 |

Read Google's license before you accept it. Then check:

```sh
verx doctor -t android-arm64
```

## Add Android to your app

`verx new` creates `cmd/android` and names it in `verx.jsonc`. For an app that does not have it, copy the folder from a new app and add the entry:

```json
"entry": { "macos": "cmd/macos", "ios": "cmd/ios", "android": "cmd/android" }
```

## Run it

Attach a phone with USB debugging turned on, or start an emulator. The emulator needs an arm64 image, which runs on a Mac with Apple Silicon but not on an x64 computer; use a phone there.

```sh
verx devices
verx dev -t android-arm64
verx run -t android-arm64 -d SERIAL      # if there are several
```

`verx run` shows what the app writes, and the stack trace if it crashes.

## What is native

- Text input with the system keyboard and its suggestions
- Scrolling, dialogs, menus, the back gesture with its preview from Android 14
- Notifications, the share sheet, the file picker, media controls
- TalkBack, through Android's accessibility API

The components of `ui_kit` are not controls of Android: Verx builds them from views, in the style of the [theme](/docs/themes). The theme `material3` follows Material 3, and [ui_material](/api/ui_material) has the page headers and controls of Material.

## Keep the network off the main thread

Android forbids network calls on the main thread. Work from `wants` and `todo.work` runs in the background already, so you only have to avoid calling `http.Client` from a command.

Addresses with `http://` are blocked by default. Use `https://`.

## Configure the app

```json
"android": {
  "application_id": "org.example.tasks",
  "min_sdk": 28,
  "target_sdk": 35,
  "formats": ["apk", "aab"]
}
```

Every part of the application id begins with a letter and contains only letters, digits and underscores. If your `app.id` has a dash, set `application_id`.

## Sign and publish it

Without a key, the APK is signed with the debug key. That is fine for testing. For a release, create a keystore once and keep a backup, because an app can only be updated with the same key:

```sh
keytool -genkeypair -v -keystore tasks.keystore -alias tasks -keyalg RSA -keysize 2048 -validity 10000

export VERX_ANDROID_KEY=~/keys/tasks.keystore
export VERX_ANDROID_KEY_ALIAS=tasks
read -rs VERX_ANDROID_KEY_PASSWORD && export VERX_ANDROID_KEY_PASSWORD
verx pack -t android-arm64 -f aab --release
```

An `.aab` is for Google Play, an `.apk` can be installed directly. Verx refuses to make a release bundle with the debug key.

## Limits

- Only arm64. Blood has no target for x64 or 32-bit Android, so `android-x64` cannot be built.
- Your own native views (`u.own`) are not supported yet.
- No home screen widgets.

## Where to go next

- [Packaging](/docs/packaging) to build in CI.
- [Recipes for system features](/docs/recipes-system).