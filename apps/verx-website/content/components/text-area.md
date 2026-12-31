---
title: Text area
group: Fields
order: 3
description: A field for several lines, with a label and a character count.
symbol: ui_kit.text_area
options: ui_kit.text_area
related: input, markdown, form
---
```blood play text_area_play rows=2..10@3&most:Letters_allowed=0..280@0/20
```

`rows` is the number of visible lines. A longer text scrolls. Pass 0 for `most` to leave out the count.

## Limit the length

`most` is the largest number of characters, as people count them. Of what is typed or pasted only as much is taken as fits, and a screen reader says so. A word that is still being composed is not cut.

```blood live text_area_send
```

## Read-only

With `read_only` the text can be selected and copied, but not changed. See [Text field](/docs/components/input).

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves the focus to the field, and out of it. |
| `Enter` | Starts a new line. |

The label above the field is also its accessible name.

## Platform differences

None. The kit draws this component itself, so it behaves the same on every system.