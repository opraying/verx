---
title: Why we generate every binding
date: 2026-12-29
order: 8
topic: Tools
figure: header-to-bindings
description: Verx calls AppKit, GTK, WinUI and Android directly from Blood. The declarations come from the headers and metadata of each system, not from us.
---
A native host needs thousands of system functions. AppKit alone has 14,515 methods and functions in our bindings, UIKit 11,050. There are two common ways to reach them: write glue code in Objective-C, Java or C++ for the ones you need, or declare them by hand. Both grow with the app, and both contain mistakes that the compiler cannot see. A wrong type in a declaration compiles, and crashes later.

We read the declarations from the same place the system's own compilers read them:

| System | Source |
| --- | --- |
| Apple | The SDK headers, read with libclang |
| Linux | GObject introspection files |
| Windows | Microsoft's metadata for Win32 and the Windows Runtime |
| Android | `android.jar` and the sources of the SDK |

## What a generated call looks like

```blood
let button = appkit.NsButton.new()
defer button.release()
panel.get().add_subview(button.get())
manager.get().remove_item_at_path(path.get())?      // fails { objc.CocoaError }
```

It is AppKit, with the names from Apple's documentation, but with the guarantees of Blood. `new` returns an owned reference that must be released; forgetting it is a compile error, and so is using it afterwards. A method that takes an `NSError` becomes a function that can fail. An object that can be null is an `Option`.

## What we leave out, and say so

Some declarations cannot be translated safely. The generator leaves them out and writes each into a file named `skipped.tsv`, with the reason. For AppKit these are 88. A missing function is a nuisance; a wrong one is a crash on somebody else's computer.

Reading real headers also finds what nobody would have guessed. In AppKit, two values of `NSTextAlignment` are swapped between Intel Macs and Apple silicon. The generated conversion takes the processor into account.

## The cost was compile time

Our first version made one service of each class, 2,847 for Apple's frameworks. In Blood, a function lists the services it uses, and the compiler looks at each of them at every call. We measured 5,000 operations with 500 calls: as one service it took 4.4 seconds, as 1,000 services 4.0 seconds, and as 50 services 0.3 seconds. Now classes are grouped by their first letter, which makes 289.

## What we gain

When a new SDK appears, we run the generator and read the difference. And the bindings are not only for us: your app can use them for everything Verx does not cover. The [reference](/api/bindings) lists the packages.
