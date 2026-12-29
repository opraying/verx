---
title: Components
category: Interface
order: 2
description: Buttons, fields, lists, menus and dialogs, and how one is put together from smaller parts.
---
[ui_kit](/api/ui_kit) has the components that most apps need. They look as the [theme](/docs/themes) says, can be used with the keyboard, are read aloud, and answer in the place where they are declared.

```blood whole
namespace settings

@derive(Eq)
pub struct Model { name: str = "", loud: bool = true, size: str = "m", asks: bool = false }
pub enum Msg { Name(str), Loud(bool), Size(str), Ask(bool), Reset }

const SIZES: [(str, str); 3] = [("s", "Small"), ("m", "Medium"), ("l", "Large")]

impl ui.Component<Msg, ()> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> {
        let msg: Option<Msg> = .None
        u.col("w-full max-w-[420px] p-6 gap-5") { mut u =>
            ui_kit.field(mut u, "Name", "As others see it", if m.name.len() > 20 { "At most 20 letters" } else { "" }) { mut u =>
                if ui_kit.input(mut u, m.name, ui_kit.Input { placeholder: "Ann" }) is .Some(text) { msg = .Some(.Name(text)) }
            }
            if ui_kit.segments(mut u, SIZES, m.size) is .Some(id) { msg = .Some(.Size(id)) }
            if ui_kit.checkbox(mut u, "Play sounds", m.loud) is .Some(on) { msg = .Some(.Loud(on)) }
            if ui_kit.button(mut u, ui_kit.Button { label: "Reset", kind: .Outline }) { msg = .Some(.Ask(true)) }
        }
        let q = ui_kit.Question { title: "Reset the settings?", detail: "This cannot be undone.", yes: "Reset" }
        if ui_kit.alert(mut u, m.asks, q) is .Some(sure) { msg = .Some(if sure { .Reset } else { .Ask(false) }) }
        msg
    }

    fn update(mut m: Model, move msg: Msg, mut _todo: ui_host.Todo<()>) {
        match move msg {
            .Name(text) => m.name = text
            .Loud(on) => m.loud = on
            .Size(id) => m.size = id
            .Ask(on) => m.asks = on
            .Reset => m = Model {}
        }
    }
}
```

## What there is

| Group | Components |
| --- | --- |
| Actions | `button`, `copy_button`, `hold_button`, `menu`, `context_menu`, `command_palette` |
| Fields | `input`, `password`, `text_area`, `code_input`, `date_picker`, `time_field`, `color_picker`, `Form` |
| Choices | `checkbox`, `switch`, `radios`, `segments`, `toggles`, `rating` |
| Lists | `long_list`, `long_grid`, `sortable`, `kanban`, `masonry`, `list_section` |
| Over the page | `dialog`, `alert`, `sheet`, `flyout`, `popover`, `tooltip`, `hover_card` |
| State | `progress`, `spinner`, `badge`, `callout`, `empty_state`, `skeleton_line` |

Larger ones are packages of their own, and an app that does not use them does not carry them: [ui_charts](/api/ui_charts), [ui_editor](/api/ui_editor), [ui_agent](/api/ui_agent), [ui_o11y](/api/ui_o11y) and others under *Large components* in the reference. The gallery shows all of them: `verx run -C apps/gallery`.

## An answer is not a change

A component never changes what you gave it. `checkbox` is given `on` and answers `Some(false)` when it was pressed; it shows the mark until the model says otherwise. If an answer is dropped, the framework notices: a control that said something while nothing changed is reported in `scene.problems`.

## Over a small window

What hangs beside a button on a large window comes up from below on a small one that is used with a finger. `date_picker`, `flyout` and the lists to choose from do this by themselves. On iPhone and Android the sheet is that of the system.

## Forms

`ui_kit.Form` knows what the user has touched, and nothing about what is wrong: that is worked out from the values each time, so a rule between two fields is never one step behind.

```blood
let f = m.form.begin()
f.field(mut u, ui_kit.FormField { name: "email", label: "Email", value: m.email.clone(), wrong: m.email_error() }) { mut u, wrong =>
    if ui_kit.input(mut u, m.email, ui_kit.Input { label: "Email", invalid: wrong }) is .Some(text) { … }
}
let sent = f.send(mut u, ui_kit.Button { label: "Create account" })
```

- A field says what is wrong once it was filled in and left, or when the form was to be sent. It stops the moment it is right.
- If something is wrong when the form is sent, the focus goes to the first such field.
- Return sends the form. On a keyboard on the screen it goes to the next field first.

## Your own

A component is a function that takes `mut u: ui.Ui`. There is nothing to register.

```blood whole
namespace stepper

/// A number with a button at each side. Answers with the new one.
pub fn stepper(mut u: ui.Ui, value: i64, label: str) -> Option<i64> {
    let got: Option<i64> = .None
    u.row("items-center gap-1 rounded-lg border border-line p-1") { mut u =>
        if ui_kit.small_button(mut u, "minus", "Less", false) { got = .Some(value - 1) }
        u.text("${value}", "min-w-10 text-center tabular-nums text-foreground")
        if ui_kit.small_button(mut u, "plus", "More", false) { got = .Some(value + 1) }
    }
    u.role("group")
    u.label(label)
    got
}
```

What is said after a node belongs to it: `u.role` and `u.label` here are those of the row.
