---
title: Form
group: Fields
order: 7
description: Validates several fields together and shows each error at the right moment.
symbol: ui_kit.Form
options: ui_kit.FormField, ui_kit.Labelled
related: input, password, select, checkbox, steps
---
```blood play form_play +required&steady
```

Press the button while the fields are empty. Both show an error, and the focus moves to the first of them.

`Form` holds what the user did, not the values. Between `begin` and `end` you declare each field with `f.field` and the button with `f.send`. `send` returns `true` only when every `wrong` is empty.

A field shows no error until the user has typed in it and left it, or has tried to send the form. After that the error stays as long as the value is wrong.

## Errors from a server

Some errors are known only after sending. Pass them to `Form.tell` with the value they belong to. The error disappears when the user changes that value.

```blood live form_server
```

Set `waits` on a field while a server checks it. The form is not sent before the answer is there.

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Enter` | In a field with `sends` (the default): sends the form. |
| `Tab` | Moves through the fields in the order you declare them. |

When the form cannot be sent, the focus moves to the first field with an error, and a screen reader says the error.

## Platform differences

None. The rules and the focus work the same on every system.
