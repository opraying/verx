---
title: verx commands
category: Reference
order: 1
description: Every command of the verx tool, with its options and an example.
---
`verx` builds, runs and packages apps. This page lists all commands of version 0.13. `verx COMMAND --help` prints the same on your computer.

| Command | What it does |
| --- | --- |
| [`new`](/docs/verx-commands#verx-new) | Create an app |
| [`dev`](/docs/verx-commands#verx-dev) | Run the app, and rebuild it at each change |
| [`run`](/docs/verx-commands#verx-run) | Build the app and open it once |
| [`build`](/docs/verx-commands#verx-build) | Compile without packaging |
| [`pack`](/docs/verx-commands#verx-pack) | Build and make packages |
| [`check`](/docs/verx-commands#verx-check) | Look for mistakes in `verx.jsonc` |
| [`doctor`](/docs/verx-commands#verx-doctor) | Show which tools are installed and which are missing |
| [`sdk`](/docs/verx-commands#verx-sdk) | List or install SDKs |
| [`devices`](/docs/verx-commands#verx-devices) | List simulators and devices |
| [`inspect`](/docs/verx-commands#verx-inspect) | Show what is in a package |
| [`sign`](/docs/verx-commands#verx-sign) | Sign an existing app again |
| [`key`](/docs/verx-commands#verx-key), [`release`](/docs/verx-commands#verx-release) | Sign and publish updates |
| [`symbolize`](/docs/verx-commands#verx-symbolize) | Add function names to a crash report |
| [`assets`](/docs/verx-commands#verx-assets) | Export images and fonts |

## Common options

| Option | What it does |
| --- | --- |
| `-C`, `--project DIR` | The folder of the app. The default is the current one |
| `-m`, `--manifest FILE` | Another file instead of `verx.jsonc` |
| `--variant NAME` | Use a variant from `verx.jsonc` |
| `--json` | Print the result as JSON, for scripts |
| `--no-color` | No colors |
| `-h`, `--help` | Help for the command |

The first three apply to commands that work on an app.

**Targets** for `-t`: `macos-arm64`, `macos-x64`, `ios-arm64`, `ios-sim-arm64`, `android-arm64`, `linux-x64`, `linux-arm64`, `windows-x64`, `windows-arm64`, and for servers `server`, `server-linux-x64`, `server-linux-arm64`, `server-macos-arm64`, `server-node`, `server-bun`, `server-cloudflare`.

## verx new

Create an app. Outside a workspace, it becomes a Git repository of its own that contains the framework.

```sh
verx new notes --id org.example.notes
```

| Option | What it does |
| --- | --- |
| `--name NAME` | The display name. The default is the name of the folder |
| `--id ID` | The app id. The default is `com.example.` and the name |
| `--framework ADDRESS` | Take the framework from this Git address |
| `--framework-version TAG` | Use this tag or branch. The default is the newest release |

## verx dev

Run the app and rebuild it whenever a file changes. If the interface is a [guest](/docs/guests), the app stays open and keeps its state; otherwise it is reopened.

```sh
verx dev -t ios-sim-arm64
```

| Option | What it does |
| --- | --- |
| `-t`, `--target TARGET` | The system, or `web`. The default is this computer |
| `-d`, `--device ID` | A simulator or device, by name or id |
| `--release` | Optimize |
| `--once` | Build and open once, without waiting for changes |
| `--no-run` | Build, but do not open |
| `-- WORD…` | Arguments for the app |

## verx run

Build the app, open it and show its output.

```sh
verx run -t ios-arm64 -d "My iPhone"
```

Takes `-t`, `-d`, `--release` and arguments after `--`, like `dev`. With `--no-build` it opens what `verx pack -f app` made before (for Android `-f apk`).

## verx build

Compile for one or several targets.

```sh
verx build -t macos-arm64,linux-x64 --release
```

Options: `-t`, `--release`.

## verx pack

Build and make the packages listed in `verx.jsonc`. See [packaging](/docs/packaging).

```sh
verx pack -t macos-arm64 -f dmg --release
```

| Option | What it does |
| --- | --- |
| `-t`, `--target TARGETS` | One or several, separated by commas |
| `-f`, `--format FORMAT` | Only this format |
| `-o`, `--out DIR` | The output folder. The default is `dist` |
| `--for cloudflare` | With `-t web`: also write the files that Cloudflare reads |
| `--after URL` | With `-t web`: keep the files that open pages of the site at this address still need |
| `--release` | Optimize |
| `--no-timestamp` | Sign without Apple's time stamp. Such an app cannot be notarized |

## verx check

Look for mistakes in `verx.jsonc` and in the files it names, without building.

```sh
verx check --strict
```

`--strict` treats warnings as errors.

## verx doctor

Show what is missing on your computer, and how to get it.

```sh
verx doctor
verx doctor -t android-arm64    # for one target
verx doctor --all               # also what is installed
```

## verx sdk

List or install what other systems need.

```sh
verx sdk list
verx sdk install android --accept-license
```

| Name | What it installs |
| --- | --- |
| `android` | Android SDK and NDK |
| `linux` | The tools to build for Linux |
| `windows` | Microsoft's headers and libraries |
| `winappsdk` | The Windows App SDK, for WinUI |
| `appimage` | The runtime that an AppImage contains |
| `darwin` | Apple's SDKs, from a private repository of yours |

| Option | What it does |
| --- | --- |
| `--accept-license` | You have read the license and accept it |
| `--arch x64,arm64` | For Windows. The default is `x64` |
| `--package FILE` | For `winappsdk`: a package you have downloaded already |
| `--repository OWNER/NAME`, `--tag TAG` | For `darwin` |
| `-t TARGET` | With `list`: only what this target needs |

## verx devices

List this computer, simulators and attached devices.

## verx inspect

Show the id, version, permissions and signature of a package.

```sh
verx inspect dist/macos-arm64/Tasks.app
```

It reads `.app`, `.ipa`, `.dmg`, `.deb`, `.tar.gz`, a `.zip` for Windows, programs, `.wasm` guests and property lists. `--to-xml FILE` and `--to-binary FILE` convert a property list.

## verx sign

Sign an `.app` for macOS or iOS again.

```sh
verx sign dist/macos-arm64/Tasks.app --verify
```

| Option | What it does |
| --- | --- |
| `--verify` | Only check the signature |
| `--adhoc` | Sign without a certificate |
| `--entitlements FILE` | Use these entitlements. The default is to keep those of the app |
| `--hardened` | Turn on the hardened runtime |
| `--no-timestamp` | Sign without Apple's time stamp |

## verx key

Create a key that signs updates. The file must not exist, and must be outside every repository.

```sh
verx key ~/keys/notes.key
```

To replace a key, pass the current one with `--key-file FILE`, or with `--key-env NAME` from an environment variable.

## verx release

Build and sign an update. See [updates and crash reports](/docs/updates-and-crashes).

```sh
verx release --app -t macos-arm64,macos-x64 --number 8 --key-file ~/keys/notes.key
```

| Option | What it does |
| --- | --- |
| `--app` | Update the whole app instead of the guest |
| `-t`, `--target TARGETS` | With `--app`: the targets |
| `-n`, `--number NUMBER` | Required. Higher than that of every earlier release |
| `--key-file FILE`, `--key-env NAME` | The key |
| `--least VERSION` | The oldest app version that may install it |
| `--notes TEXT` | What is new, for your users |
| `-o`, `--out DIR` | The output folder. The default is `dist/updates` |
| `--no-timestamp` | As for `pack` |

## verx symbolize

Replace the addresses in a crash report with function names.

```sh
verx symbolize report.txt -C app
```

`-b FILE` names the `.dSYM` or the program with the names, if they are not in `.verx/symbols`.

## verx assets

Write the images and fonts of the app, with a list of them, into a folder. You need this only for builds that `verx` does not package itself.

```sh
verx assets -o build/assets
```

## Environment variables

| Variable | What it is for |
| --- | --- |
| `VERX_APPLE_SIGN_IDENTITY` | The certificate in your keychain, by name |
| `VERX_APPLE_CERT_PEM`, `VERX_APPLE_KEY_PEM` | Certificate and key as files |
| `VERX_APPLE_INSTALLER_CERT_PEM`, `VERX_APPLE_INSTALLER_KEY_PEM` | The same for a `.pkg` |
| `VERX_APPLE_MOBILEPROVISION` | The provisioning profile |
| `VERX_ANDROID_KEY`, `VERX_ANDROID_KEY_PASSWORD`, `VERX_ANDROID_KEY_ALIAS` | The Android keystore |
| `VERX_LINUX_SYSROOT` | A folder with the libraries of a Linux, instead of the installed tools |
| `VERX_SDK_DIR` | Where SDKs are stored |
| `VERX_VERSION`, `VERX_HOME`, `VERX_YES` | For the installer: which version, where, and without questions |