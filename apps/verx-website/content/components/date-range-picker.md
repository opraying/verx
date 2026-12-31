---
title: Date range picker
group: Fields
order: 9
description: Chooses a first and a last day, with shortcuts for common ranges.
symbol: ui_kit.date_range_picker, ui_kit.calendar_span
options: ui_kit.DateRange, ui_kit.Calendar, ui_kit.Span
related: date-picker, calendar, range-slider
---
```blood play date_range_picker_play +quick&invalid&disabled
```

The answer comes when both ends are chosen. The order does not matter: the earlier day is always `from`.

`quick` shows shortcuts such as the last seven days. They need `days.today`.

## Draw in the days

`date_range_picker_with` lets your app draw below the number of each day, such as the price of a night. It works as in a [calendar](/docs/components/calendar#draw-in-the-days).

## Always visible

`calendar_span` is the calendar without the button. Set `months: 2` for two months side by side.

```blood live date_range_picker_open
```

To show the range while it is being chosen, use `calendar_span_live`.

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowLeft`, `ArrowRight` | Moves by a day. |
| `ArrowUp`, `ArrowDown` | Moves by a week. |
| `PageUp`, `PageDown` | Moves by a month, with `Shift` by a year. |
| `Enter` | Sets one end, then the other. |
| `Escape` | Drops the first end. Pressed again, it closes the picker. |

After closing, the focus returns to the button.

## Platform differences

On a phone the picker comes up from the bottom of the screen with one month. In a wide window it shows two. In a narrow window on a computer, the shortcuts are below the calendar.
