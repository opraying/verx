---
title: Dark mode and languages
category: Recipes
order: 3
description: Let the user choose light or dark, translate your app, format numbers and dates, and support right-to-left languages.
---
Short solutions for how an app looks and speaks.

Besides `ui`, `ui_host` and `ui_kit`, the examples use the package `formats`. Add it to the `deps` in `app/package.blood`, as [project structure](/docs/project-structure#add-a-dependency) shows. The test also needs `ui_steps` under `test_deps`.

## Let the user choose light or dark

By default, an app follows the system. To offer a choice, use `todo.tone`. You do not have to keep the current state in the model:

```blood whole
namespace tones

pub struct Model {}
pub enum Msg { Tone(ui_host.Tone) }

impl ui.Component<Msg, ()> for Model {
    fn view(_m: Model, mut u: ui.Ui) -> Option<Msg> {
        let chosen = u.menu("Appearance", [.Item("system", "Like the system"), .Item("light", "Light"), .Item("dark", "Dark")], "", "")
        match chosen {
            .Some("light") => .Some(.Tone(.Light))
            .Some("dark") => .Some(.Tone(.Dark))
            .Some(_) => .Some(.Tone(.System))
            .None => .None
        }
    }
    fn update(mut _m: Model, move msg: Msg, mut todo: ui_host.Todo<()>) { let Msg.Tone(t) = msg; todo.tone(t) }
    fn themes(_m: Model, mut t: ui_host.Themes) { t.window(ui_kit.skin("default"), .None) }
}
```

`.Other` switches to the one that is not shown now, for a single button. Show its icon with `dark:`, so that it is always right: `"dark:hidden"` on the moon and `"hidden dark:flex"` on the sun.

In a browser the choice is remembered, and the page is painted correctly from the first frame. In a native app it lasts until the app quits; save it with your settings and call `todo.tone` at the start.

## Use a different image in dark mode

```blood
u.asset(shop_assets.logo_dark, "hidden dark:flex")
u.asset(shop_assets.logo, "dark:hidden")
```

## Show images from the web

`ui_kit.image` takes a path or an address. It shows a placeholder if the image takes a while, and an icon if it cannot be loaded:

```blood
ui_kit.image(mut u, ui_kit.Image { picture: "https://example.com/boat.jpg", label: "The boat", class: "w-full h-40 rounded-lg" })
```

Give it a size with `class`. For full control, use `u.image` with an address, and `u.arrived()` to learn whether it was loaded.

In a browser, this is all. On macOS, iOS and iPadOS, start the loader next to the event loop. This is `cmd/macos/main.blood`:

```blood
namespace shop_macos

pub fn main() {
    provide { std.Unsafe, std.sys.Host, std.tasks.PoolTasks, ui_appkit.Kit, ui_pictures.Errands } {
        provide { ui_appkit.AppKit } {
            let app = ui.window(shop.start(), 480.0, 360.0, 2.0)
            scope {
                let pictures = fork { provide { http_apple.Forgetting } { ui_web_pictures.serve() } }
                ui_appkit.run(mut app, ui_host.Shell { title: shop.TITLE }) { _ => .None }
                std.tasks.Task.cancel(move pictures)
            }
        }
    }
}
```

Its `package.blood` needs `http_apple`, `ui_pictures` and `ui_web_pictures` with `allow_ffi: true` under `deps`. `http_apple` and `ui_web_pictures`, and the package itself, also need `caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler]`.

- Images are kept on the disk for as long as their server allows, and are then available offline. `ui_web_pictures.clear()` removes them.
- An image can have 32 MB at most.
- Images from the web do not load on Linux, Windows and Android yet.
- A [guest](/docs/guests) may only load images from the hosts in `Rights.picture_hosts`. By default, there are none. Browsers do not check this list.

## Translate your app

Texts are looked up by their English version. A text without a translation stays English, so an incomplete translation never shows a key.

```blood whole
namespace speaks

const GERMAN: [(str, str); 3] = [
    ("Settings", "Einstellungen")
    ("Delete", "Löschen")
    ("{0} of {1} selected", "{0} von {1} ausgewählt")
]

pub struct Model { language: str = "en", chosen: u64 = 2 }
pub enum Msg { Speak(str) }

impl ui.Component<Msg, ()> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> {
        u.heading(1, u.say("Settings"), "")
        u.text(u.say_with("{0} of {1} selected", ["${m.chosen}", "9"]), "")
        .None
    }
    fn update(mut m: Model, move msg: Msg, mut _todo: ui_host.Todo<()>) { let Msg.Speak(l) = msg; m.language = l.clone() }

    fn words(m: Model, mut w: ui.Words) {
        w.speak(m.language) { mut w => if m.language == "de" { w.learn(GERMAN) } }
    }
}

test "a text is said in the language of the app" {
    provide { ui_host.Platform.Fake } {
        let w = ui.window(Model { language: "de" }, 400.0, 300.0, 1.0)
        w.render()
        assert ui_steps.run(mut w, "steps 1\nsee heading \"Einstellungen\"") == ""
    }
}
```

- `{0}` and `{1}` stand for values, and a translation can put them in another order. Translate whole sentences, never parts that you join.
- The components of `ui_kit` use the same table for their own texts, such as "Close". `ui_kit.CHINESE` is a complete translation; for other languages, learn the texts you need.
- `formats.Formats.languages()` returns the languages the user prefers, in order.

## Format numbers, dates and money

Decimal separators, currencies and the order of a date depend on the region, not only on the language. The service [formats](/api/formats) uses the data of the system:

```blood whole
namespace prices

pub fn line(name: str, amount: f64, bought: std.time.Timestamp) -> str needs { formats.Formats } {
    let day = formats.Formats.date(bought, "", formats.When { day: .Long })
    "$name, ${formats.Formats.number(amount, "", formats.Digits {})}, $day"
}

pub fn sorted(names: [str]) -> Vec<str> needs { formats.Formats } {
    let out = names.to_vec()
    formats.sort(mut out, "", formats.Order {})
    out
}

test "in tests nothing depends on the computer" {
    provide { formats.Formats.Plain } { assert sorted(["b", "a"]) == ["a", "b"] }
}
```

An empty region (`""`) means that of the user. Sorting names is part of it, because "ä" has a different place in German and in Swedish.

## Support right-to-left languages

Two steps mirror the whole layout for Arabic, Hebrew or Persian:

**1. Say it in `themes`:**

```blood
fn themes(m: Model, mut t: ui_host.Themes) {
    t.window(ui_kit.skin("default"), .None)
    t.rtl(m.language == "ar" || m.language == "he" || m.language == "fa")
}
```

**2. Use classes for start and end instead of left and right:**

| Instead of | Write |
| --- | --- |
| `pl-4`, `pr-4` | `ps-4`, `pe-4` |
| `ml-2`, `mr-2` | `ms-2`, `me-2` |
| `left-0`, `right-0` | `start-0`, `end-0` |
| `text-left`, `text-right` | `text-start`, `text-end` |
| `border-l` | `border-s` |

Rows, popovers, sliders and page transitions follow by themselves. For what no class can mirror, such as a drawing, ask `u.is_rtl()`. Phone numbers, times and code stay left-to-right: put them into an element with `[direction:ltr]`.

## Respect more settings of the user

- **Accent color**: the default theme takes it from the system. [Themes](/docs/themes) says how to turn that off.
- **Reduce motion**: handled for you. See [motion](/docs/motion).
- **More contrast**: handled by the themes. `t.is_strong()` in `themes` tells you, if you have a design of your own.