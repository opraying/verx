---
title: Empty state
group: Feedback
order: 3
description: Says why there is nothing here, and what to do about it.
symbol: ui_kit.empty_state
options: ui_kit.Empty
related: skeleton, callout, list
---
```blood play empty_state_play title!='No_messages&+icon&+detail&+action
```

The answer is `true` when the button was pressed.

## After a search

```blood live empty_state_search
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to the button, if there is one. |

The role is `status`, so a screen reader says the text when it appears.

## Platform differences

None. The kit draws this component itself, so it behaves the same on every system.