# Blood on Android

An app is a Blood program and nothing else: what its activities, services and buttons do is all in the program. Android's
classes are in `bindings/android/android`, which `gen/android/bindgen` writes from `android.jar` of Android 15, and those of AndroidX and Google in packages beside it. Below it is
the runtime, `bindings/android/jni`.

```blood
@export("app_main")
pub fn app_main() -> i32 { provide { jni.Android, std.sys.Host } { … } }

android.app.Activity.hear(android.app.ActivityHears { on_create: CREATED, on_back_pressed: BACK })?

jni.Loop.run { signal => match signal.token {
    CREATED => {
        let activity: android.app.Activity = jni.sender(signal)
        let button = android.widget.Button.new(activity)
        defer button.release()
        button.get().as_text_view().set_text("Save")
        button.get().as_view().on_click(SAVE)
        activity.set_content_view(button.get())
    }
    BACK => if editing { editing = false; signal.done() }
    _ => {}
} }
```

A whole app is `probes/android/hello`.

```sh
scripts/android.py app probes/android/hello --run --picture hello.png   # build, install, start
scripts/android.py test                                                   # what can only be seen on a device
scripts/android.py test ui_android --only dialog                          # the interface on a device: hosts/android/ui/live
scripts/android.py check                                                  # blood check, and the tests that run anywhere
```

`--there` uses the emulator of the machine that `WINDOWS_SSH` names. The packages are not in `workspace.blood`, for they are only
for Android: the script has a workspace of its own in `.scratch/android/ws`. Blood makes programs for arm64 and Android 9 (API 28) or later.

### An app for people

```sh
verx pack -t android-arm64 -f apk          # with the debug key, for trying it out
VERX_ANDROID_KEY=my.keystore VERX_ANDROID_KEY_PASSWORD=… verx pack -t android-arm64 -f apk --release
VERX_ANDROID_KEY=my.keystore VERX_ANDROID_KEY_PASSWORD=… verx pack -t android-arm64 -f aab --release   # for Google's store
```

It needs a JDK, the SDK's platform and build tools, and the NDK, and nothing of this repository's scripts. The name, version, icon and permissions
come from `verx.jsonc`; `android.application_id` has to be a name that Android takes, so no `-`. What only Android wants lies beside the entry in `cmd/android`:
`res/` for resources, `stubs/` for classes of one's own.

- **The key:** `VERX_ANDROID_KEY_ALIAS` says which, if there are several in the file. Without `VERX_ANDROID_KEY` it is `~/.android/debug.keystore`, which is made if it
  is missing, and the app is `debuggable`. The password goes to Android's tools in the environment, never in a command.
- **Pages of 16 KB:** the libraries lie so in the archive that newer phones load them without unpacking.
- **For the store:** `-f aab`, or `"formats": ["apk", "aab"]` in `"android"`. It needs a key of one's own and an `app.build_number` of 2100000000 at most, which is looked at
  before the build. Google's `bundletool` makes it, which verx fetches; `BUNDLETOOL` names another one. `verx run` always takes the `.apk`.
- **Libraries of AndroidX and Google:** the entry names their packages in its `deps`, and that is all. verx fetches what their `maven.tsv` lists, with these sums and no other,
  and keeps it in `maven` beside the SDKs that it installs (`VERX_SDK_DIR`), for all apps. The steps are those of `scripts/android.py`, but verx refuses a library, with its name and the reason,
  when an archive has links or names that lead elsewhere, when two manifests say different things of the same part, when a manifest asks for a kind of merging that verx does not
  know, when the library needs a newer Android than `android.min_sdk`, or when its rules for R8 would write files. An attribute that only the second of two manifests has
  is left out without a word, as the script does. Each library comes with the terms of its maker, and verx asks nothing about them and packs no texts of licences.
