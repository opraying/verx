---
title: Switch
group: Choices
order: 2
description: Turns a setting on or off at once.
symbol: ui_kit.switch
options: ui_kit.switch, ui_kit.BoxSize
related: checkbox, toggles, list
---
```blood play switch_play box:Size=Sm|*Md|Lg&disabled&~primary:Color&~move:Motion
```

The user can press the switch or drag its thumb. The label you pass is the accessible name only. Write the visible text beside it yourself.

## In a list of settings

```blood live switch_settings
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves the focus to the switch. |
| `Space`, `Enter` | Turns it on or off. |

It has the role `switch`.

## Platform differences

None in behavior. The size and the shape of the thumb follow the design system you choose.