---
title: Code field
group: Fields
order: 5
description: One box per character for a short code from a message.
symbol: ui_kit.code_input
options: ui_kit.Code
related: input, password, form
---
```blood play code_input_play places!=Six|Four&letters
```

You can paste the whole code. Characters that do not belong in it, such as spaces, are left out.

## Check it when it is complete

The field has no submit event. Compare the length with `places`.

```blood live code_input_checked
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `0-9` | Fills the next box. |
| `Backspace` | Removes the last character. |

A screen reader sees one text field with the name in `label`, not six.

## Platform differences

None in behavior. On a touch screen the keyboard on the screen shows digits unless `letters` is set.
