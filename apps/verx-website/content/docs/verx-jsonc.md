---
title: verx.jsonc
category: Reference
order: 2
description: Every field of the file that describes your app.
---
`verx.jsonc` describes your app for every system. It is JSON with comments and trailing commas. Only `app` and `entry` are needed; everything else has a default.

```json
{
  "$schema": "https://github.com/opraying/verx-toolchain/releases/latest/download/verx.schema.json",
  "schema_version": 1,
  "app": { "name": "Tasks", "slug": "tasks", "id": "org.example.tasks", "version": "0.1.0" },
  "entry": { "macos": "cmd/macos", "ios": "cmd/ios" }
}
```

`verx check` finds mistakes in it, and with `$schema` your editor completes the names. Paths are relative to the file.

## app

| Field | Default | What it is |
| --- | --- | --- |
| `name` | | The name users see |
| `slug` | from `name` | The name of files and programs |
| `id` | | The app id, such as `org.example.tasks` |
| `version` | `"0.1.0"` | The version users see |
| `build_number` | `1` | A number that goes up with each upload to a store |
| `description` | | One sentence, for packages that show one |
| `publisher`, `copyright` | `""` | Shown in the properties of the app |
| `icon` | `""` | A PNG of 1024 × 1024 pixels |
| `resources` | | A folder with images and fonts that the code uses by name |
| `assets` | `[]` | Other files and folders to include |
| `channel` | `"direct"` | `"direct"` or `"store"` |
| `updates` | | `key` and `url` for [updates](/docs/updates-and-crashes) |

## entry

The folder of the package that starts the app, for each system: `macos`, `ios`, `android`, `linux`, `windows`, `server`, or `default` for those without one. `model` is `"native"`, or `"guest"` for an app with [guests](/docs/guests).

## capabilities

| Field | What it is |
| --- | --- |
| `allow` | What the app may use: `network.client`, `network.server`, `network.local`, `fs.user_selected`, `camera`, `microphone`, `recorder`, `screen_recording`, `photos`, `bluetooth`, `location`, `nfc`, `notifications`, `secrets`, `clipboard`, `speech`, `face_id` |
| `reasons` | For each of them, the sentence users see when the system asks for permission |

## apple

| Field | Default | What it is |
| --- | --- | --- |
| `team_id` | `""` | Your team. Verx compares it with the certificate |
| `signing` | `"adhoc"` | `"adhoc"`, `"auto"`, or the start of a certificate's name, such as `"Developer ID Application"` |
| `privacy` | | Additions to the privacy manifest |
| `groups` | `[]` | App groups shared with extensions |
| `extensions` | | Share extensions, each with `kind`, `name`, `class`, `accepts`, `macos`, `ios`, `entitlements`, `info_plist`, `mobileprovision` |

**`apple.macos`**

| Field | Default | What it is |
| --- | --- | --- |
| `min_os` | `"15.0"` | The oldest macOS |
| `formats` | `["app"]` | `app`, `dmg`, `pkg` |
| `category` | `""` | The App Store category |
| `hardened_runtime` | `true` | Required for notarization |
| `notarize` | `false` | No effect yet. See [macOS](/docs/macos) |
| `entitlements`, `info_plist` | | Additional entries |
| `info_plist_merge` | `""` | An XML file with additional entries |

**`apple.ios`**

| Field | Default | What it is |
| --- | --- | --- |
| `min_os` | `"18.0"` | The oldest iOS |
| `formats` | `["app"]` | `app`, `ipa` |
| `devices` | `["iphone", "ipad"]` | |
| `orientations` | `["portrait"]` | Also `portrait-upside-down`, `landscape-left`, `landscape-right` |
| `multiple_scenes` | `false` | Several windows on an iPad |
| `mobileprovision` | `""` | The provisioning profile |
| `entitlements`, `info_plist`, `info_plist_merge` | | As for macOS |

## android

| Field | Default | What it is |
| --- | --- | --- |
| `application_id` | `app.id` | If it has to differ from `app.id` |
| `min_sdk` | `28` | The oldest Android, as API level |
| `target_sdk` | `35` | |
| `formats` | `["apk"]` | `apk`, `aab` |
| `abis` | `["arm64-v8a"]` | Leave it as it is; others cannot be built yet |

## linux

| Field | Default | What it is |
| --- | --- | --- |
| `formats` | `["tar.gz", "deb"]` | `tar.gz`, `deb`, `rpm`, `appimage` |
| `maintainer` | | `Name <address>`. Required for `deb` and `rpm` |
| `categories` | `["Utility"]` | Where the app appears in the menu |
| `depends` | `[]` | Additional packages |
| `min_glibc` | `"2.28"` | The oldest C library |
| `startup_wm_class` | `""` | Connects the window with the icon |

## windows

| Field | Default | What it is |
| --- | --- | --- |
| `ui_backend` | `"win32"` | `"winui3"` includes the Windows App SDK. Apps with a window need it |
| `formats` | `["exe", "zip"]` | `exe`, `zip`, `msix` |
| `min_os` | `"10.0.19041"` | |
| `identity`, `publisher` | | For `msix`: the package name, and the subject of your certificate |
| `subsystem` | `"windows"` | `"console"` for a command line program |
| `dpi_awareness` | `"per-monitor-v2"` | |
| `winappsdk_mode` | `"self-contained"` | Whether the Windows App SDK is included |
| `winappsdk_profile` | `"ui"` | `"full"` includes all of it |

## server

| Field | What it is |
| --- | --- |
| `env` | Variables for `verx run` and `verx dev`. They are not packaged |
| `secrets` | Names of variables that the server needs. Never a value |
| `formats` | `["tar.gz"]`, or `program` |
| `assets` | Files that the server reads |
| `private` | Packages that must not get into an app |
| `hosts` | Entry files for Node, Bun and Cloudflare |

See [servers](/docs/servers).

## variant

Named variants, chosen with `--variant`. Each can have `id_suffix`, `name_suffix`, `version_suffix` and `channel`.

```json
"variant": { "beta": { "id_suffix": ".beta", "name_suffix": " Beta" } }
```

## guest

| Field | What it is |
| --- | --- |
| `modules` | File names and the packages they are built from |
| `services`, `window` | The services a guest may call: from any thread, or on the main thread |
| `needs` | Operations that a guest cannot work without |
| `updates` | `key` and `url` |
| `releases`, `check` | To find out whether a guest still fits earlier versions of the app |

See [guests](/docs/guests).