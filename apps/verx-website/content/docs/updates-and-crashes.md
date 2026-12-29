---
title: Updates and crashes
category: Shipping
order: 3
description: New versions for apps that are out, and what is known when one of them stops.
---
## Two kinds of update

| | What is replaced | Where |
| --- | --- | --- |
| The guest | The part of the app that is WebAssembly | Wherever an app has a [guest](/docs/guests) |
| The whole app | The program itself | macOS and Windows, outside their stores |

Both are signed with a key of yours (Ed25519), and an app takes nothing else. The key never leaves the machine that signs; the app has only its public half.

```sh
verx key keys/notes.key                                 # once. Not into the repository
verx release --number 8 --key-file keys/notes.key       # builds, signs, writes dist/updates
```

Put the files on any server for static files, over https. There is no service of ours that you need.

## How a new version comes in

1. The app reads the announcement and checks the signature, the id, the version it needs and the number.
2. It loads the new version, checks its size and its hash, and puts it beside the old one. What runs is not touched.
3. At the next start the new one runs, on trial.
4. When its first page has come and it has lived for 20 seconds, it counts as good.
5. If it does not get there twice in a row, the version before it is taken again. No network is needed for that.

A number only goes up, so an old version cannot be put in the place of a newer one. To take something back, give out its old content under a higher number.

> [!IMPORTANT]
> The stores have rules on what an app may replace by itself. Read those of the store you use before you connect this.

## When it crashes

A small report is written by the dying program itself, and read at the next start. What becomes of it is the decision of the app: show it, ask, send it, throw it away. Nothing is sent by itself.

```blood
for r in crashes.left(folder) { if send(r.text) { r.forget() } }
let _ = crashes_apple.watch(folder)
```

In it are the version, the system and the model, how it died, the addresses of the thread, and the last twenty steps that the app has noted with `crashes.Crashes.step("opened settings")`. No memory, no number of the device, and nothing that a user wrote as long as you put nothing of theirs into a step.

Reports exist on macOS and on iPhone and iPad so far. They were tried on Macs and in the simulator.

## Names in place of addresses

```sh
verx symbolize report.txt -C apps/notes
```

A release has no names in it. `verx` keeps them in `.verx/symbols` when it builds. That folder is not in git: put away the symbols of every version that you give out, for without them its reports cannot be read.

## What cannot be reported

Some ends leave no time to write: the system stops an app that takes too much memory, starts too slowly or hangs, and the user can stop one too. The [guide in the repository](https://github.com/opraying/verx/blob/main/docs/CRASHES.md) lists them.