- **Not yet:** other processors than arm64: `verx pack` refuses these. Links from the web to the app are missing too, and of those it says nothing.
  An app with every library that has bindings, as `.apk` and `.aab`, has the same files as the one of `scripts/android.py`, but for `libapp.so`, which verx links in its own way,
  and the signature. Both were opened on an emulator with Android 15 (2026-12-29), where `scripts/android/libraries` found all as it should be; no phone was tried, and nothing was given to the store.

#### On a device

```sh
verx devices                               # what adb knows: serial, name, Android, processor, and what is in the way
verx run -t android-arm64                  # make it, install it, open it, and show its log
verx run -t android-arm64 -d emulator-5554 --no-build
```

- **Which device:** the one that `-d` names by its serial or name, else the one in `ANDROID_SERIAL`, else the only one that is ready. Of several verx takes none, as the app
  would replace the one on the wrong phone. A device that does not trust the computer, is offline, has another processor or too old an Android is refused before anything is built.
- **The log** is that of the app's process, also if it starts late, with the stack of a crash in Java or in C. Nothing is deleted from the log on the device. An app is given no words after `--`.
- **The end:** 0 if the app ended, 1 if it crashed, with a trap of Blood as well, 130 after Ctrl-C. Ctrl-C ends only the log, and the app stays open.
- **An app of the same name signed with another key** is not replaced. verx says how to remove it, and never does that itself: what is stored in the app would be gone.
- **Not yet:** `verx dev` for Android, and it was tried only with made-up answers of adb, on no device or emulator so far.

## What the bindings look like

- **Names** are Java's: `android.view.View` is the same here, `setPadding` is `set_padding`, and a class within another is
  `android.view.ViewOnClickListener`. What is not Android's is in `android.java`: `android.java.util.Locale`. `getText` is `text`, unless
  there is another `text`. A constructor is `new`. The last line of each comment is what to search the documentation for.
- **Several with one name:** the plain name has the oldest, then the one with the fewest parameters, then the one with a text or an
  object: `set_text` takes a text. The others say what else they take: `set_text_with_resid`, `add_view_with_index`.
- **Objects** come as `jni.Owned<T>`, which is `linear`, and `get` lends them. What an object is besides its class:
  `button.get().as_view()`. A function that takes a view takes anything that is one. `jni.cast<android.widget.Button>(v)` asks.
- **None:** what Android marks as such is an `Option`, and what it says nothing about is one when it comes back. Where that is
  plainly wrong, `gen/android/nulls.txt` says so. A listener can always be `.None`.
- **Texts** are `str`, for `String` and for `CharSequence`. For a text with several looks there is a second function:
  `set_text_styled` takes a `SpannableString`.
- **Enums of Java** are enums. One that a newer Android gives and that has no name here is `None`. Android's many whole numbers
  with names are constants: `android.view.View.GONE`.
- **Arrays** of numbers are slices; `mut` marks those that Java writes to. Fields are functions: `rect.left()`, `rect.set_left(3)`.
- **Calls in a row**, as with a `Builder`, are single calls here. What only gives back its own object gives nothing.
- **What Java throws:** what is in its signature is `fails { jni.Thrown }`. Everything else is a mistake of the program and ends the
  app, with the whole trace. `try jni.attempt() { … }` keeps the first one instead, and nothing is called after it.
- **A service of the system:** `context.service<android.content.ClipboardManager>()`.

### Listeners and classes of one's own

A listener with one method has a short way, `view.on_click(CLICK)`. Other interfaces and classes say what is heard:

```blood
let watcher = android.text.TextWatcher.hearing(android.text.TextWatcherHears { on_text_changed: TYPED })
let own = android.view.View.hearing(activity, android.view.ViewHears { on_measure: SIZED, on_draw: PAINTED })

TYPED => { let (text, start, before, count) = android.text.TextWatcher.on_text_changed_from(signal) }
SIZED => {
    let v: android.view.View = jni.sender(signal)
    v.set_measured_dimension(300, 200)
    signal.done()
}
```

