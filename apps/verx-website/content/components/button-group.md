---
title: Button group
group: Actions
order: 2
description: Joins related actions into one bar without gaps.
symbol: ui_kit.button_group
options: ui_kit.button_group, ui_kit.Button
related: button, segments, toggles, toolbar
---
```blood play button_group_play size=Sm|*Md|Lg&upright!&~control:Corners=0..24_px
```

The answer is the index of the button that was pressed. The first text names the group for a screen reader.

## Icons only

With `size: .Icon` each label becomes the accessible name of its button.

```blood live button_group_icons
```

## When to use another component

A button group is for actions. To choose one of several values use [Segmented control](/docs/components/segments). For settings that are on or off use [Toggle buttons](/docs/components/toggles).

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to the next button of the group. |
| `Enter`, `Space` | Presses the focused button. |

The buttons are in an element with the role `group` and the name you pass.

## Platform differences

None. The kit draws this component itself, so it behaves the same on every system.