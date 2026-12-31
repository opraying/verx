---
title: Emoji picker
group: Fields
order: 12
description: Finds an emoji by name or by group.
symbol: ui_kit.emoji_picker
options: ui_kit.emoji_picker, ui_kit.EmojiChoice
related: popover, comments, combobox
---
```blood play emoji_picker_play +recent!
```

`recent` fills the row at the bottom at first. After that the picker adds what the user chooses, for as long as it is on the page.

## Skin tones

A right click or a long press on an emoji that shows skin offers its skin tones. The picker shows the chosen tone from then on.

`emoji_picker_toned` starts with a tone and returns the one that was chosen, so that your app can keep it. It also returns the emoji without its tone, as `base`: use that for recent emoji and to count reactions. `emoji_base` and `emoji_toned` do the same for any emoji.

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
| `Alt` with `ArrowDown`, or the Menu key | Offers the skin tones. |

## Platform differences

The emojis are drawn with the font of the system, so they look different on each one. An older system may show some of the skin tones as a separate square.
