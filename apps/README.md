# apps, e2e, probes

| folder | what is in it |
|---|---|
| `apps/` | apps that somebody opens and uses. The Gallery takes in all that shows a component or what a system can do; an app of its own, such as the Reader, is there to try what a real product needs |
| `e2e/` | programs that run by themselves and are right or wrong |
| `probes/` | what is there to be looked at or measured. What is alike goes into one probe with a page for each |

```
apps/NAME/
  verx.jsonc     one for all targets: name, id, the entry of each target, rights
  app/           what it shows and does, the same on every system
  assets/        pictures; verx gives them their names
  api/           what the app and its server both know: the services between them
  server/        what only the server knows. No entry of the app may lead to it: verx check
  host/          what the app gives its guests
  cmd/TARGET/    where a target begins, as little as possible: macos ios android linux windows guest pages server worker
```

What an app does not need is not there. A client has verx.jsonc, app and cmd. e2e/ and probes/ are laid out alike where they have several targets, and are one package otherwise.

- Only what is in cmd/ (and in host/) may lead to the bindings of a system.
- An app needs no other app, and nothing of e2e/ or probes/. What two of them use goes to core/, ui/ or guest/. e2e/ and probes/ may use apps.
- The name of a package is not that of its folder: scripts find it by the name it gives itself, see scripts/places.py.
- Each is named in workspace.blood, but for cmd/linux, cmd/windows and cmd/android, which compile only with the bindings of their system: scripts/linux_ui.py, scripts/windows.py and scripts/android.py find them.

`scripts/places.py check` says what does not keep to this, and what still has to move.
