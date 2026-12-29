---
title: Command palette
group: Overlays
order: 3
description: Finds and runs any command of the app by typing.
symbol: ui_kit.command_of, ui_kit.command_palette, ui_kit.shortcut_sheet
options: ui_kit.Command, ui_kit.Commands
related: menu, combobox, shortcut-recorder, kbd
---
```blood play command_palette_play busy
```

The first letters of words are enough: "ct" finds "Change theme". A command with a `page` opens a second list, and a disabled one says `why`.

Your app keeps `recent`. `recent_commands` puts the last command first.

## One list for all shortcuts

The same commands can feed the palette, menus and shortcuts:

- `command_keys` makes their shortcuts work.
- `command_menu` turns some of them into menu rows.
- `shortcut_sheet` lists all shortcuts.

```blood live command_palette_sheet
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowUp`, `ArrowDown` | Moves among the commands. |
| `Home`, `End` | Moves to the first or the last. |
| `Enter` | Runs the command. |
| `Backspace` | In the empty field: back to the first list. |
| `Escape` | Back to the first list, then closes the palette. |

The palette has no shortcut of its own. Many apps use `Cmd+K`: `if u.shortcut("cmd+k") { … }`.

## Platform differences

`cmd` in a shortcut is `Cmd` on Apple systems and `Ctrl` on the others.
