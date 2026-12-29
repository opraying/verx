---
title: Steps
group: Navigation
order: 4
description: Shows how far the user is in a process.
symbol: ui_kit.steps
options: ui_kit.Steps, ui_kit.Step
related: form, progress, timeline, breadcrumb
---
```blood play steps_play upright&wrong&~move:Motion
```

`at` is the index of the current step. When it is past the last one, all steps are done. The user can press a finished step to go back.

## Only for showing

Set `goes_back: false` when there is no way back.

```blood live steps_details
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to the finished steps. |
| `ArrowLeft`, `ArrowRight` | Moves among them. With `upright` the keys are up and down. |
| `Enter`, `Space` | Goes back to the step. |

A screen reader says the new step when it changes.

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system.