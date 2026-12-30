---
title: Text field
group: Fields
order: 1
description: A field for one line of text, with icons, a clear button and states for checking.
symbol: ui_kit.input
options: ui_kit.Input, ui_kit.Labelled
related: text-area, password, number-input, form, combobox
---
```blood play input_play placeholder!='Project_name&size=Sm|*Md|Lg&icon&clearable&busy&valid&invalid&disabled&read_only&~control:Corners=0..24_px
```

The field does not keep its text. It returns the whole new text when the user changes it, and you pass that back in the next render.

## Label, hint and error

`labelled_field` puts a label above any field, and a hint or an error below it. Pass the same `label` to the field, and set `invalid` when there is an error.

```blood live input_labelled
```

## Search

`search` adds a magnifier and a clear button.

```blood live input_search
```

To wait until the user pauses before asking a server, pass the text to `ui_kit.rested`.

## Fixed text around it

`before` and `after` show text inside the field that is not part of the value. `most` limits the length.

```blood live input_parts
```

## Read-only

`read_only` is for text that people may need but cannot change here, such as an order number. It can still be selected and copied, `Tab` still stops at it, and it is not faint. Use `disabled` for a field that has no use at the moment.

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves the focus to the field. |
| `Escape` | Clears a field with `search` or `clearable`. |
| `Enter` | Not handled by the field. Read it with `u.key()` after it, or use a [form](/docs/components/form). |

Set `label` whenever no visible label names the field. When `most` is reached, a screen reader says so.

## Platform differences

On a touch screen the keyboard on the screen opens with the layout that `typing` asks for. It stays closed for a field with `read_only`. The clear button and the keys work the same on every system.

On Windows a password field with `read_only` is disabled, since its control cannot be only read.