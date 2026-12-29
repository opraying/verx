---
title: Popover
group: Overlays
order: 7
description: A small panel beside a button, with any content.
symbol: ui_kit.popover, ui_kit.flyout
options: ui_kit.popover, ui_kit.Flyout, ui_host.Placement
related: menu, tooltip, hover-card, dialog
---
```blood play popover_play side:Side=Bottom|Top|Left|Right&align:Align=Start|Center|End
```

Declare the popover right after the button. If there is no room on the chosen side, it opens on the opposite one. In a browser it opens on whichever of the two has more room. The answer is `true` when the user presses outside or Escape.

## From the bottom on a phone

`flyout` is a popover that becomes a sheet on a small touch screen.

```blood live popover_flyout
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves into the panel. |
| `Escape` | Closes it. The focus returns to the button. |

The panel has the role `dialog`.

## Platform differences

`popover` is the same everywhere. `flyout` comes up from the bottom of the screen on a phone. Set `stays` to prevent that.
