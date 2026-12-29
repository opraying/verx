# The Linux bindings

GTK 4, libadwaita and the libraries below them, in `bindings/linux`: `glib`, `gobject`, `gio`, `gdkpixbuf`,
`graphene`, `cairo`, `pango`, `pangocairo`, `gdk`, `gsk`, `gtk`, `adw`, and for pages of the web `webkitgtk` with `soup` and `jsc`.
`gen/linux/bindgen` writes them from the GObject introspection files (`.gir`) of Ubuntu 24.04: GTK 4.14, GLib 2.80, libadwaita 1.5.

```blood
provide { gtk.Gtk } {
    let button = gtk.Button.with_label("Save")
    let _ = button.get().connect_clicked(SAVE)
    glib.Loop.run { signal => if signal.token == SAVE { saves += 1 } }
    button.release()
}
```

A whole program is `probes/linux/gtk_demo`.

## What it looks like

- **Names** are those of the introspection file: `Gtk.Button` is `gtk.Button`, `gtk_button_set_label` is
  `Button.set_label`. A getter loses its `get_` and a constructor its `new_`, unless another function has that name. The
  last line of each comment is C's name, to search the documentation for.
- **`Button.gtype()`** is the number GObject has for a class, for `gio.ListStore.new` and the like.
- **Objects** come as `glib.Owned<T>`, which is `linear`: the compiler wants each one released once. `get` lends the object.
  `defer button.release()` right after making it also covers the ways out by an error. A floating reference is taken over,
  so a new widget is like any other object.
- **Arguments are only borrowed.** Where C keeps what it is given, the binding makes a reference for it.
- **What an object is** besides its class: `button.get().as_gtk_widget()`, `as_gtk_actionable()`, `as_g_object()`. A function
  that takes a widget takes anything that is one. `Label.downcast(w)` asks whether it is a label.
- **Results:** what may be null is an `Option`; a `GError` is `fails { glib.GError }`; what C writes through a pointer is a
  result too, as `(width, height)`, and an `Option` of it where C says whether there was any.
- **Structs** like `gdk.RGBA` and `gtk.TextIter` are values. `mut` marks those that a call changes.
- **Texts** are copied both ways. What is not UTF-8, as a file name may be, is made so, for Blood stops at it.

## Signals

Blood's closures live no longer than the call they are given to, and GTK keeps a handler for as long as the widget.
`@objc_block` is no way out: on Linux it compiles, and aborts when it is copied. So there is one closure for all signals, given to
the call that runs the loop: `glib.Loop.run`, `run_for` and `settle`, or `gio.run(app)`. A signal is connected with a number,
its `token`, and comes with it. The closure can change whatever is around it, which a handler of its own for each
signal could not.

What comes with a signal is read by the function next to its `connect_`: `GestureDrag.drag_update_from(signal)`. Timers
(`Loop.after`, `Loop.every`), frames (`Widget.add_tick`), drawing (`DrawingArea.set_draw`) and the answers to `…_async`
calls (`gio.result_of(signal)`) come the same way.

**While the closure is at work it cannot be called again.** What it sets off itself waits, in order, until it returns.
Signals of other threads wait too. Three things follow:

- After `button.set_label(…)` in the closure, `notify::label` is heard after the closure is done, not within the call.
- A signal that wants an answer has had it by then. `signal.answer(true)` works for what comes from outside, as the close
  button of a window. For what the program itself may set off, `gobject.connect_answering` gives the answer beforehand.
- A drawing or a frame cannot wait, and is left out if it comes at such a time; the drawing is asked for again afterwards.
  That only happens if the closure runs a loop of its own without a closure.

## Classes of one's own

