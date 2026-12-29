---
title: Hold button
group: Actions
order: 5
description: A button that must be held until it fills, for actions that cannot be undone.
symbol: ui_kit.hold_button
options: ui_kit.Hold, ui_kit.Button
related: button, alert, dialog
---
```blood play hold_button_play kind=Primary|Outline|*Danger&size=Sm|*Md|Lg&takes:Hold_for=400..4000@1200/100_ms
```

`ui_kit.hold_button` returns `true` once, when the button is full. If the user lets go earlier it empties again and shows the `hint`.

## Change the duration

`takes` is in milliseconds. The default is 1200.

```blood live hold_button_long
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Enter`, `Space` | Asks for a second press, with the text in `again`. The second press runs the action. |

A screen reader or a key cannot hold a button. That is why the first press only asks, and the second one counts.

## Platform differences

None. The kit draws this component itself, so it behaves the same on every system.