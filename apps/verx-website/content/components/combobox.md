---
title: Combobox
group: Choices
order: 7
description: Finds one or several options by typing a part of the name.
symbol: ui_kit.combobox, ui_kit.combobox_many, ui_kit.combobox_remote
options: ui_kit.Select, ui_kit.MultiCombobox, ui_kit.RemoteCombobox
related: select, token-input, command-palette
---
```blood play combobox_play invalid&disabled
```

## Several choices

`combobox_many` shows each choice as a chip. `limit` sets how many can be chosen, and `creates` allows new entries.

```blood live combobox_several
```

`combobox_with` lets your app draw the rows, as `select_with` does in a [Select](/docs/components/select).

## Options from a server

`combobox_remote` asks your app for rows. It answers `.Asked(words)` when typing pauses. Fetch the rows, set `state` to `.Waiting` meanwhile, then pass them with `.Rows`.

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowDown`, `ArrowUp` | Moves in the list. |
| `Enter` | Chooses the option. |
| `Escape` | Closes the list. The focus stays in the field. |
| `Backspace` | In the empty field of `combobox_many`: removes the last chip. |
| `ArrowLeft`, `ArrowRight` | In the empty field of `combobox_many`: moves among the chips. |

The field has the role `combobox`.

## Platform differences

On a phone the field and the list come up together from the bottom of the screen, so that the keyboard does not cover them.
