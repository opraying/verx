---
title: Checkbox
group: Choices
order: 1
description: A box with a label for a setting that is on or off, or for several choices at once.
symbol: ui_kit.checkbox, ui_kit.checkbox_over
options: ui_kit.checkbox, ui_kit.BoxSize, ui_kit.Much
related: switch, radios, toggles, form
---
```blood play checkbox_play label='Send_me_a_weekly_summary&box:Size=Sm|*Md|Lg&disabled&~primary:Color&~release:Motion
```

The answer is the new state. Pressing the label works too.

## Select all

`checkbox_over` stands for a group. It shows a line when only some of the group are checked.

```blood live checkbox_all
```

## When to use another component

Use a [Switch](/docs/components/switch) for a setting that takes effect at once. Use a checkbox in a form that is sent later.

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves the focus to the box. |
| `Space` | Checks or unchecks it. |

It has the role `checkbox`, and the label is its accessible name.

## Platform differences

None in behavior. The box takes the look of the design system you choose.