---
title: Coming from SwiftUI
category: Start
order: 11
description: Views, state, tasks and navigation: what you know from SwiftUI, and how it is done in Verx.
---
Verx is declarative like SwiftUI and shows native views on Apple platforms, on top of AppKit and UIKit. The main differences: state lives in one place and changes only through messages, styling is done with classes instead of modifiers, and the same code runs on Windows, Android, Linux and the web.

## The terms

| SwiftUI | Verx |
| --- | --- |
| `View` and `body` | A function that gets `mut u: ui.Ui` |
| `@State` | `u.with_state` |
| `@Observable` model | `Model`, changed by `update` |
| `@Binding` | Pass the value, return the new one |
| `@Environment` | `u.give` and `u.given`, or a service with `needs` |
| `.task(id:)` | A job in `wants`, with a key |
| `HStack`, `VStack`, `Grid` | `u.row`, `u.col`, `u.grid` |
| `List`, `LazyVStack` | `u.list`, `ui_kit.long_list` |
| `NavigationStack`, `TabView`, `NavigationSplitView` | The layouts `stack`, `tabs` and `split` in `routes` |
| `.sheet`, `.alert` | A page with `way: .Sheet`, `ui_kit.sheet`, `ui_kit.alert` |
| `matchedGeometryEffect` | `u.shared(name)` |
| `GeometryReader` | `u.size()`, or container queries |
| `UIViewRepresentable` | A [native control](/docs/native-controls) |
| Previews | `verx dev` |

## A view with state

```swift
struct Counter: View {
    @State private var count = 0

    var body: some View {
        HStack(spacing: 8) {
            Text("\(count)").monospacedDigit()
            Button("More") { count += 1 }
        }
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

A button has no action closure. It returns `true` in the pass in which it was pressed.

## Bindings

A SwiftUI control changes your state through a binding. A Verx control gets the value and returns the edited one. You decide whether to accept it:

```swift
TextField("Name", text: $name)
Toggle("Remember me", isOn: $remember)
```

```blood
if ui_kit.input(mut u, m.name, ui_kit.Input { label: "Name" }) is .Some(text) { msg = .Some(.Name(text)) }
if ui_kit.checkbox(mut u, "Remember me", m.remember) is .Some(on) { msg = .Some(.Remember(on)) }
```

This keeps every change of the model in `update`, so you can log, test and replay it.

## Load data for a view

```swift
.task(id: query) {
    results = try? await search(query)
}
```

```blood
fn wants(m: Model) -> Vec<ui_work.Job<Work>> {
    if m.query.is_empty() { [] } else { [ui_work.Job { key: "search:${m.query}", cmd: .Search(m.query.clone()) }] }
}
```

Both start when the id appears, restart when it changes, and are cancelled when it goes away. In Verx the work runs on another thread and its result arrives as a message. There is no `@MainActor` to think about, because background work cannot touch the model.

## Layout

| SwiftUI | Verx |
| --- | --- |
| `.padding(16)` | `p-4` |
| `.frame(maxWidth: .infinity)` | `w-full`, or `flex-1` in a row |
| `Spacer()` | `u.spacer()`, or `justify-between` |
| `.background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12))` | `rounded-xl bg-…` with a color of the theme |
| `.font(.headline)` | `text-base font-semibold` |
| `.foregroundStyle(.secondary)` | `text-muted-foreground` |

The layout is flexbox and grid, as in CSS, and not SwiftUI's negotiation of sizes. The order of classes does not matter; the order of modifiers does.

## Animation

```swift
Circle().offset(x: on ? 100 : 0).animation(.spring, value: on)
```

```blood
u.col("size-8 rounded-full bg-primary transition duration-300 ${if on { "translate-x-24" } else { "" }}") { _u => () }
```

A box with `transition` animates when its classes change. On Apple platforms Core Animation plays it, also when your app is busy. [Motion](/docs/motion) covers springs, gestures and shared elements.

## What stays native

Text fields, scrolling, menus, navigation bars, sheets and the swipe back are those of the system. Buttons, checkboxes and lists of `ui_kit` are drawn by Verx, in the style of the theme. The theme `apple-hig` follows the look of macOS and iOS, and `u.control` gives you a real system slider or switch where you want one.

## What you will miss

- There are no previews in Xcode. `verx dev` reopens the app after each save.
- New system features come to Verx later than to SwiftUI. You can call any framework through the [bindings](/api/bindings) without waiting for it.
- Widgets, live activities and watchOS complications have no declarative interface in Verx.

## Where to go next

Start with [Blood in fifteen minutes](/docs/blood-in-fifteen-minutes), then the [tutorial](/docs/tutorial-list). The pages about [macOS](/docs/macos) and [iOS](/docs/ios) cover signing and packaging.
