---
title: Blood in fifteen minutes
category: Start
order: 8
description: The parts of the Blood language that you need to read and write a Verx app.
---
Verx apps are written in Blood, a compiled language with static types, enums with data, and ownership instead of a garbage collector. If you know Swift, Rust, Kotlin or TypeScript, most of it will look familiar. This page covers what you meet in an app; `blood guide` in a terminal has the full reference.

Every example here is compiled and tested with the website.

## Packages and namespaces

A package is a folder with a `package.blood`, which gives its name, its dependencies and what it may use of the system. Each source file begins with the namespace, and files of one package see each other. There are no import statements: you write `package.name`, as in `ui_kit.button`.

```blood whole
namespace tour

pub const LIMIT: u64 = 10

/// Three slashes begin the documentation of what follows.
pub fn greet(name: str) -> str { "Hello, $name" }
```

`pub` makes something visible to other packages. The last expression of a function is its result.

## Values and types

```blood whole
namespace tour

fn values() -> str {
    let count: i64 = 3                  // a whole number needs a type
    let size = 3u64                     // which can also be written behind it
    let price: f64 = 9.5
    count += 1                          // let can be changed
    let words = ["one", "two"]
    let longer = [w.len() for w in words if w.len() > 2]
    "$count items, ${words.len()} words, ${longer[0]} letters, ${price * 2.0}, $size"
}

test "values and text" { assert values() == "4 items, 2 words, 3 letters, 19.0, 3" }
```

| Type | What it is |
| --- | --- |
| `i64`, `u64`, `f64`, `bool`, `str` | Numbers, booleans and text in UTF-8 |
| `Vec<T>` | A list that grows |
| `Map<K, V>`, `Set<T>` | Hash map and set |
| `Option<T>` | A value or nothing. There is no `null` |
| `(A, B)` | A tuple, read as `t.0` and `t.1` |

Numbers are never converted silently: write `count.to_f64()`. In a string, `$name` inserts a variable and `${…}` an expression. A dollar sign is `$$`.

## Structs and methods

```blood whole
namespace tour

@derive(Eq)
pub struct Item { name: str, price: i64, count: i64 = 1 }

pub fn Item.total(i: Item) -> i64 { i.price * i.count }
pub fn Item.add(mut i: Item, more: i64) { i.count += more }

test "a struct has methods" {
    let tea = Item { name: "Tea", price: 4 }
    tea.add(2)
    assert tea.total() == 12
    let coffee = Item { name: "Coffee", ..tea.clone() }
    assert coffee.count == 3
}
```

- Fields can have defaults. The others must be given.
- A method is a function named `Type.method`. It is not inside the struct.
- `Item { name: "Coffee", ..tea.clone() }` copies the rest from another value, like the spread operator in JavaScript.
- `@derive(Eq)` generates `==`. Others are `Show` for text, `Copy`, and `std.Json`.

## Enums and match

A case of an enum can carry data. `match` must handle all of them, so that a new case makes the compiler point to every place that needs a change.

```blood whole
namespace tour

pub enum Payment { Cash, Card { last: str }, Voucher(i64) }

fn label(p: Payment) -> str {
    match p {
        .Cash => "Cash"
        .Card { last } => "Card ending in $last"
        .Voucher(amount) if amount > 100 => "Large voucher"
        .Voucher(amount) => "Voucher for $amount"
    }
}

test "a match covers every case" {
    assert label(.Card { last: "4242" }) == "Card ending in 4242"
    assert label(.Voucher(20)) == "Voucher for 20"
    // To look at one case only:
    let p: Payment = .Voucher(5)
    if p is .Voucher(n) { assert n == 5 }
}
```

You can write `.Cash` without the name of the type where the type is known.

## Optional values

```blood whole
namespace tour

fn first_long(words: [str]) -> Option<str> {
    for w in words { if w.len() > 3 { return .Some(w.clone()) } }
    .None
}

test "a value or nothing" {
    assert first_long(["a", "tree"]) == .Some("tree")
    let word = first_long(["a", "b"]) ?? "nothing"      // a default
    assert word == "nothing"
}

fn shout(words: [str]) -> str {
    let .Some(w) = first_long(words) else { return "" }  // or leave
    "$w!"
}
```

## Ownership

Every value has one owner, and memory is freed when the owner goes away. A parameter says what a function does with the value:

