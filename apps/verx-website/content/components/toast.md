---
title: Toast
group: Feedback
order: 1
description: A short message that goes away by itself.
symbol: ui_kit.toaster, ui_kit.Toast
options: ui_kit.Toast, ui_kit.Toaster, ui_kit.Spot
related: callout, notice-center, alert
---
```blood play toast_play title!='Changes_saved&tone!=Success|Accent|Neutral|Info|Warning|Danger&spot:Place=BottomEnd|Bottom|Top|TopEnd&+action&body&stays:Stays_for=1000..10000@4000/500_ms&~panel:Corners=0..32_px&~enter:Motion
```

Keep one `Toaster` in your state and declare `toaster` once, at the end of the view. Call `show` from anywhere. The answer is the id of the message whose action was pressed.

## Update a message

A toast with the same `id` replaces the old one. `stays: 0` keeps it until it is closed.

```blood live toast_progress
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to the action and the close button. |
| `Enter`, `Space` | Presses it. |

A screen reader says a new message. The time stops while the pointer is on the messages.

## Platform differences

These messages appear inside your window. For a notification of the operating system see [Platform services](/docs/platform-services).