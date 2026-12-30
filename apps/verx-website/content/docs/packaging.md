---
title: Packaging
category: Shipping
order: 4
description: Describe your app in verx.jsonc, build packages for each system, and automate it in CI.
---
`verx pack` builds your app and makes the packages that users install, such as a `.dmg`, an `.apk` or a `.deb`. Everything it needs to know is in `verx.jsonc`:

```json
{
  "schema_version": 1,
  "app": { "name": "Tasks", "slug": "tasks", "id": "org.example.tasks", "version": "1.0.0", "build_number": 1, "icon": "icon.png" },
  "entry": { "macos": "cmd/macos", "ios": "cmd/ios", "linux": "cmd/linux", "windows": "cmd/windows", "android": "cmd/android" },
  "apple": { "macos": { "formats": ["dmg"] } }
}
```

```sh
verx check                                   # finds mistakes without building
verx pack -t macos-arm64 --release           # dist/macos-arm64/tasks-1.0.0-macos-arm64.dmg
```

## Targets and formats

| Target | Formats | Can be built on |
| --- | --- | --- |
| `macos-arm64`, `macos-x64` | `app`, `dmg`, `pkg` | macOS; Linux with Apple's SDKs |
| `ios-arm64`, `ios-sim-arm64` | `app`, `ipa` | macOS; Linux with Apple's SDKs |
| `android-arm64` | `apk`, `aab` | macOS, Linux, Windows |
| `windows-x64`, `windows-arm64` | `zip`, `msix`, `exe` | Windows; macOS and Linux with Microsoft's SDK |
| `linux-x64`, `linux-arm64` | `deb`, `rpm`, `appimage`, `tar.gz` | macOS, Linux, Windows |
| `web` | A folder of files | macOS, Linux, Windows. See [the web](/docs/web) |
| `server`, `server-linux-x64` and others | `tar.gz` | See [servers](/docs/servers) |

Several targets are separated with a comma: `-t macos-arm64,android-arm64`. `-f` chooses formats for one run. `verx doctor -t TARGET` lists what is missing on your computer.

## Set the version

| Field | What it is for |
| --- | --- |
| `app.version` | What users see, such as `1.2.0` |
| `app.build_number` | A number that goes up with every build you upload to a store |

## Set the icon

`app.icon` is a square PNG of at least 1024 × 1024 pixels. `verx` makes the sizes and formats for each system from it.

## Add files

Images, fonts, videos and sounds go into the folder that `app.resources` names, and the code uses them by name: see [project structure](/docs/project-structure#images). Other files that the app reads at run time are listed under `app.assets`.

## Sign your app

Without a certificate, packages are signed ad hoc or with a debug key, which is enough for testing. For a release:

| System | What you need | Described in |
| --- | --- | --- |
| macOS | Developer ID certificate, notarization | [macOS](/docs/macos) |
| iOS | Certificate and provisioning profile | [iOS and iPadOS](/docs/ios) |
| Android | A keystore | [Android](/docs/android) |
| Windows | A code signing certificate and `signtool` | [Windows](/docs/windows) |
| Linux | Nothing; a package repository signs its own index | [Linux](/docs/linux) |

Keep keys out of the repository. All of them are read from environment variables.

## Check the result

```sh
verx inspect dist/macos-arm64/tasks-1.0.0-macos-arm64.dmg
```

This shows the id, the version, the permissions, and who signed it. It works on every system, for the formats that [`verx inspect`](/docs/verx-commands#verx-inspect) lists; `.apk` and `.aab` are not among them yet.

## Make a beta that installs beside the release

```json
"variant": { "beta": { "id_suffix": ".beta", "name_suffix": " Beta", "version_suffix": "-beta" } }
```

```sh
verx pack --variant beta --release
```

## Build in CI

For GitHub Actions there is a ready workflow that builds each target on a suitable machine. Put this into `.github/workflows/release.yml`:

```yaml
name: release
on:
  push:
    tags: ["v*"]
  workflow_dispatch:
jobs:
  app:
    uses: opraying/verx-toolchain/.github/workflows/app.yml@v0.15.1
    permissions:
      contents: write
    with:
      targets: "macos-arm64,linux-x64,windows-x64"
      publish: true
    secrets: inherit
```

A tag such as `v1.0.0` builds everything and creates a release on GitHub. Started by hand, it only builds. Store signing keys as secrets under the names of the environment variables; files such as a keystore or a provisioning profile are stored in base64. For Android, add `accept-licenses: true` after you have read Google's license.

For other CI systems, install `verx` with the script from [getting started](/docs/getting-started) and call `verx pack`.

## Limits

- `verx pack -t web` does not prerender pages. See [the web](/docs/web).
- Verx does not upload to stores.
- There is no universal binary for macOS and no Flatpak.

## Where to go next

- [Updates and crashes](/docs/updates-and-crashes).
- [verx.jsonc reference](/docs/verx-jsonc) and [verx commands](/docs/verx-commands).