| Parameter | Meaning | At the call |
| --- | --- | --- |
| `x: T` | Borrows it, to read | `f(x)` |
| `mut x: T` | Borrows it, to change | `f(mut x)`, or `x.method()` |
| `move x: T` | Takes it. The caller cannot use it any more | `f(move x)` |

```blood whole
namespace tour

fn longest(words: [str]) -> u64 { let n: u64 = 0; for w in words { n = std.num.max(n, w.len()) }; n }
fn add(mut words: Vec<str>, move word: str) { words.push(word) }

test "borrowed and moved" {
    let words: Vec<str> = ["one"]
    let next = "three"
    add(mut words, next.clone())        // next is needed again below
    assert longest(words) == 5 && next == "three"
}
```

There are no lifetimes to write. When the compiler says that a value was moved, or that a borrowed value cannot be moved, `.clone()` at that place is usually right; for the sizes in an interface its cost does not matter.

## Closures

A closure is written in braces, with its parameters before `=>`. If it is the last argument, it goes after the parentheses. That is how views are nested:

```blood
u.col("p-4") { mut u =>
    u.text("Inside", "")
}
```

```blood whole
namespace tour

test "closures work on lists" {
    let prices: Vec<i64> = [4, 8, 15]
    let dear = prices.filter { p => p > 5 }
    let sum: i64 = 0
    dear.for_each { p => sum += p }                     // a closure can change what is around it
    assert sum == 23
    assert prices.any { p => p > 10 } && !prices.all { p => p > 10 }
}
```

A closure lives only as long as the call it is given to, so it cannot be stored. That is why Verx has messages instead of callbacks.

## Errors

A function that can fail says so with `fails`. The error is a value, and the compiler makes you handle it or pass it on.

```blood whole
namespace tour

pub struct TooMany { most: u64 }

fn take(n: u64) -> u64 fails { TooMany } {
    if n > LIMIT { fail TooMany { most: LIMIT } }
    n
}

fn both(a: u64, b: u64) -> u64 fails { TooMany } { take(a)? + take(b)? }     // ? passes it on

fn told(n: u64) -> str {
    try { "took ${take(n)?}" } catch { TooMany { most } => "at most $most" }  // or handle it
}

test "an error is handled or passed on" {
    assert told(3) == "took 3"
    assert told(30) == "at most 10"
    assert (take(30) ?? 0) == 0
    assert both(1, 2)? == 3
}
```

Mistakes in the program, such as an index out of range, are no errors of this kind: they end the app and leave a [crash report](/docs/updates-and-crashes).

## Services: needs and provide

A function that uses the outside world says so with `needs`. Somebody above it has to `provide` an implementation, which is called a **layer**. It is dependency injection that the compiler checks.

```blood whole
namespace tour

pub service Weather { fn now(city: str) -> str }

pub layer Weather.Sunny: Weather { fn now(city: str) -> str { "Sun in $city" } }

fn report() -> str needs { Weather } { "Today: ${Weather.now("Oslo")}" }

test "a test provides its own service" {
    provide { Weather.Sunny } { assert report() == "Today: Sun in Oslo" }
}
```

In an app, `main` provides the real thing and a test provides a fake. Files, the clock, the network and the database all work like this, so a type tells you what a function can touch.

## Traits

A trait is a set of functions a type implements, like a protocol or an interface. The one you meet at once is `ui.Component`:

```blood
impl ui.Component<Msg, ()> for Model { … }
```

## Tools

```sh
blood check                # types and ownership, in the whole workspace
blood test app             # the tests of a package; -k WORD for some of them
blood show ui_kit.button   # signature, documentation and source of a symbol
blood lint app             # style and dead code; --fix repairs some of it
blood guide language       # the reference; also ownership, effects, testing, traps…
```

`blood lsp` is the language server, for completion and errors in your editor.

## What to watch out for

- `let` can be changed. There is no `let mut` or `var`.
- No semicolons at the end of lines, and `.` everywhere instead of `::`.
- `"$user.name"` inserts `user` and then the text `.name`. Write `"${user.name}"`.
- There is no `+` for strings. Use interpolation, or `s.push("…")`.
- Integer overflow ends the program instead of wrapping.

## Where to go next

Read the [app model](/docs/app-model), or go straight to the [tutorial](/docs/tutorial-list). The packages of Verx are in the [API reference](/api).