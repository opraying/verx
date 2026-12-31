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

A guest reaches only the hosts that the host app names. Provide the list once, around the guest:

```blood
provide { http_apple.Forgetting, guest_hosts.Only(["api.example.com", "localhost:8080"]) } { run() }
```

- The list holds for requests, also for server-sent events, and for images from the web. Without a list, the host app does not compile. `[]` is no host at all, and `["*"]` is every host.
- Write a host as in an address, with the port if it is not the usual one. Plain `http` only goes to this computer, such as `localhost:8080` while you develop.
- Redirects are followed, and each step is checked. Do not put `http.Client.Redirects` around the client yourself: then only the first step is checked.
- A request to another host fails, and the message names the host and where to allow it.
- If you open the window yourself with `guest_ui.window` instead of `guest_shell.show`, set `w.scene.rights.picture_hosts` to `guest_hosts.Hosts.hosts()`.
- Web pages and films that a guest shows inside of the app are **not** held to the list. Guests have no WebSockets.
- In a browser there is no host app, so there is no list. The `Content-Security-Policy` of your page says where a guest may go: `connect-src` for requests, `img-src` for images.

## Pitfalls

- A guest is slower than native code where it is interpreted. Keep heavy work, such as decoding images, in a service of the host app.
- Every message and every changed part of the tree is copied. Avoid large values in messages.
- A database is shared between versions of a guest. The previous version must still be able to read it after a rollback.

## Where to go next

- [Updates and crash reports](/docs/updates-and-crashes).
- [The web](/docs/web).