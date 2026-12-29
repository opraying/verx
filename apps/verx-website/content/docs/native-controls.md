---
title: Native controls
category: Interface
order: 7
description: Use controls of the system, and embed your own native views, such as a map or a PDF.
---
Verx draws most components itself, so that they look the same everywhere and follow your theme. For some things the system's own control is better: a date picker, a map, a PDF viewer. This page shows how to use built-in system controls and how to bring your own.

## What is already native

You do not have to do anything for these:

- Text fields and text areas, with autocorrection, input methods and the context menu
- Scrolling
- Navigation bars, sheets, menus and windows, through [navigation](/docs/navigation)
- Web pages (`u.web_page`) and video (`u.film`)

## Use a system control

The controls of `ui_kit` are drawn by Verx. `ui.Ui` itself has the plain controls of the platform, and they are used in the same way:

```blood whole
namespace volume

pub fn volume(mut u: ui.Ui, value: f64, muted: bool) -> (Option<f64>, Option<bool>) {
    let to = u.slider(value, 0.0, 1.0, "w-full")
    u.label("Volume")
    let mute = u.toggle(muted, "")
    u.label("Mute")
    (to, mute)
}
```

You get an `NSSlider` on a Mac, a `UISlider` on an iPhone and an `<input type="range">` in a browser. The others are `u.checkbox`, `u.segmented`, `u.menu`, `u.progress` and `u.input`. Controls that only one system has, such as the date picker of macOS, are in the packages [ui_macos](/api/ui_macos) and [ui_gnome](/api/ui_gnome).

## Embed your own native view

An app can add a view without changing the framework. It takes two packages.

**The first is independent of the system.** It has a name, the data that the view shows, and the events it sends:

```blood whole
namespace gauge

pub const KIND: ui_host.Own<Look, Said> = ui_host.Own.named("org.example.gauge")

@derive(Eq, crossing.Wire)
pub struct Look { pub level: f64, pub label: str = "" }

@derive(Eq, crossing.Wire)
pub enum Said { Turned(f64) }

/// Answers with the new level. Where nobody makes the control there is a slider of ours.
pub fn gauge(mut u: ui.Ui, level: f64) -> Option<f64> {
    if !u.has_own(KIND) { return u.slider(level, 0.0, 1.0, "w-full") }
    u.own(KIND, Look { level }, "w-full h-12")
    match u.own_said(KIND) { .Some(.Turned(to)) => .Some(to), .None => .None }
}
```

`Look` is one value. If it differs from the last one, the view gets all of it and applies what changed.

**The second creates the view on one system.** It implements `ui_craft.Craft` for it, with the [bindings](/api/bindings):

| Function | What it does |
| --- | --- |
| `make` | Creates the view for the first `Look` |
| `update` | Applies a new `Look` |
| `measure` | Returns the size it wants, if no class sets one |
| `end` | Removes delegates and observers |
| `is_harmless` | Whether a [guest](/docs/guests) may send this value. `false` unless you say otherwise |

The entry package of that system provides it:

```blood
provide { ui_appkit.AppKit } { provide { gauge_apple.Gauge, ui_craft.Crafted } { … } }
```

Position, corners, animation and scrolling are applied to the element around the view, so the view does not have to handle them.

There are two complete examples in the repository: a PDF viewer in `ui/pdf` and `hosts/apple/pdf`, and [`e2e/own_controls`](https://github.com/opraying/verx/tree/main/e2e/own_controls), with a different view on each system.

## Wrap a JavaScript widget

In a browser, your own control is an element that you create in TypeScript. This is the way to use an existing JavaScript library, such as a map. `scripts/web.py types` generates the TypeScript types from the `Look` and `Said` of the first package.

## Call a system API without a view

You can call any system API through the bindings, in Blood. Keep that code in `cmd/SYSTEM/` or in a package of its own, and hide it behind a service. The app then compiles everywhere, and tests provide a fake. See [platform services](/docs/platform-services).

## What differs between systems

| | Your own views (`u.own`) |
| --- | --- |
| macOS, iOS, web | Supported |
| Linux, Windows, Android | Not yet. `u.has_own` returns `false`, so show a fallback as in the example |

If you declare a control that nobody provides, its place stays empty and `scene.problems` has a line about it.

## Where to go next

- [Bindings](/api/bindings): what each system offers.
- [GPU](/docs/gpu), if you want to draw it yourself.