`…_from(signal)` has what came with it, good for as long as the closure runs. `super_on_measure` does what Android's class does.
`gen/android/classes.txt` says which classes can be extended, and which methods are heard besides those that begin with `on`.
`hear`, for one `Activity.hear`, is for objects that Android makes itself.

### Older systems

Programs run on Android 9. What came later asks for it, and does not compile where nobody has looked:

```blood
try { provide { jni.Api31.Checked } { view.set_render_effect(.Some(blur.get())) } } catch { jni.TooOld { .. } => {} }
```

The numbers are Android's own, from 29 to 35. Each stands for that version alone. Constants do not ask, their comments say since when.

### Which classes

`gen/android/classes.txt` lists them, and `gen/android/generate.sh` writes the package again. A class that is not there is a `jni.Object`,
and the comment says what it is. To add one is one line. `skipped.tsv` has what was left out: methods with arrays of arrays.

## Libraries of AndroidX and Google

Each is a package of its own beside `android`, and has Java's names: `androidx.work.WorkManager`. All that is said above holds for them.

| package | what for |
|---|---|
| `androidx_core` | `…Compat`: what Android has only on newer systems. `Lifecycle`, `LiveData`, `Consumer`, which the others ask for |
| `androidx_window` | the size of the window, folding phones, two activities beside each other |
| `androidx_credentials` | passkeys, passwords, signing in with Google |
| `androidx_work` | work that is done later, also after the app or the phone was started anew |
| `androidx_browser` | a page in the user's browser within the app |
| `androidx_media3` | films and music, also with the screen off. What the library itself calls unstable is left out |
| `androidx_camera` | the camera: what it sees, pictures, films |
| `play_tasks` `gms_base` | what Google's libraries answer with, and whether the phone has Google's services |
| `play_review` `play_update` `play_billing` | asking for a review, a newer version while the app is used, buying within it |
| `gms_location` | where the phone is, by all it knows, and whether its user walks or drives |
| `firebase_messaging` | messages from a server |
| `mlkit_barcode` | reading bar codes and QR codes, on the phone itself |

An app names the package in its `deps`, and that is all. `verx pack` or `scripts/android.py` fetches what `maven.tsv` of the package lists, looks whether
each file has the hash it had when the bindings were written, puts the manifests and pictures of the libraries into the app, and leaves out
what is not used with R8. An app with all of them is 10 MB: half of it is what reads bar codes, and without that, media, camera and messages it is 2.3 MB. One without any has nothing of this, and is packed as before.

```blood
androidx.work.Worker.hear(androidx.work.WorkerHears { do_work: WORKS })?

let class_ = jni.class("blood.sub.androidx.work.Worker")?
let how = androidx.work.OneTimeWorkRequestBuilder.new(class_.as_object())
…
WORKS => { …; signal.answer_object(jni.Handle.handle(result.get())) }
```

All are used once in `scripts/android/libraries`: `scripts/android.py test libraries`.

- **What waits in Kotlin**, a `suspend` function or a `Flow`, is not there. These libraries have a second way for Java, with a listener:
  `WindowInfoTrackerCallbackAdapter`, `credential_async`. `skipped.tsv` names those left out.
- **What a class needs of the system** comes from the library's own annotations, and what is only for the library itself is left out.
- **Arrays of objects** go in as `[jni.Ref]`, and come back as `jni.Array`, whose `at<T>(i)` gives one.
- **Services of a library** that Android starts itself, `FirebaseMessagingService` and `MediaSessionService`, get into the manifest when the
  program hears them. What a service in the foreground needs beside is a permission that the program names.
- **Services of Android itself** that it starts are named in a manifest of one's own, as `blood.sub.` and the Java name:
  `probes/android/fill_service` is a password manager. `probes/android/fill_form` is a form to try it with.
