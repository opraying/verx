---
title: Native controls and your own
category: Interface
order: 7
description: A map, a PDF, a camera: put a view of the system among the others.
---
Boxes, text, motion and most controls are declared once and drawn the same way everywhere. Some things are better left to the system.

## What is native anyway

Text fields, scrolling, the menus and windows of the system, web pages (`u.web_page`) and films (`u.film`) are always those of the system. So are the bars and sheets on an iPhone, through [navigation](/docs/navigation).

## Controls of the system

`u.control` asks for a control of the system by its kind, in the place where one of `ui_kit` would be: its slider, its switch, its date picker. What is there differs from system to system.

## A view that Verx does not know

An app can bring one, without a change to the framework. It is in two packages.

The first knows no system. It has a name, what the control shows, and what it says:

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

The look is one value. When it is another than before, all of it is handed over and the control sees for itself what has changed.

The second package makes the view, for one system. It is a layer of `ui_craft.Craft`:

| Operation | What it does |
| --- | --- |
| `make` | A new view, for a first look |
| `update` | It has another look now |
| `measure` | How large it wants to be, where no class says so |
| `end` | It goes: take away delegates and observers |
| `is_harmless` | Whether an app that is not trusted may give this value. No, unless you say otherwise |

```blood
provide { ui_appkit.AppKit } { provide { gauge_apple.Gauge, ui_craft.Crafted } { … } }
```

The place, the corners, the motion and the scrolling belong to the box around it; the view need not know of them.

The whole of it for a PDF is in `ui/pdf` and `hosts/apple/pdf`, one control for Mac, iPhone and iPad. `e2e/own_controls` has one with a different view on each.

## Where it works

Views of your own work on macOS, on iPhone and iPad, and in browsers, where they are elements. On Linux, Windows and Android `u.has_own` is false so far. A name that nobody makes leaves an empty box and a line in `scene.problems`.

## Calling the system yourself

A package for one system can call all of it through the [bindings](/api/bindings), in Blood. Keep it in `cmd/` or in a package of its own, and give the app a service: then it has a stand-in for tests, and the other systems still compile.
