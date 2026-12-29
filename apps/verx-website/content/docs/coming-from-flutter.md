---
title: Coming from Flutter
category: Start
order: 12
description: Widgets, state, async work and platform channels: what you know from Flutter, and how it is done in Verx.
---
Like Flutter, Verx has one codebase, a declarative tree and its own components. Unlike Flutter, it does not draw everything on its own canvas: nodes become native views, text is rendered by the system, and text fields are the system's. The language is compiled ahead of time and has no garbage collector.

## The terms

| Flutter | Verx |
| --- | --- |
| `StatelessWidget` | A function that gets `mut u: ui.Ui` |
| `StatefulWidget`, `setState` | `u.with_state` |
| Bloc, Riverpod | `Model`, `Msg` and `update` |
| `InheritedWidget` | `u.give` and `u.given` |
| `FutureBuilder`, `StreamBuilder` | A job in `wants`, and its answer in the model |
| `Key` | `u.item(key)` |
| `Row`, `Column`, `Expanded` | `u.row`, `u.col`, `flex-1` |
| `ListView.builder` | `u.list` |
| `Navigator`, go_router | `routes` and `ui_nav` |
| `Hero` | `u.shared(name)` |
| `ThemeData` | A design system in `themes` |
| Platform channels | A service, implemented in Blood with the bindings |
| `pubspec.yaml` | `package.blood` and `verx.jsonc` |
| `flutter run`, `flutter doctor` | `verx dev`, `verx doctor` |

## A widget with state

```dart
class Counter extends StatefulWidget {
  const Counter({super.key});
  @override
  State<Counter> createState() => _CounterState();
}

class _CounterState extends State<Counter> {
  int count = 0;

  @override
  Widget build(BuildContext context) {
    return Row(children: [
      Text('$count'),
      const SizedBox(width: 8),
      FilledButton(
        onPressed: () => setState(() => count++),
        child: const Text('More'),
      ),
    ]);
  }
}
```

```blood
@derive(bind.Pack)
struct Count { n: i64 = 0 }

pub fn counter(mut u: ui.Ui) {
    u.with_state(Count {}) { mut u, mut s =>
        u.row("items-center gap-2") { mut u =>
            u.text("${s.n}", "tabular-nums")
            if ui_kit.button(mut u, ui_kit.Button { label: "More" }) { s.n += 1 }
        }
    }
}
```

You do not return a tree of objects. You declare elements on `u`, and nesting is a closure. Padding, gaps, colors and corners are classes instead of wrapper widgets, so trees are flat.

## State for the whole app

A Bloc maps events to states. `update` is the same idea without a stream: it gets the model and a message, and changes the model.

```dart
on<TodoAdded>((event, emit) {
  emit(state.copyWith(todos: [...state.todos, event.todo]));
});
```

```blood
.Add(todo) => m.todos.push(todo)
```

`match` over the messages is exhaustive. A message without a handler does not compile.

## Async work

There is no `async` in a view or in `update`. The model says which work it needs, by key:

```blood
fn wants(m: Model) -> Vec<ui_work.Job<Work>> {
    if m.page is .Some(_) { [] } else { [ui_work.Job { key: "page:${m.id}", cmd: .LoadPage(m.id) }] }
}
```

The job runs on another thread and its result comes back as a message. If the user leaves and the key disappears, the job is cancelled. You do not check `mounted`.

## Layout

| Flutter | Verx |
| --- | --- |
| `Padding(padding: EdgeInsets.all(16))` | `p-4` |
| `Expanded` | `flex-1` |
| `MainAxisAlignment.spaceBetween` | `justify-between` |
| `CrossAxisAlignment.center` | `items-center` |
| `Stack`, `Positioned` | `relative`, `absolute left-4 top-2` |
| `SafeArea` | `pt-safe`, `pb-safe` |
| `MediaQuery`, `LayoutBuilder` | `md:`, `@md:` in a `@container`, `u.size()` |

The layout is flexbox, so there is no "unbounded height" error. A column in a scroll container is as tall as its content.

## Native code

In Flutter, calling a system API means a plugin with Swift and Kotlin. In Verx, the APIs of each system are Blood packages generated from the headers, so the code for macOS or Android is Blood as well:

```blood
let button = android.widget.Button.new(activity)
defer button.release()
button.get().as_text_view().set_text("Save")
```

Put such code into `cmd/` or a package of its own, behind a service that the app calls. [Platform services](/docs/platform-services) shows how, and lists what is there already.

## What you will miss

- Stateful hot reload for every app. `verx dev` rebuilds and reopens a native app after each save; only an app whose interface is a [guest](/docs/guests) is updated in place, with its state.
- pub.dev. The framework contains the common things, and there are few packages beyond it yet.
- Pixel-identical rendering on every system. Verx uses the text engine of the system, so line breaks and glyph shapes differ a little between platforms.

## Where to go next

Start with [Blood in fifteen minutes](/docs/blood-in-fifteen-minutes), then the [tutorial](/docs/tutorial-list).
