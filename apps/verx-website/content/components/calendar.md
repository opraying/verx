---
title: Calendar
group: Display
order: 4
description: A month that is always visible, to choose a day from.
symbol: ui_kit.calendar
options: ui_kit.Calendar, ui_kit.CalendarDay, ui_kit.Date
related: date-picker, date-range-picker, timeline
---
```blood play calendar_play monday&no_weekends&bare&~control:Corners=0..24_px&~primary:Color
```

Press the title to choose a month, and once more for the year. `bare` removes the frame, for a calendar inside a card.

## Limit the days

```blood live calendar_limits
```

For a range of days use `calendar_span`, see [Date range picker](/docs/components/date-range-picker).

## Draw in the days

`calendar_with` lets your app draw below the number of each day, such as a price, dots or the date of another calendar.

```blood live calendar_prices
```

What your function returns is read by screen readers after the date: "May 14, 2027, 38 euros". Return `""` if there is nothing to say. What you draw is not read by itself.

- `d.ink` is a text color that can be read on the chosen day too.
- Give small text a size such as `text-[min(0.6875rem,14px)]`. It grows with the text size that the user chose, up to 14 px, so that it still fits in a day.
- `day_height` sets the height of a day. The calendar is as wide as the box around it.
- `calendar_span_with` does the same for a range of days.
- `date_picker_with`, `date_field_with`, `date_range_picker_with` and `date_time_picker_with` do it in the calendar that they open.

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