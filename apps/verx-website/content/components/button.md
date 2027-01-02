---
title: Button
group: Actions
order: 1
description: Starts an action, with eight kinds, three sizes, icons and a loading state.
symbol: ui_kit.button
options: ui_kit.Button, ui_kit.Kind, ui_kit.Size
related: button-group, split-button, copy-button, hold-button, link
---
```blood play button_play label!='Save_changes&kind=Primary|Secondary|Outline|Ghost|Danger|Success|Warning|Info&size=Sm|*Md|Lg&icon&loading&disabled&~control:Corners=0..24_px&~primary:Color
```

`ui_kit.button` returns `true` in the render in which it was pressed. Turn that into a message, or change local state as the example does.

## Kinds

Use one `.Primary` button for the main action of a view and quieter kinds for the rest. `.Danger` is for actions that destroy something.

```blood live button_kinds
```

## Icons

`leading` and `trailing` take the name of an icon. With `size: .Icon` only the icon is visible, and `label` becomes the accessible name.

```blood live button_icons
```

## Opening a dialog

Set `opens_dialog: true` on a button that opens a dialog and does nothing else. In a browser, screen readers say so, and the dialog opens without a download the first time. Do not set it if the press also changes or sends data: the build of a divided web app presses such buttons.

## Loading

`loading` replaces the leading icon with a spinner and ignores presses. The button keeps its width. Set `busy` instead if it should stay pressable while something runs.

```blood live button_busy
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves the focus to the button. A disabled button is skipped. |
| `Enter`, `Space` | Presses it. |

While `loading` or `busy` is set, the accessible name includes the word in `working`, so a screen reader announces "Publish, publishing".

## Platform differences

The kit draws the button itself, so it looks the same on every system and follows the design system you choose. On a touch screen, icons are slightly larger. For the button of the operating system use [native controls](/docs/native-controls).
