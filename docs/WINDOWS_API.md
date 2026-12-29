# The Windows bindings

Win32, COM, Direct2D, DirectWrite, Direct3D 11, the Windows Runtime and WinUI 3, in `bindings/windows`. `gen/windows/bindgen`
writes them from Microsoft's metadata, `Windows.Win32.winmd` and the files of the Windows Runtime, which are also what the
bindings for Rust and C# are made from.

| Package | What is in it |
|---|---|
| `win32` | errors, texts, handles, COM objects as values: what the others are made with |
| `kernel` | files, registry, processes, threads, memory, consoles, security |
| `gdi`, `windowing`, `dwm`, `controls` | device contexts, windows and input, their frames, common controls and dialogs |
| `trust` | certificates, hashes and keys, and whether a program is signed |
| `displays` | which screens hang on which graphics card, their names, brightness and color |
| `com`, `shell` | COM and streams; known folders, file dialogs, shortcuts, the shell's items |
| `graphics`, `dxgi`, `direct3d11`, `direct3d_compiler` | what the graphics packages share, adapters and swap chains, Direct3D 11, shaders |
| `directwrite`, `imaging`, `direct2d`, `direct_composition` | text, pictures and their formats, drawing, layers |
| `winrt`, `windows_core` | the Windows Runtime: what it is made of, then files, the clipboard, notifications, JSON and the like |
| `windows_devices`, `windows_media` | Bluetooth, sensors, printers; sound, video, capture |
| `winui`, `windows_app` | WinUI 3 with its layers and windows; the rest of the Windows App SDK |

```blood
provide { std.Unsafe } { provide { windowing.Windowing } {
    windowing.define_class("Main", .Arrow)?
    let main = windowing.open("Main", "Hello", 800, 600)?
    let _ = windowing.show_window(main, .Show)
    windowing.Loop.run { m => if m.id == windowing.WM_DESTROY { windowing.Loop.quit() } }
} }
```

A whole program is `probes/windows/d2d_demo`: `scripts/windows.py run probes/windows/d2d_demo out/demo.png`.
`probes/windows/winui_demo` has controls of WinUI and a picture by Direct2D in one tree.

## What it looks like

- **Names** are Windows's: `CreateWindowExW` is `windowing.create_window_ex`, `ID2D1Factory::CreateHwndRenderTarget` is
  `ID2D1Factory.create_hwnd_render_target`, `WNDCLASSEXW` is `WndClassEx`. Interfaces keep their names. A method loses its
  `get_` unless another has the name. What letters before a name say of its type goes: `lpWindowName` is `window_name`. The last
  line of each comment is C's name, to search the documentation for. There are only the functions for UTF-16.
- **Constants** keep C's names: `windowing.WM_PAINT`, `win32.ERROR_FILE_NOT_FOUND`, `shell.CLSID_ShellLink`.
- **Enums** are Blood's: `.Show`. A number that Windows gives and the metadata does not know is `.Unlisted(n)`. Flags are
  `std.Flags`. Where two names mean one number, both can be used: `WindowStyle.TiledWindow` and `.OverlappedWindow`.
- **Structs** have the layout of C, and so numbers where C has an enum: `how.format = DxgiFormat.R8G8Unorm.to_raw()`, or
  `win32.bits(flags)`. The comment of a field says which enum. `X.ZERO` is one with nothing in it, with its size filled in where
  the metadata says which field that is (it does not for `MemoryStatusEx`); one with a union in it has `X.zero()` instead. What Windows packs closer than Blood can is in pieces.
- **Handles** are types of their own, `Hwnd`, `Hicon`, with `NONE` and `is_some`. A `Hbrush` that is wanted as any object of GDI is
  `brush.as_hgdiobj()`. They are plain numbers: closing them is up to the program.
- **Errors**: whatever tells of one, as an `HRESULT`, as a code or by `GetLastError`, is `fails { win32.Error }`, with `code`, `message` and
  `is(win32.ERROR_…)`. A function that has more than one good answer gives the number too. Where 0 may be an answer or an error,
  the comment says so, and `win32.check_last` tells.