```blood
let c = gobject.Subclass.new("Meter", gtk.Widget.gtype())
c.add_property(c"level", .Real(0.0))
gtk.Widget.on_measure(mut c, { _, orientation, _ => if orientation == .Horizontal { (40, 200, -1, -1) } else { (24, 24, -1, -1) } })
gtk.Widget.on_snapshot(mut c, { this, snapshot => draw(this, snapshot) })
let class = c.finish()?
let meter = class.make<gtk.Widget>()
```

Each class has an `on_…` for the functions that a class below it may have as its own, and a `parent_…` that does what the
class above does. `on_measure` gives what `measure` gives. What concerns the class as a whole is a `class_…`:
`Widget.class_set_css_name(c, "meter")`, `class_set_layout_manager_type(c, gtk.BoxLayout.gtype())`. Mistakes, as a name that
is taken, come out of `finish`. In `probes/linux/gtk_demo` the bar is such a widget.

**These closures take nothing from around them but constants.** GTK measures a widget as soon as a window is shown, often
while the closure of the loop is at work, and wants to know at once. So they are functions that stay, and not the closure
of a call. They may call whatever is provided. The compiler does not notice one that takes a variable: the program stops
with `callback_off_thread` when GTK first asks it. What such a function has to know is kept with the object:

- **Properties**, by `add_property` and `add_object`: `gobject.set_f64(meter.get(), c"level", 0.5)`. They can be set in a
  `.ui` file, and `notify::level` tells of them. `Object.on_notify` is the place to call `queue_draw`.
- **State**, any struct with `@derive(bind.Pack)`: `this.as_g_object().set_state(…)` and `state<Board>()`. It is copied each
  time, so not for large things.

To draw with all that the program knows, hand the drawing to the closure of the loop:
`Widget.on_snapshot(mut c, { this, snapshot => this.snapshot_by(snapshot, DRAW) })`, and there
`Widget.snapshot_from(signal)`.

- **Signals:** `c.add_signal(c"picked", [.Whole])`, then `gobject.send(this, c"picked", [.Whole(3)])`, which works in these
  functions too. They are connected to as any other.
- **Children** are put in with `set_parent` and placed in `on_size_allocate`, or by a layout manager. When the widget goes
  away it is parted from them by itself. `Object.on_dispose` is for what else there is to do then.
- Some functions of the parent have to be called: `parent_map`, `parent_realize`, `parent_root`, `parent_constructed` and
  what undoes them.
- A class made here cannot be the parent of another.

### Interfaces

The functions of an interface are given as those of a class are, and with the first the class has the interface.
`c.implement(gtk.Orientable.gtype())` is for one without functions; the properties that an interface wants come with it.

`gio.ListModel` is the one that is needed most: a list of the program's own data for `gtk.ListView` and the like, whose
objects are only made for the rows in sight.

```blood
@derive(bind.Pack) struct City { name: str, people: u64 }

let c = gobject.Subclass.new("Cities", gobject.Object.gtype())
gio.ListModel.on_get_item_type(mut c, { _ => gobject.Object.gtype() })
gio.ListModel.on_get_n_items(mut c, { this => this.rows() })
gio.ListModel.on_get_item(mut c, { this, at => this.item_of_row(at) { it: City => item_of(it) } })
let cities = c.finish()?.make<gio.ListModel>()
cities.get().splice(0, 0, [City { name: "Oslo", people: 700000 }])
```

- **Rows** are kept by the list. `splice` changes them and tells who shows the list; `row<City>(at)` gives a copy of one.
- **`item_of_row`** makes the object for a row, here a `gobject.Object.new()` with the city as its `state`. As long as
  somebody has it, the same place gives the same object, as GTK expects.
- **A list that is reckoned** has no rows: `item_at(at, { i => … })` makes the object from the number, and
  `items_changed` tells of a change.
- The closure that makes an object cannot use `this` or `at`: Blood 0.0.19 refuses the function around it as "malformed".
  Call a function of its own with both instead.
