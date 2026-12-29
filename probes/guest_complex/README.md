# guest_complex

The list of tasks of `probes/apple/ui_demo` as a guest: menus, a popover, a shortcut, a list that scrolls, and saving in the background.
It is measured, not used: `scripts/guest.py guests` compiles it, and `probes/guest_bench` and `apps/gallery/guest_trial` run it. It speaks a small
protocol of its own, older than the one of `guest/`, which apps use.

`guest_event` takes a node, a kind, two numbers and a text. The kinds: 1 press, 2 edit, 3 change-bool, 4 focus, 5 key, 6 chord, 7 dismiss on a node,
8 change-str (what was chosen in a menu), 9 what was chosen in a context menu, 11 ask for the context menu at (x, y), 12 tick (now in ms),
13 dismiss the topmost popover, 14 retired. `guest_deliver` takes a tag: 1 a title that was fetched, 2 how many were saved.