- **Properties** of COM's objects are `current_name` and `set_…`, for `get_CurrentName` and `put_…`.
- **What C writes through a pointer** is a result, or several: `let (width, height) = bitmap.size()?`. Rooms for texts and bytes
  that the caller chooses are `mut` arrays; `win32.text_in(units)` reads one.
- **Texts** are `str` both ways. Texts that Windows allocates are copied and freed.

## Objects

COM's objects come as `win32.Owned<T>`, which is `linear`: the compiler wants each one released once. `get` lends the object.

```blood
let factory = direct2d.create_factory<direct2d.ID2D1Factory>(.SingleThreaded, .None)?
defer factory.release()
```

`defer` right after also covers the ways out by an error. A method of what an interface is made from is called on that:
`target.get().as_d2d1_render_target().begin_draw()`; an argument takes whatever is one. `win32.cast<dxgi.IDXGIDevice, ID3D11Device>(device)`
asks for another interface. `owned.share()` makes a second reference, and `win32.keep<T>(o)` one to what is lent; it needs the type. `com.start()` begins, `com.create<T>(CLSID_…)` makes an object of a class.

### Objects of one's own

What Windows calls, as a place to drop things, the events of a file dialog or a renderer of text, is an object of a class
that the program makes:

```blood
let c = win32.Class.new()
shell.IDropTarget.when_drag_enter(mut c, { this, data, keys, at, allowed => .Ok(std.Flags.of(.Copy)) })
shell.IDropTarget.when_drop(mut c, { this, data, _, _, allowed =>
    windowing.tell(this, DROPPED, 0)
    try taken(this, data)
})
let target = c.finish()?.make<shell.IDropTarget>()?
defer target.release()
```

- **`when_…`** gets and gives what the method of that name does; `OnFileOk` is `when_file_ok`. One that may fail gives a `Result`,
  and `try` makes one of a call. With its first `when_…` the class has the interface and those that it is made from. A class may
  have several.
- **These closures take nothing from around them but constants**, as on Linux: Windows wants the answer at once, also while
  the closure of the loop is at work. One that takes a variable stops the program with `callback_off_thread`. What it has to know is
  kept with the object by `win32.set_state(this, …)`, any struct with `@derive(bind.Pack)`, and read by `win32.state<S, T>(this)`.
- **`windowing.tell(this, TOKEN, value)`** hands something on to the closure of the loop, which hears `windowing.TOLD` with the token in
  `wparam`. It may be called on any thread. `m.told_by<T>()` is the object.
- **What is not answered** says `E_NOTIMPL`. Some methods cannot say so, and `finish` tells which is missing.
- **Threads**: `any_thread` says that the object may be called from all of them. `when_gone` runs when its last reference ends.
  `win32.Classes.alive()` counts such objects.

An answer that may have nothing to give is an `Option`: `GetPatternCore` with `.Ok(.None)` says that there is no such pattern.
`com.Variant.of_str`, `of_i32` and `of_bool` make values of any type.

There are `when_…` for the interfaces that some function takes and none gives, and for those in `gen/windows/answered.txt`.

## The Windows Runtime

Its classes look like those of COM: `win32.Owned<Uri>`, `release`, `fails { win32.Error }`. `winrt.start()` begins, except with
`winui.run`, which does so itself. `winrt.why()` has more words for the last error than `message`.

- **Classes** are made by `new`, or by what the maker is named after: `Uri.with_relative_uri`. `Button` is a `ButtonBase` and so on
  up to `DependencyObject`: `button.get().as_framework_element().set_width(80.0)`. Down it goes by `win32.cast`.
- **Properties** are `title` and `set_title`. One that may be empty is an `Option`, where the documentation says so or
  `gen/windows/optional.txt` does. Where it says nothing and there is no object, that is the error `E_POINTER`.
- **Lists** are types for what is in them, as `UiElementVector`. A class that is a list has their methods itself:
  `children.get().append(button.get())`.
- **Events**: `on_click(CLICK)` hands it to the closure of the loop, where `winrt.is_told(m, CLICK)` knows it, `m.told_by<Button>()` is who
  tells and `m.told_with<…Args>()` what with. `when_click` takes a closure that answers at once, with nothing from around it but
  constants. Both give a token for `remove_click`.