- **What is missing is noticed.** Most libraries call some functions of an interface without a look at whether they are
  there, and the program would end. `finish` says `Unanswered` instead. Which ones these are was found out by calling each
  on a class that has none: `gen/linux/needed.txt`, by `scripts/linux.py needed`.
- **The order:** interfaces before any `class_…`, or `finish` says `TooLate`.

`probes/linux/list_demo` shows a hundred thousand rows this way.

### Functions that may fail or take time

One that may fail gives a `Result`. `try` makes one of a call, or of several in braces:

```blood
gio.InputStream.on_read(mut c, { this, count, _ => try next_bytes(this, count) })
gio.Initable.on_init(mut c, { _, _ => .Err(gio.io_error(.NotFound, "no such thing")) })
```

`next_bytes` is a function that `fails { glib.GError }`. C gets the error with its domain, code and text, and `-1`, nothing or
whatever else its kind of function gives then. Bytes are a `Vec<u8>` here, however C hands them around; more than `count`
are an error.

One that takes time gets a `gio.Answer`. It is given once, which Blood sees to: an answer that is forgotten does not compile.

```blood
gio.InputStream.on_read_async(mut c, { _, _, _, _, move answer => answer.hand(READ) })

// in the closure of the loop
READ => {
    let asked = gio.answer_of<Vec<u8>>(signal)
    if move asked is .Some(answer) { answer.give(bytes) }
}
```

- **At once** is fine too: `answer.give(…)`, `give_error(…)` or `settle(try …)` in the function itself. Who called is told in a
  later turn of the loop in any case.
- **Later:** `into_ref` makes a reference of an answer, to keep in a `Vec` until `Answer.from_ref` gives it back.
- **Cancelled** calls end as such, whatever the answer. `is_cancelled` tells whether the work is still wanted.
- The `…_finish` that goes with a call is there by itself, and has no `on_…`.
- **Threads:** where a class has `on_read` and no `on_read_async`, GIO calls `on_read` on a thread of its own when somebody
  reads without waiting; so with most pairs. Such a function has to be content with what is kept with the object, and GTK
  is not to be touched from there.

### Templates

```blood
gtk.Widget.class_set_template(c, UI, ["title"], [("save", SAVE)])
```

`UI` is the text of a `.ui` file with `<template class="Card" parent="GtkWidget">`. Then come the ids of the children that
the program wants to get at, `card.get().part<gtk.Label>(c"title")`, and the handlers that the text names, each with its
token. `<signal name="clicked" handler="save"/>` is heard as `SAVE`, and `Widget.template_from(signal)` says in which card.
`Builder.set_scope` takes the same names for a text that is no template: `BuilderScope.of_signals([("save", SAVE)])`.

## Values of any type

What is dropped on a widget, a cell of a `gtk.ListStore` or what a widget tells a screen reader can be of any type. C has
`GValue` for it, which is `gobject.Value` here:

```blood
let iter = store.get().insert_with_values(-1, [0, 1], [gobject.Value.of("Oslo"), gobject.Value.of(700000i64)])
let name = store.get().as_gtk_tree_model().value(mut iter, 0)      // an Owned<Value>
name.get().get<str>()                                              // .Some("Oslo")
```

- **Blood's own types** go in with `Value.of` and come out with `get<T>()`, which is `None` for something of another sort.
  A whole number comes out as any type that it fits in. `plain()` gives whatever there is, as an enum.
- **The type matters to C:** an `i32` is an `int`, an `i64` an `int64`, and a clipboard that holds one does not give the
  other. `gobject.gtype_of<str>()` is the number of such a type, as for the columns of a list store. Properties and signals
  take what can be turned into theirs.
- **Structs** that GObject knows have both ways themselves: `colour.to_value()` and `gdk.RGBA.from_value(v)`.
- **Objects** go in with `Value.of_ref(o)` and come out with `object()`; `glib.Bytes`, `gdk.FileList` and the like go in the
  same way and come out with `boxed<gdk.FileList>()`.
