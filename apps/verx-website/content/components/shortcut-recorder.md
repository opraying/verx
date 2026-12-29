---
title: Shortcut recorder
group: Fields
order: 14
description: Lets the user record their own keyboard shortcut.
symbol: ui_kit.shortcut_recorder
options: ui_kit.ShortcutRecorder, ui_kit.Shortcut
related: kbd, command-palette, input
---
```blood play shortcut_recorder_play bare&+clears&disabled
```

Press the field and type a shortcut. A key without a modifier is refused unless `bare` is set.

## Avoid conflicts

List the shortcuts that are in use in `taken`. The recorder refuses them and says what they belong to. Try the shortcut for Copy here.

```blood live shortcut_recorder_taken
```

`Shortcut.chord` gives the text that `u.shortcut` and menus accept. `Shortcut.parse` reads it back.

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Enter`, `Space` | Starts recording. |
| `Escape` | Stops and keeps the old shortcut. |
| `Backspace`, `Delete` | Clears the shortcut. |
| `Tab` | Leaves the field. |

An error appears below the field, and a screen reader says it.

## Platform differences

Shortcuts appear as each system writes them: `⌘⇧P` on a Mac, `Ctrl+Shift+P` elsewhere. The stored text is the same.
