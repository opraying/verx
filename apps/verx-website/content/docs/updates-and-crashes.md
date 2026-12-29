---
title: Updates and crash reports
category: Shipping
order: 5
description: Ship new versions to installed apps, and find out why a release crashed.
---
An installed app can check your server for a new version, download it, and start it the next time. When it crashes, it writes a report that you can read with the names of your functions. Neither needs a service from us: you host the files, and you decide what happens to the reports.

## Choose what to update

| | What is replaced | Available on |
| --- | --- | --- |
| The whole app | The installed program | macOS and Windows, outside their stores |
| A guest | The part of the app that is WebAssembly | Every system, for apps with a [guest](/docs/guests) |

On other systems, publish a new version in the store or the package repository.

> [!IMPORTANT]
> App stores have rules about code that an app downloads. Read those of your store before you ship guest updates.

## Create a signing key

Updates are signed, and the app accepts nothing else. Create the key once:

```sh
verx key ~/keys/tasks.key
```

This writes the private key to the file and adds the public key to `updates.keys` beside your `verx.jsonc`. Commit `updates.keys`. Keep the private key outside the repository and make a backup: without it you cannot update the installed apps. To replace a key, `verx key NEW --key-file OLD` creates a new one that installed apps trust because the old one announced it.

## Update the whole app

**1. Name the public key and the address** in `verx.jsonc`:

```json
"app": { "updates": { "key": "…", "url": "https://example.org/tasks/tasks.release" } }
```

The key is the last line of `updates.keys`.

**2. Make a release.** Raise `app.version`, and pass a higher number than the last time:

```sh
verx release --app -t macos-arm64,macos-x64 --number 8 --key-file ~/keys/tasks.key --notes "Search is faster."
```

**3. Upload** the files from `dist/updates` to your server. Upload the packages first and the `.release` file last, because installed apps look at that one.

**4. In the app**, call [app_updates](/api/app_updates) at the start and at the end of `main`:

```blood
fn run_app(folder: str) -> u8 needs { app_updates.System, http.Client, std.sys.Clock, std.sys.Env, std.sys.Fs, std.tasks.Tasks } {
    // Before anything else: this program may have been started only to look after a new version.
    let now = app_updates.begin(folder)
    if now.leave is .Some(code) { return code }
    let restart = scope {
        let looks = fork { now.trial.serve(now.place, app_updates.ALIVE_MS) }
        let news = fork { now.place.follow(app_updates.Source {}, { _ => () }) }
        let restart = window(now)                 // your window; call now.trial.shown() when it is visible
        now.trial.leaves(now.place)
        std.tasks.Task.cancel(move looks)
        std.tasks.Task.cancel(move news)
        restart
    }
    // At the very end: everything is saved, and no window is open.
    if now.place.ready() is .Some(_) { let _ = try now.place.renew(restart) }
    0
}
```

`folder` is a folder that only the updater uses, such as `~/Library/Application Support/org.example.tasks/updates`. If you leave out `shown()`, every new version is taken back, because it seems not to work.

On a Mac, sign every release with the same Developer ID, since the app checks who signed the new version.

## Update a guest

The same key works. Put it under `guest.updates` instead, and leave out `--app`:

```sh
verx release --number 8 --key-file ~/keys/tasks.key
```

## What happens on the user's computer

1. The app reads the announcement and checks the signature, the app id, the number, and whether it is new enough for this version.
2. It downloads the new version beside the current one and checks its size and hash.
3. At the next start, the new version runs on trial.
4. When its first page has appeared and it has run for 20 seconds, it is accepted.
5. If that fails twice in a row, the previous version is used again. This needs no network.

A lower number is never accepted, so nobody can bring back an old version with a known problem. To withdraw a release, publish the old content under a higher number.

## Collect crash reports

Crash reports work on macOS and iOS. Call these once at the start, before the window opens:

```blood
for r in crashes.left(folder) { if send(r.text) { r.forget() } }
let _ = crashes_apple.watch(folder)
```

`send` is your own function. Verx never sends a report by itself. Ask the user, or show the report first, if your privacy policy requires it.

A report contains the version, the system and device model, the kind of crash, the stack, and the last 20 steps that you recorded:

```blood
crashes.Crashes.step("opened settings")
```

It contains no memory and no device identifier. Do not put anything the user wrote into a step.

## Read a report

```sh
verx symbolize report.txt -C app
```

Release builds contain no function names. `verx` saves them in `.verx/symbols` when it builds. **Archive this folder with every release**; it is not in git, and without it the reports show only addresses.

## Limits

- The implementation of the signature (Ed25519) has not been audited by a third party.
- A release is always for all users. There are no staged rollouts, and no updates that contain only the differences.
- An app in `Program Files` cannot update itself, since that needs administrator rights.
- When the system stops an app, for instance because it uses too much memory or does not respond, there is no report.
- Crash reports have been tested on Macs and in the iOS simulator, not on an iPhone.

## Where to go next

- [Packaging](/docs/packaging).
- [Debugging and developer tools](/docs/debugging) for crashes during development.