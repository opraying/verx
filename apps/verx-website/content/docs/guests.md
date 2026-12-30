---
title: Guests
category: Inside
order: 2
description: Run an app as WebAssembly inside a native app, to update it separately or to limit what it can do.
---
A **guest** is a Verx app compiled to WebAssembly that runs inside a native one, the **host app**. The host app provides the window, the controls and the platform services. The guest has the model and the view.

Most apps do not need this. Use it if you want to:

- **update without a new installation**: the guest is a file that can be [replaced](/docs/updates-and-crashes)
- **see changes without a restart**: with `verx dev`, a changed guest is swapped in and keeps its state
- **run code that you do not trust**: a guest can only call the services you give it
- **use one build in the browser and in native apps**

> [!NOTE]
> Guests work and are tested; `apps/reader` in the repository is built this way. Of all parts of Verx, this one changes most between versions.

## Write the guest

Your app package stays the same. A small package beside it exports two functions: which services it needs, and how it answers calls.

```blood
@export("guest_needs")
pub fn guest_needs() { provide { guest_side.Host } { guest_side.need([guest_ui.Pages.ops(), guest_http.Requests.ops()]) } }

@export("guest_call")
pub fn guest_call(n: u32) {
    provide { guest_side.Host } { provide { guest_side.ToHost } { provide { guest_ui.Pages.Far } {
        let call: guest_ui.Call = guest_side.told(n)
        guest_side.tell(guest_ui.serve<notes.Model, notes.Msg, notes.Act, notes.Work>(move call, { => notes.Model.start() }, { _act => .None }, { w => .Some(notes.work(w)) }))
    } } }
}
```

## Configure the host app

Set the entry model to `guest` in `verx.jsonc`, and list the module and the services it may use:

```json
"entry": { "model": "guest", "macos": "cmd/macos" },
"guest": {
  "modules": { "reader.wasm": "reader_guest" },
  "services": ["database.Database", "guest_http.Requests"],
  "window": ["device.Device", "outward.Outward"]
}
```

Services under `services` can be called from any thread, those under `window` only from the main thread. `verx` generates the code that connects both sides.

## How values cross

Guest and host do not share memory, so values are copied as bytes. `@derive(crossing.Wire)` writes and reads a type, and `@derive(crossing.Crosses)` on a service creates a version that calls the other side.

Each interface has a number that is calculated from its types. If a guest and a host app do not fit together, this is found when the guest is loaded, and the previous version is used.

## How a guest is executed

iOS does not allow an app to compile code at run time. There, an interpreter runs the guest: [guest_vm](/api/guest_vm), written for the code that the Blood compiler produces. In a browser, the browser runs the module, and no host app is needed.

## Limits you can set

The host app decides how much memory a guest may use, how long one call may take, and how much it may store. If a guest crashes, the host app continues and can start the previous version.

A guest that uses `guest_http.Requests` can reach every address that the host app can reach. To limit it, put `guest_http.Only` around the client of the system in the host app, and give the same list to the pictures:

```blood
const HOSTS: [str; 1] = ["api.example.com"]

// Around the guest. Redirects go outside of the list, so that every step is checked.
provide { http_apple.Forgetting } { provide { guest_http.Only(HOSTS.to_vec()) } { provide { http.Client.Redirects(http.RedirectConfig {}) } { run() } } }
// Where you set up its window:
w.scene.rights = ui_host.Rights { picture_hosts: HOSTS.to_vec() }
```

## Pitfalls

- A guest is slower than native code where it is interpreted. Keep heavy work, such as decoding images, in a service of the host app.
- Every message and every changed part of the tree is copied. Avoid large values in messages.
- A database is shared between versions of a guest. The previous version must still be able to read it after a rollback.

## Where to go next

- [Updates and crash reports](/docs/updates-and-crashes).
- [The web](/docs/web).