- **Firebase** is told by the program which project it is of: `FirebaseApp.initialize_app_with_options`. `google-services.json` is not read.
- **Another library** is a line in `gen/android/libraries.tsv` and a list of classes in `gen/android/libraries/`, where `a/b/*` is all of a
  package. Then `scripts/android_libraries.py resolve`, which finds out the versions as Gradle does, for all at once, and `generate.sh`.
- A manifest of one's own, `--manifest`, does not go with libraries yet.

## How an app starts

1. The app file has the program, `lib/arm64-v8a/libapp.so`, and a `classes.dex` of 4 KB for `hello`. The manifest names
   `blood.runtime.BloodApplication` as the application, and `blood.runtime.BloodActivity` or an app's own class as the activity.
   Loading any of these classes loads the program.
2. When Android calls `onCreate` of the application, the program is put at the front of the main thread's queue. So `app_main`
   runs once the process is ready, and before the first activity. This is the place to say what is heard.
3. `jni.Loop.run` runs Java's loop from within. It never ends, so the program stays where it is and the closure can change
   all that is around it, as on the other systems. Android's log warns of this once, "Loop again", and that is all.
   For tests there is `jni.Loop.turn(ms, first, f)`: `first` does something, `f` hears what that and the system bring about for so
   many milliseconds, and the program goes on after it.
4. Android makes the activity itself, and what it does comes as signals.

With another application in the manifest, the app ends at the start and says why. A `ContentProvider` is made before 2, so its
`onCreate` is heard late; what others ask of it waits for the program.

## Classes that Blood answers for

This is what lies below `hearing`. A class is described by a stub, a file of a few lines. The generator writes those of the
bindings, `jni/stubs` has two by hand, and an app's own, for a class that is not in the list, are in its folder `stubs`:

```
class dev/blood/live/Meter
super android/view/View
ctor (Landroid/content/Context;)V
method onMeasure (II)V on_measure own
method onDraw (Landroid/graphics/Canvas;)V on_draw super
```

`iface` names an interface. Without the generated package the program makes an object and says which number each method comes with; what it does not name
does what it does in the class above:

```blood
let heard = jni.heard_by(meter, [("onMeasure", MEASURED), ("onDraw", DRAWN)])?
let v = meter.make(c"(JLandroid/content/Context;)V", [.heard(heard), .object(activity)])?
```

- **`Class.hear`** is for objects that Android makes itself, such as activities and services. They have one list for the class.
- **`set_state`** keeps a number with an object, and `signal.state` brings it.

The last word of a method says what becomes of the parent's:

| | the parent's method | if the closure is at work already |
|---|---|---|
| `super` | is called first, as Android wants of `onCreate`. What it gives holds unless the closure answers | the signal waits |
| `own` | is called unless the closure answers, with `answer` or `done` | it is called, and the closure hears nothing |
| `abstract` | there is none, as for an interface. Nothing or 0 is given unless the closure answers | the signal waits, and 0 is given |
| `waited` | as `abstract` | the same, but another thread waits until the closure has answered, up to ten seconds |
| `yes` | as `abstract`, but true is given unless the closure answers | the signal waits, and true is given: a busy program agrees. Only for what a program is asked about its own call, as `onCreateActionMode` within `start_action_mode` |

The closure is at work while it calls Java. If Java calls back at once and needs an answer, as a `Comparator` or the measuring of
a view that the program measures itself, then the last column holds.

JNI does not tell a function which method it is called for, so `runtime.c` has 4096 small functions that differ only in their
number. All the methods of the classes that an app loads have to fit in these.

## What the script writes into the manifest

It looks into the library that was built. Each `android.permission.…` that the program names is asked for in the manifest. When it
has `blood.runtime.BloodFiles`, the provider for lent files is there as `<the app>.files`; when it has the class of a receiver, that is
there too. Neither is open to other apps, but for the files that are lent to them. Apps are built with `--release`; `--dev` is for looking for a mistake.

