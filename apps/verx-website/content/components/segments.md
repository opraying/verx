---
title: Segmented control
group: Choices
order: 4
description: Switches between a few options in one row.
symbol: ui_kit.segmented_named, ui_kit.segments_named
options: ui_kit.segmented_named, ui_kit.Choice
related: tabs, radios, toggles, button-group
---
```blood play segments_play icons_only&disabled&~move:Motion
```

The user can press an option or drag the mark to it.

## Words only

`segments_named` takes pairs of id and label. `quiet_segments` does the same with less weight, for a line that also shows other things.

```blood live segments_words
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves the focus to the chosen option. |
| `ArrowLeft`, `ArrowRight` | Chooses the previous or the next option. |
| `Home`, `End` | Chooses the first or the last. |

With `icons_only` the labels are still the accessible names.

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system.