---
title: Dialog
group: Overlays
order: 4
description: A window over the page for a short task.
symbol: ui_kit.dialog_of, ui_kit.dialog
options: ui_kit.Dialog, ui_kit.Behind, ui_kit.Answer
related: alert, sheet, popover, form
---
```blood play dialog_play title='Rename_project&behind=Dimmed|Blurred|Clear&+closes&~card:Corners=0..32_px&~enter:Motion
```

Your app keeps `open`. The dialog answers `.Close` for Escape, the close button or a press outside, and `.Submit` for Return in a field. It stays open until you change `open`.

If you turn off `closes`, put another button into the body. A touch screen has no Escape key.

## A wider dialog that scrolls

```blood live dialog_long
```

## When to use another component

To ask a yes or no question use an [Alert](/docs/components/alert). For something beside the page, such as filters, use a [Sheet](/docs/components/sheet).

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves inside the dialog only. |
| `Enter` | In a field: answers `.Submit`. |
| `Escape` | Answers `.Close`. |

The role is `dialog`. The title is its accessible name. After closing, the focus returns to where it was.

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system. For a file dialog or a message of the operating system see [Platform services](/docs/platform-services).