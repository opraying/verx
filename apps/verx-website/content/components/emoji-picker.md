---
title: Emoji picker
group: Fields
order: 12
description: Finds an emoji by name or by group.
symbol: ui_kit.emoji_picker
options: ui_kit.emoji_picker
related: popover, comments, combobox
---
```blood play emoji_picker_play +recent!
```

`recent` fills the row at the bottom at first. After that the picker adds what the user chooses, for as long as it is on the page.

## In a popover

```blood live emoji_picker_button
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowDown` | Moves from the search field to the emojis. |
| `ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown` | Moves among the emojis. |
| `Home`, `End` | Moves to the first or the last. |
| `Enter` | Chooses. |

## Platform differences

The emojis are drawn with the font of the system, so they look different on each one.