- **Many at once** are a `Vec` that the call takes over, so there is nothing to release:
  `button.get().as_gtk_accessible().update_property([.Label], [gobject.Value.of("Save")])`.
- **For C to fill:** what C makes is a result. Only `gdk.ContentProvider.value` wants a value that has the type already, from
  `Value.of_type(…)`. A provider of one's own is given such a one by `on_get_value`, and `to.put(…)` turns what it has into
  that type.
- **Signals:** `gobject.send_values(o, c"close-request", [])` sends any signal and gives its answer.

For a property `gobject.set_text`, `get_i64` and so on are shorter.

## Structs, vectors and matrices

Small structs of C, as `gdk.RGBA`, `gtk.TextIter` and all of `graphene`, are plain values here. They are copied by assigning, and
nothing has to be released. Their fields are open where C has them open; otherwise `init` and its like make one:

```blood
let turned = graphene.Matrix.init_identity()
turned.rotate_z(90.0)                                          // changes it
let at = turned.transform_vec3(graphene.Vec3.x_axis())         // (0, 1, 0)
let both = a.add(b).scale(0.5).to_float()                      // [f32; 3]
```

C's `alloc`, `copy` and `free` for such a struct are left out: they are for one on the heap. `verify` compares the size and
the alignment of each with the C headers.

## Copying files, and other calls with a closure

What C only calls until the call returns is a closure, which can change what is around it:

```blood
from.get().make_copy(to.get(), std.Flags.empty(), .None, { done, of => if of > 0 { show(done, of) } })?
store.get().sort({ a, b => by_name(a, b) })
```

So with `File.make_copy`, `move_` and `measure_disk_usage`, `gio.ListStore.sort` and `insert_sorted`, `TextIter.forward_find_char`,
`TreeModel.foreach` and its like. The program stands still meanwhile, and its window too. A large file is for
`copy_async` and `move_async`, which tell how far they are as signals:

```blood
from.get().copy_async(to.get(), std.Flags.empty(), 0, .None, .Some(COPYING), COPIED)

// in the closure of the loop
COPYING => { let (done, of) = gio.progress_of(signal) }
COPIED => { let r = gio.result_of(signal) }             // for from.get().copy_finish(…)
```

How many there are is 0 if nobody knows, and with the GLib of Debian 12 also when the file system copies all at once.
`.None` instead of `.Some(COPYING)` tells nothing on the way. A `gio.Cancellable` stops either kind. Copying a file onto one
that is there is an error without `FileCopyFlags.Overwrite`, and folders are not copied with what is in them.

## When C wants an answer at once

Filters and the order of a list on the screen are asked for again and again after the call, and cannot wait for the loop.
They take a function of the program, by its name in C, and a number for it:

```blood
@c_fn("app_is_long") fn is_long(item: glib.Ref, least: u64) -> i32 needs { gobject.Named, glib.Runtime } { … }

extern service Filters {
    @c_symbol("app_is_long")
    fn is_long() -> std.ffi.CFn<fn(glib.Ref, u64) -> i32>
}

let filter = gtk.CustomFilter.new(Filters.is_long(), 2)
```

`app_is_long` has to be in `ffi.symbols` of the program's package. What such a function gets is lent for the call:
`glib.retained<T>(item)` makes an object of it. `gtk_tests.blood` has this one in full.

## Pages of the web

`webkitgtk` shows them in a widget, `WebView`. The page and the program talk both ways:

```blood
let content = view.get().user_content_manager()
let _ = content.get().connect_script_message_received(SAID)          // before the next line, or the first words are missed
let _ = content.get().register_script_message_handler("host", .None)
view.get().load_html("<script>webkit.messageHandlers.host.postMessage({ n: 41 })</script>", .None)

// in the closure of the loop
SAID => if webkitgtk.UserContentManager.script_message_received_from(signal) is .Some(v) { … v.get().to_json(0) …; v.release() }
```

