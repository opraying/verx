---
title: Themes and skins
category: Interface
order: 3
description: Nine looks to begin with, and your own colors, corners, type and motion on top.
---
How the components look is a value: colors for the light and the dark, corners, type, shadows, curves, and the classes that each part of a component has. It is called a design system, and an app says which one it has in `themes`.

```blood whole
namespace themed

pub fn look() -> tailwind.DesignSystemSpec {
    ui_kit.skin("default").following(.No).extend("mine", [], |mut t: tailwind.DesignTokens| -> () {
        tailwind.put_all(mut t.light, [("primary", 0x0F766EFFu32), ("primary-foreground", 0xFFFFFFFFu32)])
        tailwind.put_all(mut t.dark, [("primary", 0x14B8A6FFu32), ("primary-foreground", 0x042F2EFFu32)])
    })
}

pub struct Model { dark: Option<bool> = .None }

impl ui.Component<(), ()> for Model {
    fn view(_m: Model, mut u: ui.Ui) -> Option<()> {
        u.col("p-6 bg-background") { mut u => u.text("Mine", "text-primary") }
        .None
    }
    fn update(mut _m: Model, move _msg: (), mut _todo: ui_host.Todo<()>) {}
    fn themes(m: Model, mut t: ui_host.Themes) { t.window(look(), m.dark) }
}
```

The second word of `t.window` is whether it is dark; `.None` leaves it to the system.

## The skins

`ui_kit.skin` takes one of these names. They change every component, since a component has no look of its own.

| Name | Like |
| --- | --- |
| `default` | Ours |
| `shadcn` | shadcn/ui |
| `apple-hig` | macOS and iOS |
| `material3` | Material 3 |
| `winui3` | Windows 11 |
| `adwaita` | GNOME |
| `8bit`, `cartridge`, `tokyo90s` | Games and screens of long ago |

```blood live skins
```

Those that look like a system, and the default one, take the accent color that the user has chosen in the settings of the system. `following(.No)` turns that off, for an app with a color of its own.

## Tokens

A name such as `primary` becomes a set of classes: `bg-primary`, `text-primary`, `border-primary`, `ring-primary`. A name of your own does too: put `("brand", 0x…)` into both colors and write `bg-brand`.

## Two at once

`t.part("preview", other, .Some(true))` gives a second theme a name, and what is in `u.theme("preview", "…")` is drawn with it. A window can show a light and a dark side at the same time.

## What follows from what

Much of what looks careless comes from values that belong together and are written apart. `rounded-fit` is the corner that fits into the corner around it: the outer one less the gap. If the skin or the padding changes, it changes too.

## The look of each system

The packages under *Looks* go further than colors: [ui_material](/api/ui_material), [ui_macos](/api/ui_macos) and the others have the controls and the page headers of one system, for an app that wants to look at home there. They are drawn by Verx. For the real controls of the system see [native controls](/docs/native-controls).
