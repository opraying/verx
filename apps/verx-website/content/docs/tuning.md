---
title: Tune a running app
category: Interface
order: 10
description: Change sizes, colors, texts and motion with a panel while the app runs, then copy the best values into your code.
---
Finding the right corner radius or the right spring takes many tries. With *dials*, your app shows a panel with a slider, a color field or a curve for each value, and the interface follows while you drag. When you like the result, you copy the values into your code.

Every page under [Components](/docs/components) has such a panel beside its first example.

## Name the values

Put the values into a struct, with the current ones as defaults. `dials.Tuned` names each of them once:

```blood whole
namespace tuned

@derive(Eq)
pub enum Weight { Normal, Bold }

pub struct Card {
    pub radius: f64 = 16.0
    pub space: f64 = 24.0
    pub ground: u32 = 0x0F766EFF
    pub weight: Weight = .Bold
    pub title: str = "Pier 4"
    pub moves: dials.Spring = dials.Spring { seconds: 0.4, bounce: 0.2 }
}

impl dials.Tuned for Card {
    fn tune(mut c: Card, mut d: dials.Dials) {
        d.words("title", mut c.title)
        d.folder("shape") { mut d =>
            d.slider("radius", mut c.radius, 0.0, 48.0, 1.0, "px")
            d.slider("space", mut c.space, 8.0, 64.0, 1.0, "px")
        }
        d.color("ground", mut c.ground)
        d.choice("weight", mut c.weight, [(.Normal, "Normal"), (.Bold, "Bold")])
        d.spring("moves", mut c.moves)
    }
}
```

The name in quotes becomes the label, so `"line_width"` is shown as "Line width". A folder can be closed and reset as a whole.

| Method | Value | Control |
| --- | --- | --- |
| `slider`, `stepper` | A number, a whole number | A row you drag, two buttons |
| `toggle`, `choice` | `bool`, one of several values | Off and on, segments or a menu |
| `words`, `color`, `fill` | A text, a color, a color or gradient | A text field, a color picker |
| `range`, `pad`, `vector` | Two or more numbers | Two ends of a row, a field with a point, number fields |
| `spring`, `easing`, `transition` | How something moves | A curve you can drag |
| `action`, `monitor` | Nothing | A button, a graph of the last numbers |

The [reference](/api/dials) lists all of them.

## Show the panel

Keep a `dials.Desk` in your model. `add` creates the panel, and `tuned` returns your struct with the values that are set:

```blood whole
namespace tuning_app

pub struct Card { pub radius: f64 = 16.0, pub space: f64 = 24.0 }

impl dials.Tuned for Card {
    fn tune(mut c: Card, mut d: dials.Dials) {
        d.slider("radius", mut c.radius, 0.0, 48.0, 1.0, "px")
        d.slider("space", mut c.space, 8.0, 64.0, 1.0, "px")
    }
}

pub struct Model { desk: dials.Desk }
pub enum Msg { Dial(ui_dials.Ask) }

pub fn Model.new() -> Model {
    let desk = dials.Desk {}
    desk.add("card", "Card", Card {})
    Model { desk }
}

impl ui.Component<Msg, ()> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> {
        let msg: Option<Msg> = .None
        let c = m.desk.tuned("card", Card {})
        u.row("size-full p-6 gap-6 items-start") { mut u =>
            u.col("bg-primary p-[${c.space}px] rounded-[${c.radius}px]") { mut u => u.text("Pier 4", "text-primary-foreground") }
            u.col("w-[300px]") { mut u => if ui_dials.panel(mut u, m.desk, "card") is .Some(ask) { msg = .Some(.Dial(ask)) } }
        }
        msg
    }

    fn update(mut m: Model, move msg: Msg, mut todo: ui_host.Todo<()>) {
        match move msg {
            .Dial(.Turn(turn)) => { let _ = m.desk.turn("card", turn) }
            .Dial(.Copy(text)) => todo.copy_text(text)
        }
    }

    fn themes(_m: Model, mut t: ui_host.Themes) { t.window(ui_kit.skin("default"), .None) }
}
```

Add `dials` and `ui_dials` to the `deps` in your `package.blood`. An app without them contains none of their code. In a narrow column, use `ui_dials.panel_in` with `Fit { bare: true, room: 240.0 }`.

## Compare and copy

- **Versions**: the button with the plus keeps the current values and begins a new version. Press a version to see it again.
- **By chance**: the die sets every value that is not locked. The button beside it stays close to the current values.
- **Undo** goes back one step. One drag is one step.
- **Copy** gives you a text with each changed value, before and after. Change the defaults of your struct accordingly, or give the text to a coding agent.

To keep the values after a restart, store the text from `desk.saved()` and pass it to `desk.restore` after you have added the panels.

## Tune the theme

Corners, colors and motions of all components belong to the theme. Read them from the desk in `themes`:

```blood whole
namespace tuned_look

pub fn look(corners: f64, moves: dials.Transition) -> tailwind.DesignSystemSpec {
    let look = ui_kit.skin("default").extend("mine", [], |mut t: tailwind.DesignTokens| -> () {
        tailwind.put_all(mut t.radii, [("control", corners)])
    })
    look.set_motion("move", moves.curve())
    look
}
```

The folder *Theme* on the component pages does the same, and its values appear in the code below the example.

## Tune from outside the window

`dials_link` opens a port on your computer, so that a page in a browser, an editor or a script can turn the same values. It works in native apps. Use it only while you develop, and open it only on request. See the [reference](/api/dials_link).

## Pitfalls

- **Nothing changes when you drag**: the view uses `Card {}` instead of `desk.tuned("card", Card {})`.
- **A control is missing after a change of the type**: call `add` again with the same id. Values that still fit are kept.
- **Two values with the same name** in one folder get the same value. Give each its own.

## Where to go next

- [Dials](/docs/components/dials): the panel with all its options.
- [Themes](/docs/themes) and [Motion](/docs/motion): what the values mean.
