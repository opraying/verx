# guest_complex: the full ui_demo feature set as a guest module

The second MVP example, companion to `guest_tasks`, which is no longer kept here. Same split —
all logic in a zero-import Wasm guest, hosts materialize `HostOp`s — but
now the whole `ui_demo` surface: scrolling pressable rows, context menus,
two menus, the Help popover, a global shortcut, and asynchronous saves.
The browser host and the Node host both run it; the Node script asserts
every step.

```sh
# from the root (needs wasm-ld 23, e.g. brew install lld@23)
BLOOD_WASM_LD=/opt/homebrew/opt/lld@23/bin/wasm-ld \
  blood build guest_complex --cdylib --target wasm32-unknown-unknown \
  -o probes/guest_complex/web/guest.wasm

python3 -m http.server 8767 --bind 127.0.0.1 --directory probes/guest_complex/web
# http://127.0.0.1:8767/

node probes/guest_complex/web/node-host.mjs probes/guest_complex/web/guest.wasm
# 10 PASS lines: seed, add+save, context menu, actions menu, popover,
# dismiss, chord clear, fetch+save
```

## ABI 2 over ABI 1

`guest_event` gains a second number (context-menu coordinates) and
`guest_deliver` gains a tag (1 fetched title, 2 saved count). Hosts read
`guest_abi_version()` and call the matching signature; the ABI 1 guest
(`guest_tasks`) still runs under the same host code. Event kinds:
1 press, 2 edit, 3 change-bool, 4 focus, 5 key, 6 chord, 7 dismiss on a
node, 8 change-str (menu choice), 9 context choice, 11 ask context menu
at (x, y), 12 tick (now ms), 13 dismiss topmost popover, 14 retired.

Commands are still text lines in the op stream: `!fetch <hex url>` and
`!save <hex titles, comma-joined>`. The browser host performs saves into
`localStorage` after a beat and answers with the saved count; the guest
never touches storage itself.

## What the complex example taught (that the simple one could not)

- **Menus are asynchronous host work.** The guest emits `Menu` /
  `ContextMenu` ops at the end of a commit and carries on; the host shows
  a menu and answers later with `ChangeStr` / `Custom("context", [id])`.
  That is exactly how the AppKit host behaves (`pop_up` runs its own
  loop after `apply` returns), so the Wasm boundary changes nothing
  about the contract — except the answer now travels as an event call.
  One host-side trap found the hard way: a backdrop that closes on
  `pointerdown` destroys the menu before the item's `click` fires;
  ignore pointerdowns that land inside the menu.
- **Popovers close in two steps.** `Window.dismiss()` (Escape path)
  makes the app drop the popover, the guest answers by *retiring* the
  node (`Retire` op), and the node is only destroyed after the host
  plays the exit and reports `HostEvent.Retired` back (kind 14 here).
  A host that ignores Retire leaks floating nodes forever, ticks or not.
- **Programmatic text clears must win over focus.** The materializer
  normally refuses to overwrite a focused input's value (it would fight
  the user's typing and jump the caret), but an authoritative empty
  value from the guest — the chord just cleared the draft — has to land.
  Empty wins; non-empty focused values are left at the DOM's.
- **RowButton is not a `<button>`.** `ui_demo` rows nest a Remove button
  inside a pressable row; materializing the row as a real `<button>`
  gives invalid nesting and native chrome. It becomes
  `div[role=button][tabindex=0]` in the DOM backend (SF Symbol icons
  likewise become text glyphs — iconography is host policy).
- **Float placement is guest-computed but host-clamped (not yet).**
  The Help popover currently overflows the bottom of the card in the
  browser host. Native hosts flip/clamp; the DOM host inherits the
  guest's frame as-is. Placement policy is host work still to do.

## Still open

Everything the simple README lists, plus: no `Custom(CANVAS)` drawing,
no smooth transitions (visuals snap; the retire round trip is timed at
a fixed 200 ms in the DOM backend), no multi-window ops, and the fake
guest-side text measurement from `guest_tasks` (same Recorder). The
Recorder/serialization code is copied from `guest_tasks` for now;
extracting a shared `guest_host` package is the obvious next step if a
third guest appears.
