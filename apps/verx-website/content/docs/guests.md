---
title: Guests
category: Inside
order: 1
description: An app as WebAssembly inside another app: replaced while it is out, and allowed only what you give it.
---
A guest is an app compiled to WebAssembly that runs inside a native one. The window, the controls and the services are those of the host; the model and the view are the guest's.

> [!NOTE]
> This works and is tested, and the reader in `apps/reader` is built this way. It is still the part of Verx that changes most.

## What it is good for

- **Updates without a new release.** The guest is a file that can be [replaced](/docs/updates-and-crashes).
- **Code that you do not trust.** A guest can do nothing but what its host provides.
- **One app for the browser and for native systems.** In a browser the same module runs without a host of its own.

## The guest

It has no `main`. It says which services it needs, and answers calls.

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

The app itself, `notes` here, does not know that it is one.

## What crosses

Values go over as bytes. `@derive(crossing.Wire)` on a type writes and reads them, and a service with `@derive(crossing.Crosses)` gets a layer `Far` that asks the other side. Each has a number made from its types, so a host and a guest that do not fit are found out at the start and not in the middle.

In `verx.jsonc` the host lists what it gives:

```json
"guest": {
  "modules": { "reader.wasm": "reader_guest" },
  "services": ["database.Database", "guest_http.Requests"],
  "window": ["device.Device", "outward.Outward"]
}
```

`verx` writes the code for both sides from that.

## Who runs it

Where an app may not make code at run time, as on an iPhone, an interpreter runs the guest. [guest_vm](/api/guest_vm) is our own, written for the code that Blood makes. Its inner loop is generated twice from one table, in C for speed and in Blood for everything else, and a test runs both side by side and compares every byte of memory.

## Limits

A host says how much a guest may have: memory, the time of one call, how much it may keep. A guest that stops takes nothing with it but itself; the host goes on, and can start the version before.

## In the page of a browser

There the module is the app, and the host is a small piece of TypeScript that owns the elements. [The web](/docs/web) is about that.
