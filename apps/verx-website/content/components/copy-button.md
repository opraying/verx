---
title: Copy button
group: Actions
order: 4
description: A button that shows a check mark for a moment after it copied something.
symbol: ui_kit.copy_button
options: ui_kit.copy_button, ui_kit.Button
related: button, code-editor, toast
---
```blood play copy_button_play kind=Primary|*Outline|Ghost&size=Sm|*Md|Lg
```

The button only reports the press and shows the check mark. Your app does the copying, in `update`:

```blood
.Copy(text) => todo.copy_text(text)
```

## Beside a text

```blood live copy_button_field
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves the focus to the button. |
| `Enter`, `Space` | Copies. |

The check mark is visual only. If the copy matters, also declare `u.announces("Copied")` so that a screen reader says it.

## Platform differences

`todo.copy_text` uses the clipboard of the system it runs on. A second argument is the same as HTML: [an example with Markdown](/docs/platform-services). The button looks the same everywhere.