`evaluate_javascript` asks the page for something, and its answer is a `jsc.Value`. A page that does not load says so with
`connect_load_failed`, whose `glib.Error` has the reason: `error.get().read()` is a `glib.GError`.

WebKit runs pages in a sandbox made by bubblewrap, which needs a system that lets it. Within another one, as a container, there is
`WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS=1`, for tests only.

## Older systems

Programs run with the libraries of GNOME 43, which Debian 12 has: GLib 2.74, GTK 4.8, libadwaita 1.2. What came later asks
for it in its signature, and does not compile where nobody has looked:

```blood
let view = try {
    provide { glib.Gnome45.Checked } { toolbar_view(title, content) }
} catch { glib.TooOld { .. } => boxed(title, content) }

fn toolbar_view(…) -> … needs { adw.Adw, glib.Gnome45 } { … }
```

- **`glib.Gnome44`, `Gnome45`, `Gnome46`** each stand for all the libraries that came out together; `glib/releases.blood`
  has the table. `.Checked` looks at the libraries of this machine, once for all that is inside. `Gnome46` does not include
  `Gnome45`: what uses things of both needs both.
- **`glib.released_with(45)`** only asks. A program for new systems alone provides the three around its `main`.
- For a new class, making one, `gtype` and its functions without an object need it. Who has such an object needs no more for
  what it could do from the start.
- The program starts on the older system all the same: these functions are called by way of `sdk/newer.c`, which does not
  insist on them.
- **Not checked:** values of enums, whose comment says `Since`, and names given as text, such as properties and signals of
  `gobject.connect` and what a `.ui` file has in it. GTK writes a warning about those.

A program has to be built where the C library is no newer than on the machines it is for. One built on Ubuntu 24.04
starts on Debian 12.

## Running it

`scripts/linux.py` does it all on Ubuntu 24.04, with a screen of its own. From a Mac, `scripts/there.py linux` runs it in the Linux of the
machine with Windows; without that, it builds a container the first time:

```sh
scripts/linux.py verify                                       # structs, classes and symbols against the real ones, check, test
scripts/linux.py run probes/linux/gtk_demo out/demo.png     # build a program and start it
scripts/linux.py --arch arm64 verify                          # the same for the other kind of machine, emulated, and in a container only
scripts/linux.py --on debian-12 verify                        # built as always, and run on the oldest system, or debian-13
gen/linux/generate.sh                                         # write the bindings again
```

`verx` also links an app for Linux where there is no GTK, on a Mac, on Windows or for another processor: it reads the names of the functions out of the package files and the C of the packages, and makes libraries of
nothing but names. It knows the libraries by a table, `verx_toolchain/stubs.blood` in verx-toolchain. **Whoever adds a library to `libs` of a package in `bindings/linux` or `hosts/linux` adds a line there**, or the app links on Linux alone.
A number that a library exports, such as `glib_minor_version`, needs a line there as well.

The packages are not in `workspace.blood`. They cannot run on a Mac, and every command there would read them.
The script makes a workspace of `std`, these packages and the program.

## What is missing

`skipped.tsv` in each package lists every function left out, and why. The larger gaps:

- In classes of one's own: functions with an array of anything but bytes, with a callback that is to be told of progress
  (`gio.File.on_copy`; calling `make_copy` and `copy_async` works), or that write to a struct, as most of `gtk.TreeModel` do. Three of `gio.TlsInteraction` and
  `TlsDatabase` that take time have only the kind that does not. Actions of a class: `gio.SimpleActionGroup` does it for a
  widget.
- An array given to an `…_async` call: C would read it after the call. There is a `…_bytes_async` for each that matters.
- What came after GNOME 46. The introspection files are those of Ubuntu 24.04.
- WebKitGTK is newer on most machines than the rest, for it comes with their updates. What came after its 2.44 is left out, as no GNOME
  stands for it.
