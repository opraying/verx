---
title: User menu
group: Navigation
order: 8
description: An avatar that opens a menu with the account, the theme and the way out.
symbol: ui_kit.user_menu
options: ui_kit.UserMenu, ui_kit.UserDid, ui_kit.Avatar
related: avatar, menu, toolbar
---
```blood play user_menu_play +themes&disabled
```

## In a title bar

```blood live user_menu_bar
```

Set `sign_out` to an empty text to leave out the last row.

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Enter`, `Space`, `ArrowDown` | Opens the menu. |
| `ArrowUp`, `ArrowDown` | Moves among the rows. |
| `ArrowLeft`, `ArrowRight` | In the row for the theme: chooses one. |
| `Escape` | Closes the menu. The focus returns to the button. |

The button is called "Account" and the name of the user. Change the first word in `label`.

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system.
