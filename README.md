# verx

Build apps for macOS, iOS, Android, Windows, Linux and the web from one source, in [Blood](https://github.com/anomalyco/blood).

You write what your app shows and does once. On each system it is a real program that uses what that system has: its windows, its text input, its animations, its controls where you want them.

> **Early days.** verx is in active development and interfaces still change. The first release of the tool is not out yet, so the installer below does not work until then. Guides, components and the API reference are at [verx.app](https://verx.app), a website made with verx: its source is [`apps/verx-website`](apps/verx-website).

## What it looks like

```blood
pub struct Model { count: i64 = 0 }
pub enum Msg { More, Less }

impl ui.Component<Msg, ()> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> {
        let msg: Option<Msg> = .None
        u.col("h-full items-center justify-center gap-4 bg-background") { mut u =>
            u.text("${m.count}", "text-5xl font-semibold text-foreground")
            u.row("gap-2") { mut u =>
                if ui_kit.button(mut u, ui_kit.Button { label: "Less", kind: .Outline }) { msg = .Some(.Less) }
                if ui_kit.button(mut u, ui_kit.Button { label: "More" }) { msg = .Some(.More) }
            }
        }
        msg
    }

    fn update(mut m: Model, move msg: Msg, mut _todo: ui_host.Todo<()>) {
        match msg { .More => m.count += 1, .Less => m.count -= 1 }
    }
}
```

A model, the messages that change it, and a view. Styles are Tailwind classes.

## What you get

- **A full set of components**: buttons, forms, dialogs, menus, tables, long lists, charts, an editor, and skins to change how all of them look.
- **Motion and gestures** that the system itself plays: springs, shared elements, drag, pinch, scroll.
- **What the system can do**, with one interface everywhere: files, clipboard, notifications, camera and photos, location, sound, sign-in with face or fingerprint.
- **Data**: SQLite, caching, pages that load as you scroll, changes that show before the server has answered.
- **A server in the same language**, sharing its types with the app.
- **Updates without a new release**: parts of an app can run as WebAssembly inside it and be replaced while it is out.
- **One tool**, `verx`, that runs, reloads as you save, packs and signs.

Not every system has every part yet; the guides say where something is missing.

## Try it

You need a Mac with Apple Silicon and Xcode 26 or later.

```sh
curl -fsSL https://verx.app/install.sh | sh     # the tool, and Blood if you have none

verx new hello                                  # a repository of your own, with an app in it
verx dev -C hello                               # opens it, and again whenever you save
```

`verx doctor` says what is missing on your machine, for the other systems too. The tool is a repository of its own, [verx-toolchain](https://github.com/opraying/verx-toolchain).

To see every component in one app, clone this repository and say `verx run -C apps/gallery`.

## Learn more

- [Writing a UI](docs/UI.md), [navigation](docs/NAVIGATION.md), [motion](docs/MOTION.md) and [adapting to screens](docs/ADAPTIVE.md)
- [What the systems can do](docs/SYSTEM_SERVICES.md)
- [Databases](docs/DATABASE.md) and [servers](docs/SERVERS.md)
- [Updating apps that are out](docs/UPDATES.md)
- [How the code is laid out](docs/LAYERS.md) and [the bindings to each system](docs/BINDINGS.md)

Guides for people who write apps are at [verx.app/docs](https://verx.app/docs). Many of the notes above, on how the framework works inside, are in Chinese for now.

## License

[Apache 2.0](LICENSE). Code from others keeps its own license, which lies beside it.