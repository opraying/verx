---
title: Date picker
group: Fields
order: 8
description: Chooses a day from a calendar, or lets the user type it.
symbol: ui_kit.date_picker, ui_kit.date_field, ui_kit.date_time_picker
options: ui_kit.Calendar, ui_kit.DateField, ui_kit.DateTimePicker, ui_kit.Date
related: date-range-picker, time-field, calendar, form
---
```blood play date_picker_play monday&no_weekends
```

The kit does not read the clock. Pass `today` yourself, and it is marked in the calendar.

`closed` takes a named function that says which days cannot be chosen. `earliest` and `latest` limit the range.

## Type a date

`date_field` is faster for a date far away, such as a date of birth. `pattern` sets the order of day, month and year.

```blood live date_picker_typed
```

## Day and time together

```blood live date_picker_with_time
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowLeft`, `ArrowRight` | Moves by a day. |
| `ArrowUp`, `ArrowDown` | Moves by a week. In `date_field`: changes the focused part. |
| `Home`, `End` | Moves to the start or the end of the week. |
| `PageUp`, `PageDown` | Moves by a month, with `Shift` by a year. |
| `Enter` | Chooses the day. |
| `Alt+ArrowDown` | In `date_field`: opens the calendar. |
| `Escape` | Closes the calendar. |

Days that cannot be chosen are announced as not available, and the arrow keys skip them.

## Platform differences

On a phone the calendar comes up from the bottom of the screen. Everywhere else it opens below the button.
