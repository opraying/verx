---
title: Using components
category: Interface
order: 2
description: Put ready-made components into a view, handle what the user does, and write your own.
---
A component is a function that you call in your view. The package [ui_kit](/api/ui_kit) has more than eighty of them, from buttons to tables. [Components](/docs/components) shows each one with a live example and all its options. Change the values in the panel beside the example, and the code below it follows. You can [add such a panel to your own app](/docs/tuning).

This is a small settings page with a text field, a choice, a checkbox and a question:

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

## Handle what the user does

A component returns what the user wants, in the place where you call it. `ui_kit.button` returns `true` when it was pressed. `ui_kit.input` returns `.Some(text)` with the new text.

A component never changes the value you pass. `checkbox` gets `on` and returns `.Some(false)` when the user unchecks it. The mark stays until your model has the new value and you pass that in the next render.

If you ignore an answer, the control seems to do nothing. The framework reports this in `scene.problems` in a test and in the console of a browser.

## Keep small state in the view

Whether a menu is open rarely matters to the rest of the app. Keep such state next to the component with `u.with_state`. Most examples on the component pages do this.

## Build a form

`ui_kit.Form` remembers which fields the user has touched, and shows each error at the right time. You compute what is wrong from the values, so a rule about two fields is always up to date. See [Form](/docs/components/form).

## Write your own component

A component of your own is a function with `mut u: ui.Ui` as its first parameter. There is nothing to register.

```blood live stepper
```

A call such as `u.role` or `u.label` applies to the element declared just before it. Here that is the row.

## Differences between systems

| Component | In a large window | On a phone |
| --- | --- | --- |
| [Select](/docs/components/select), [Date picker](/docs/components/date-picker), `flyout` | Opens beside the control | Comes up from the bottom of the screen |
| [Tooltip](/docs/components/tooltip) | Appears when the pointer rests | Does not appear with a finger |
| [Sheet](/docs/components/sheet) | Closes with a button or `Escape` | Can also be pushed out with a finger |

## Large components

Charts, the code editor, the terminal and the parts for agents have packages of their own. An app that does not use them does not contain them. Add the package to the `deps` in your `package.blood` before you use it.

## Where next

- [Components](/docs/components): every component with a live example.
- [Themes](/docs/themes): change the look of all components at once.
- [Layout and classes](/docs/layout): arrange them on the page.
