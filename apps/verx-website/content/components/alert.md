---
title: Alert
group: Overlays
order: 5
description: Asks a question that must be answered before going on.
symbol: ui_kit.alert
options: ui_kit.Question
related: dialog, hold-button, toast
---
```blood play alert_play title!='Delete_this_album?&yes!='Delete&+grave&~enter:Motion
```

The answer is `true` for yes and `false` for no. With `grave` the button is red and `Enter` does not confirm.

## Two real choices

Name the buttons after what they do, not "Yes" and "No".

```blood live alert_answer
```

An action that can be undone needs no question. Do it, and offer Undo in a [Toast](/docs/components/toast).

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves between the buttons. |
| `Escape` | Answers no. |
| `Enter` | Presses the focused button. |

A press outside does nothing, so the question cannot be closed by accident.

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system.