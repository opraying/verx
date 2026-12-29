---
title: Time field
group: Fields
order: 10
description: Enters a time by typing, or chooses one from a list.
symbol: ui_kit.time_field, ui_kit.time_picker_field
options: ui_kit.Hours, ui_kit.TimePicker, ui_kit.TimeList, ui_kit.Clock
related: date-picker, number-input, select
---
```blood play time_field_play hours=All|Twice
```

`.All` shows 24 hours, `.Twice` shows AM and PM. The value is a `Clock` in both cases.

## Choose from a list

`time_picker_field` offers times at a fixed distance. `closed` takes a named function for times that are not available. Here that is noon.

```blood live time_field_list
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowUp`, `ArrowDown` | Changes the focused part. In the list: moves to the next time. |
| `ArrowLeft`, `ArrowRight` | Moves between hours and minutes. |
| `0-9` | Types into the focused part. In the list, `930` jumps to 9:30. |
| `Enter`, `Space` | In the list: chooses the time. |
| `Escape` | Closes the list. |

## Platform differences

On a touch screen `time_field` offers lists for hours and minutes instead of typing. On a phone the list of `time_picker_field` comes up from the bottom of the screen.
