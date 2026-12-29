---
title: Keyboard key
group: Display
order: 7
description: Shows a key or a shortcut as on a keyboard.
symbol: ui_kit.kbd, ui_kit.shortcut_keys
options: ui_kit.shortcut_keys, ui_kit.Shortcut
related: shortcut-recorder, command-palette, tooltip
---
```blood play kbd_play +second!
```

## A shortcut for every system

Write the shortcut once. `keycaps` returns the keys as the system of the user writes them.

```blood live kbd_shortcut
```

## Keyboard and accessibility

This only shows keys. To make a shortcut work, use `u.shortcut` or `command_keys`.

## Platform differences

`cmd` is shown as `⌘` on Apple systems and as `Ctrl` on the others.
