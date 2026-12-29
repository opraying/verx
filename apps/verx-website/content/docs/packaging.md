---
title: Packaging
category: Shipping
order: 2
description: One file describes the app, and verx makes what each system wants from it.
---
`verx.jsonc` says who the app is, where it starts on each system, and what is given out. This is that of a real app, shortened:

```json
{
  "schema_version": 1,
  "app": { "name": "Gallery", "slug": "gallery", "id": "dev.blood.gallery", "version": "0.1.0" },
  "entry": {
    "macos": "cmd/macos", "ios": "cmd/ios", "linux": "cmd/linux",
    "windows": "cmd/windows", "android": "cmd/android", "web": "cmd/guest"
  },
  "capabilities": { "reasons": { "location": "One page shows roughly where this device is." } },
  "linux": { "formats": ["tar.gz"] },
  "windows": { "formats": ["zip"] }
}
```

```sh
verx check -C apps/gallery                                    # mistakes in it, without building
verx pack  -C apps/gallery -t macos-arm64,ios-arm64 --release
verx inspect dist/macos-arm64/Gallery.app                     # who it is, who signed it, what it asks for
```

## Targets

| Target | What comes out |
| --- | --- |
| `macos-arm64`, `macos-x64` | `.app`, `.dmg` |
| `ios-arm64`, `ios-sim-arm64` | `.app`, `.ipa` |
| `android-arm64`, `android-x64` | `.apk`, `.aab` |
| `linux-x64`, `linux-arm64` | `.deb`, `.tar.gz` |
| `windows-x64`, `windows-arm64` | `.zip` |
| `wasm32` | The app for a browser |
| `server-…` | The [server](/docs/servers) of the app |

A Mac can build for all of them, once the SDKs are there. `verx doctor -t TARGET` says what one needs, and `verx sdk install` gets those for Windows and Android.

## Pictures

```json
"app": { "resources": "resources" }
```

`verx` gives each picture in that folder a name in the code: `u.asset(gallery_assets.harbour, "w-24")`. A name that is not there does not compile. Files with `@2x` and `@3x` belong to one picture, and the screen decides which is read.

## Signing

`verx sign` signs again, ad hoc or with the certificate that `VERX_APPLE_CERT_PEM` names. `--hardened` turns on what notarization asks for. `verx inspect` shows who signed an app and what it may do.

## Several of one app

`--variant beta` takes a variant that the file describes: an ending for the name, the id and the version. Both can be installed side by side.

## Phones

```sh
verx devices                       # simulators and what is attached
verx run -t ios-arm64 -d "Ann's iPhone"
verx run -t android-arm64
```