- **What takes time** gives an operation: `tell(TOKEN)` tells the loop when it is done, `wait(ms)` waits, and may be called again while it says
  false, then `results()` has what came of it. `as_async_info().cancel()` ends it early.
- **Threads**: the services of `win32`, `kernel`, `com`, `trust`, `winrt`, `windows_core` and `windows_web` are `shareable`, so the layer of a `shareable service` may
  be made of them, as `hosts/windows/http` is; `Package.anywhere` in the generator lists them. A thread that has not begun with COM can use
  the objects once `com.co_increment_mta_usage()` was called somewhere.
- **Objects of one's own**: `IStringable.when_to_string(mut c, …)` with a `win32.Class`, as for COM.

### WinUI

```blood
let _ = winrt.use_app_runtime(1, 8, true)?
winui.run { m =>
    if winrt.is_told(m, winui.LAUNCHED) { … make a window, keep it … }
    if winrt.is_told(m, CLICK) { … }
}?
```

`use_app_runtime` finds the Windows App Runtime for a program that is no package: beside the program, by the library for that beside
it, or one that is installed. Only the last way has been tried. There are no files of XAML; a process can `run` once.

- **What a program draws** goes into a `SwapChainPanel`: `set_swap_chain` takes a chain of DXGI, and Direct2D draws into that. The panel is
  an element like others, with controls below, beside and on it. `canvas.blood` of the example has all of it.
- **Controls of one's own** are made around one of WinUI's: `ContentControl.compose(made)`, where `made` is a class that answers some of
  `IFrameworkElementOverrides`, `IControlOverrides` and so on. The others do what they do in `ContentControl`, and within an answer
  `this.measure_override(size)` does that too.
- `Window.hwnd()` is the window of Win32, for `dwm` and dialogs.

- **Input**: `on_pointer_pressed`, `on_key_down`, `on_character_received` and the like. An element without a background lets the mouse
  through. `TextBox` and `PasswordBox` take what input methods write: with Sogou's, `nihao` and a space became 你好 in the test.
  A `ScrollViewer` takes a finger before `PointerPressed`: an element without `ManipulationModes.System` keeps it, and
  `UiElement.try_start_direct_manipulation` gives it back, once all of them around the finger have `System` again.
  A text box keeps a press to itself; `root.on_every(UiElement.pointer_pressed_event()?…, TOKEN)` hears that too.
- **Motion** goes on the `Visual` of an element, which `ElementCompositionPreview.element_visual(e)` gives: a spring by
  `create_spring_vector3_animation`, a curve by `create_vector3_key_frame_animation`. With `set_is_translation_enabled(e, true)` the
  property `Translation` moves it from where layout put it, and layout is not asked again. A `CompositionScopedBatch` tells when all is still.
  XAML puts the `Opacity` and the `RenderTransform` of the element over that. What goes on by itself and may be taken over at any time is
  `UIElement.start_animation` with an animation whose target is `Opacity` or `TransformMatrix`. An element has `RenderTransform` or
  `TransformMatrix`, not both, and none of the latter once somebody asked for its `Visual`; the compositor is
  `CompositionTarget.compositor_for_current_thread()`. Keep a reference to an expression and its property set: without one they stop
  without a word. For colors, a `Storyboard` changes a `SolidColorBrush` of its own.
  A `RectangleClip` with a radius cuts the corners of an element and of what is in it. `moving_tests.blood` has all of this.

Not there yet: input by an input method into a text that the program draws itself, for which the Text Services Framework is missing.
An array that Windows gives is a `Vec`; of objects, one of `win32.Owned`, which `win32.release_all` ends. A method of one's own gives such
a `Vec` too. What is left out are arrays of objects as arguments, and methods of one's own that are given an array.

## For people who cannot see

Narrator and other such programs read a tree of what is in a window, by UI Automation.