## Pictures in the package

- `icon.png` in the folder of the program, a square of 1024, or `--icon FILE.png`, is the picture of the app, as for `mx`.
- What is in its folder `res` goes with the app as Android's resources. `mipmap-anydpi-v26/ic_launcher.xml` is a picture that takes the form
  of the others on the phone, and `drawable/ic_notice.xml` the white one beside notifications: `probes/abilities/cmd/android` has both.
- `ui_android.picture_named("NAME")` is the number of `res/drawable/NAME`, for what the system draws itself.

## Packing, and mbt-xtool

`gen/android/hostgen` is a program for the machine that packs. It takes what MBT's `JniHostGen` takes, so that `mx` can run it
in the same place when it takes over the packing:

| | |
|---|---|
| `JNI_HOST_DIR` | where the `.class` files go, those of stubs into `stubs/` |
| `JNI_LIB_NAME` | the library to load, here `app` |
| `JNI_STUBS` | the `.stub` files, with a space between them. The format is MBT's |
| `JNI_USED_BY` | only here, and may be missing: the `.so` and the manifest. A stub that neither names is left out |

`d8` turns the classes into `classes.dex`, or R8 where there are libraries, and the rest is as for any app: `aapt2`, the library stored at 16 KB, `apksigner`.
`scripts/android.py` does this for now. What `mx` has to know that differs from an app of MBT: the names in the manifest, and
that there is no Java to compile. The constructors differ too: here the first argument for the program is what is heard, so
the classes of one do not work with the runtime of the other.

## Objects, calls and errors

- `jni.Owned<T>` is one reference, and `linear`: the compiler wants each released once. All are global references, so they are good
  on every thread and for as long as wanted. What comes with a signal is a `Ref`, only for as long as the closure runs;
  `jni.keep` makes it last.
- **What Java throws** is `fails { jni.Thrown }`, with what it says of itself. It is caught after each call.
- **What Android throws**, for one because `onCreate` was not passed on, ends the app as it would in Java, with the whole trace.
- **A trap in Blood** ends the app as a crash, and its text is in the report. Without this the process would just end, and
  Android would start it again, for ever.
- **Threads:** any thread may call Java. Methods called on another thread come to the closure on the main one, later. Those of a
  `ContentProvider` are `waited`: whoever asks gets the closure's answer. A thread of
  Blood may use all of the bindings, as `jni.Runtime` is `shareable`; only views and what is heard belong to the main one, as in Java.
  `jni.Anywhere` and `jni.Pipes` need no bindings: `jni.open_address("content://…")`, reading what it gives, and waking the loop.
- **Work in the background** is `ui_android.run_with`, see `probes/abilities/cmd/android`. Say `ui_android.only_waits()` after the
  `fork` that serves it. Blood's pool of threads counts whoever forks as at work until its next `join`, and looks after itself a hundred
  times a second meanwhile: an app that did nothing used half a processor in the emulator, and uses 0.5 % of one now.
- **Texts** are turned from UTF-8 to UTF-16 and back; what JNI calls UTF-8 is something else. Half a pair becomes `�`.
- What the program writes to its output is in `logcat` under `blood`.

## Checked

The emulator says "x86-64" when a program asks for the processor, though it runs the program as arm64. Blood shapes what it says to the
system by that answer, and could write no file there; `jni/uname.c` answers with what the library was made for.

On Android 15 (x86-64, which translates arm64), in the emulator, with JNI's own checks on, which `debuggable` brings: the 65 checks of
`scripts/android/live`, `hello` by hand, and once that every stub loads. The runtime alone was tried on Android 13 (arm64) as well, the
generated package was not. Not tried: a real phone, Android 9 to 12.

## What is missing

- **Arrays of objects**, but for texts.
- **Lists that a `ContentProvider` gives** are made with `MatrixCursor`; other cursors of one's own are not there.
