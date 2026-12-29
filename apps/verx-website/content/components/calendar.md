---
title: Calendar
group: Display
order: 4
description: A month that is always visible, to choose a day from.
symbol: ui_kit.calendar
options: ui_kit.Calendar, ui_kit.Date
related: date-picker, date-range-picker, timeline
---
```blood play calendar_play monday&no_weekends&bare&~control:Corners=0..24_px&~primary:Color
```

Press the title to choose a month, and once more for the year. `bare` removes the frame, for a calendar inside a card.

## Limit the days

```blood live calendar_limits
```

For a range of days use `calendar_span`, see [Date range picker](/docs/components/date-range-picker).

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowLeft`, `ArrowRight` | Moves by a day. |
| `ArrowUp`, `ArrowDown` | Moves by a week. |
| `Home`, `End` | Moves to the start or the end of the week. |
| `PageUp`, `PageDown` | Moves by a month, with `Shift` by a year. |
| `Enter` | Chooses the day. |

The days are one tab stop with the role `grid`.

## Platform differences

None in behavior. The first day of the week is yours to set with `first`.