- **WinUI's controls** are in it by themselves. `AutomationProperties.set_name` says what a field without a text is called.
- **Elements that a program makes a control of**, as a `Canvas` that is to be pressed, are not. A class with
  `IUiElementOverrides.when_create_automation_peer` answers with a peer: `FrameworkElementAutomationPeer.compose_with_owner(made, own)`, where
  `made` answers what kind of control it is and what can be done with it. `winui/reading_tests.blood` is a button of that sort.
- **A window that draws all by itself**, with Direct2D or 3D: `automation.Drawn` takes a list of what is in it, each with a number, a kind, a
  name and a place, and does the rest. `automation.pressed(m)` and `focused(m)` tell what the person did.
- `automation` has the other side too, for tests or tools: `IUIAutomation` reads any window, and presses what is in it.

## Addresses

Blood cannot look after what a struct points to, or a callback that Windows keeps. Such fields and arguments are `u64`, and what takes
them `needs { std.Unsafe }`. `win32.Room` holds what they point to until it is freed:

```blood
let room = win32.Room.new()
how.class_name = room.text("Main")
let atom = windowing.register_class_ex(how)
room.free()
```

A certificate (`CERT_CONTEXT` and the like) is always the address that Windows gave: it keeps more beside it than the struct has, so a copy would not do.

The layer of a `shareable service` cannot have `std.Unsafe`. It calls the services themselves, as `kernel.FileSystemCalls.create_file_w`, and reads
memory by a small service of its own: `hosts/windows/app_updates`.

The functions named `Enum…` take a closure, which may change what is around it: they are done with it when they return.

A program provides its services within `provide { std.Unsafe }`, since a method of an object is called by its address.

## Messages

Blood's closures live no longer than the call they are given to, so there is one for all windows: that of `Loop.run`, `run_for`
or `settle`, as on Linux. A window whose class `define_class` made sends its messages there. What the closure does not answer
with `m.answer(…)`, Windows does as it would by itself, after the closure.

**While the closure is at work it cannot be called again.** Windows calls a window back within many functions, as `move_window`. Such
messages are dealt with as Windows would, and those that tell something come to the closure when it is done; `m.is_late()` says so.

- After `move_window` in the closure, `WM_SIZE` is heard after the closure is done, not within the call.
- Those that ask something, as `WM_NCHITTEST` or `WM_GETMINMAXINFO`, are not heard at such a time. What comes from outside is.
- `WM_SETTINGCHANGE` that comes late has no text in `lparam`: that is gone by then. `wparam` still says what was set.
- `WM_PAINT` is asked for again. `WM_CLOSE` waits for the answer.
- `WM_CREATE` and its like come before `open` returns: do afterwards what they are for.
- While a frame is dragged or a menu is open, Windows has a loop of its own, and the closure still hears.

`m.point()`, `size`, `wheel`, `key`, `unit`, `command` and `dpi` read what comes with a message.

## What is left out

`skipped.tsv` in each package says what, and why. In short: what uses types of other parts of Windows (201), functions that no library has to
link with (111), and those with any number of arguments. Programs start on Windows 10 1809 and later: a function that came after it
would be left out, and the comment of an interface says "Since Windows build …". 14 structs
are gone because the metadata has them other than the headers do (`gen/windows/wrong.txt`). NTSTATUS constants are not there.

The metadata does not mark all arguments that may be missing. `scripts/windows.py metadata` takes that from the documentation, and
`gen/windows/nullable.txt` has the rest, and results that may be missing; a line there is all it takes to add one.

## An app to give out

`verx pack -t windows-x64` (or `windows-arm64`) makes `dist/windows-x64/SLUG-VERSION-windows-x64.zip`: one folder that runs where it is
unpacked. `-f exe` is the same folder without the zip, and without `-f` it makes what `"windows.formats"` names. An `.msix` is refused: Windows takes only
a signed one, and `verx` does not sign for Windows, so SmartScreen warns of the program in the zip as well.

- **In the program** go its manifest (screens of any density, UTF-8, long paths, the controls of version 6), the icon in seven sizes and what the
  properties of the file show. Other resources that it has stay. `"windows.subsystem"` says whether it runs in a terminal. A program that is signed already,
  or has bytes behind its last section, is refused.
