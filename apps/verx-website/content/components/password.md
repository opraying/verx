---
title: Password field
group: Fields
order: 2
description: A field that hides its text, with a button to show it.
symbol: ui_kit.password
options: ui_kit.password
related: input, code-input, form
---
```blood play password_play invalid!
```

## Choosing a new password

Set `fills: "new-password"` for a new password. A password manager then offers to create one instead of filling in the old one.

```blood live password_new
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves from the field to the button that shows the text. |
| `Enter`, `Space` | On that button: shows or hides the password. |

Pass a `label` if there are two password fields on the page, so that they can be told apart.

## Platform differences

Whether a password manager offers to fill the field depends on the system and the browser. `fills` is what they read.
