---
title: Themes
category: Interface
order: 3
description: Choose a design system, change its colors, and support dark mode.
---
A theme defines how all components look: colors for light and dark mode, corners, fonts, shadows, animation curves, and the classes of each part of a component. An app chooses its theme in `themes`. One line is enough to begin:

```blood
fn themes(_m: Model, mut t: ui_host.Themes) { t.window(ui_kit.skin("default"), .None) }
```

## Choose a theme

`ui_kit.skin` takes one of these names:

| Name | Style |
| --- | --- |
| `default` | Verx's own |
| `shadcn` | shadcn/ui |
| `apple-hig` | macOS and iOS |
| `material3` | Material 3 |
| `winui3` | Windows 11 |
| `adwaita` | GNOME |
| `8bit`, `cartridge`, `tokyo90s` | Retro games and screens |

Components have no styles of their own, so the theme changes all of them:

```blood live skins
```

To follow the system the app runs on, choose by platform:

```blood whole
namespace follows

pub fn skin(on: platform.Platform) -> tailwind.DesignSystemSpec {
    ui_kit.skin(match on.os { .MacOs | .Ios => "apple-hig", .Android => "material3", .Windows => "winui3", .Linux => "adwaita", _ => "default" })
}
```

## Use your own colors

`extend` takes a theme and changes some of its tokens. Give each color for light and for dark mode:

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

A color is written as `0xRRGGBBAA`. Each token has a partner with `-foreground` for the text on it. Check that the contrast of the two is sufficient, at least 4.5 to 1 for normal text.

| Token | Used for |
| --- | --- |
| `background`, `foreground` | The window and its text |
| `card`, `popover`, `panel` | Surfaces above the window |
| `primary` | The main action, selection |
| `muted`, `muted-foreground` | Quiet surfaces, secondary text |
| `destructive` | Errors and dangerous actions |
| `line`, `ring` | Borders, focus rings |

A token becomes a set of classes: `bg-primary`, `text-primary`, `border-primary`, `ring-primary`. This also works for new names. Put `("brand", 0x…)` into both lists and write `bg-brand`.

> [!NOTE]
> The default theme, and those that imitate a system, use the accent color from the settings of the system. `following(.No)` turns this off for an app with a color of its own.

## Support dark mode

The second argument of `t.window` decides between light and dark. `.None` follows the system, `.Some(true)` is always dark.

If you use only named colors, there is nothing else to do. For the exceptions there is `dark:`, for instance `bg-white dark:bg-black`. [Recipes for appearance](/docs/recipes-appearance) has a switch that lets the user choose.

## Show two themes at once

`t.part("preview", other, .Some(true))` registers a second theme under a name. Everything inside `u.theme("preview", "…") { … }` uses it. This is useful for a preview in your settings, or a dark sidebar beside a light page.

## Keep corners concentric

`rounded-fit` on an inner element computes its corner radius from the outer one and the space between them. It stays right when the theme or the padding changes, so you do not have to tune two numbers.

## Go further for one platform

A theme changes colors and shapes. The packages under *Looks* in the reference, such as [ui_material](/api/ui_material) and [ui_macos](/api/ui_macos), contain components with the structure of one system, for instance the page headers of Material. They are drawn by Verx. For real system controls see [native controls](/docs/native-controls).

## Pitfalls

- **An app without `themes`** has no named colors, so `bg-primary` is unknown. `verx new` writes the function for you.
- **`bg-[#0F766E]` is the same in light and dark mode.** Prefer a token.
- **The theme is computed from the model.** You can change it with a message, and the whole window follows.

## Where to go next

- [Components](/docs/components) and how to vary them.
- [Recipes for appearance](/docs/recipes-appearance): dark mode, languages, right-to-left.