- **Beside it** lie the guests, `app.assets`, the pictures and the icon as `SLUG.ico`.
- **Updates**: an app with `app.updates` has `updates.json` beside its program, and `verx release --app -t windows-x64` makes its next versions: `docs/UPDATES.md`.
- **Visual C++**: if the program asks for `VCRUNTIME140.dll` or its like, `verx` takes it from the build tools of Visual Studio, whose
  `vcvars64.bat` has to have run. If it is not found, nothing is packed, for the program would not start on a clean Windows; elsewhere than on Windows put
  the file into `app.assets`.
- **WinUI**: with `"ui_backend": "winui3"` the Windows App Runtime comes along too, `"winappsdk_mode"` says how:

| `winappsdk_mode` | Beside the program | What the machine needs |
|---|---|---|
| `self-contained` (default) | the runtime with `resources.pri`, and `Microsoft.Web.WebView2.Core.dll` for pages of the web; the manifest names every class in them | nothing |
| `framework-bootstrap` | `Microsoft.WindowsAppRuntime.Bootstrap.dll` | the runtime 1.8, installed |
| `framework-unpackaged` | nothing | the runtime 1.8, installed, and Windows 11 |

  `"winappsdk_profile": "ui"` (default) leaves out the parts for models, widgets and installers, `full` takes them along.

The runtime is under Microsoft's licence. `verx sdk install winappsdk --arch x64 --accept-license` puts it into verx's folder once you have read and accepted that;
`verx doctor -t windows-x64` says whether it is there, and `WINAPPSDK_DIR` names another folder with it. It fetches 150 MB, always the
same version, from the release that the bindings are made from, and checks it. `--package FILE` takes a file that is here already.

`verx inspect` reads such a zip and an `.exe`: name, version, processor, libraries, whether the runtime is with it.

**What was tried**, on 2026-12-29: `verx` was built on a Windows 11, installed the runtime there from nuget.org and packed the gallery, 107 MB with all of WinUI. The zip was unpacked in an empty
folder and the program started from there: all 22 libraries of WinUI came from that folder, and a screen reader found the whole page. Looked at on the
desktop on 2026-12-29: texts, lists and the dark look are as they should be. Behind a locked desktop WinUI draws nothing, and pictures of it are white. Not tried: a machine without tools for programs, arm64, and the two modes that need an installed runtime.

A Mac cannot link a program for Windows without the libraries of Microsoft, see `verx sdk install windows`.

## Building and checking

These packages are not in `workspace.blood`, and
`scripts/windows.py` checks them in a workspace of their own, on a machine with Windows that is reached by SSH. Without one a Mac can
still check them, but not run tests or programs. `scripts/windows.py -h` says what has to be there. Each checkout has a folder of its
own on that machine, laid out as here: `D:\Workspace\blood-objc` for the main one, and `.scratch\NAME` in it for a worktree in
`.scratch/NAME`. The script writes only to `.scratch\windows` in that folder.

```sh
gen/windows/generate.sh                 # fetches the metadata the first time
export WINDOWS_SSH=user@host
scripts/windows.py check direct2d       # there; here without WINDOWS_SSH
scripts/windows.py verify               # everything: check, structs against the headers, tests on Windows
```

`hosts/windows/ui`, which shows `ui` with WinUI 3, is checked and tested the same way.

- **Structs**: size and every offset are compared with the headers of the SDK, by the compiler. Of 2,676, about 800 names are not in
  the headers that are read, and are not compared.
- **Symbols**: each is looked up in the libraries of the SDK (`scripts/windows.py libraries`), since the metadata often names a
  library that programs cannot be linked with.
- **Tests** ran on Windows 11 on x86-64 only. None of their own have `gdi`, `dwm`, `controls`, `graphics`, `imaging` and
  `direct_composition`; the tests of `direct2d` and the example use most of these.

A program that provides `shell.Shell` has more than 800 services. Several large bundles together may be too many for Blood
([problem 015](blood_issues/015-request-invalid-services.md)): name those the program uses in a `bundle` of its own, as the example does.

The metadata is under the licence of the Windows SDK and is not kept here. The first sentences of Microsoft's documentation are in the
comments: see `bindings/windows/NOTICE.md`.
