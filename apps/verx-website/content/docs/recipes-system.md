---
title: Notifications, links and background work
category: Recipes
order: 4
description: Send notifications, open your app from a link, save before the app is closed, and keep working in the background.
---
Short solutions that involve the operating system. Each uses a service from [platform services](/docs/platform-services), which you provide in `cmd/`. Add the package of the service, such as `notices`, to the `deps` in `app/package.blood`, and that of its implementation, such as `notices_apple`, to those of the entry package.

## Send a notification

```blood whole
namespace reminds

pub struct Model { opened: str = "" }
pub enum Msg { Remind, News, Opened(str) }
pub enum Act { Post, Look }

/// On the main thread.
pub fn perform(act: Act) -> Option<Msg> needs { notices.Notices } {
    match act {
        .Post => {
            notices.Notices.post(notices.Notice { id: "tea", title: "Tea is ready", body: "It has been steeping for four minutes.", actions: [("more", "One more minute")] })
            .None
        }
        .Look => {
            let msg: Option<Msg> = .None
            for n in notices.Notices.news() { if n is .Opened(id) { msg = .Some(.Opened(id.clone())) } }
            msg
        }
    }
}

impl ui.Component<Msg, Act> for Model {
    fn view(_m: Model, mut u: ui.Ui) -> Option<Msg> {
        if u.rang(notices.NEWS) { return .Some(.News) }
        if ui_kit.button(mut u, ui_kit.Button { label: "Remind me" }) { .Some(.Remind) } else { .None }
    }
    fn update(mut m: Model, move msg: Msg, mut todo: ui_host.Todo<Act>) {
        match move msg {
            .Remind => todo.cmds.push(.Post)
            .News => todo.cmds.push(.Look)
            .Opened(id) => m.opened = id
        }
    }
}

test "a notification is posted" {
    provide { notices.Notices.Memory } {
        let _ = perform(.Post)
        assert notices.Notices.news() == [.Shown("tea")]
    }
}
```

- The first notification makes the system ask the user for permission, where it wants that. Post it after an action that explains it, not at launch.
- If the user refuses, the news contains `.Not(id, trouble)` with the reason.
- A notification with the same `id` replaces the old one.
- Always read `news()` when the bell rings, even if you do not care about the result: on some systems the next step of showing it happens there.

To show it later, also when the app is not running, plan it:

```blood
notices.Notices.plan(tea, .After { seconds: 240 })
notices.Notices.plan(standup, .Weekly { day: 1, hour: 9, minute: 30 })   // Mondays, by the user's clock
```

- `planned()` returns the ids of those still to come. `remove(id)` cancels one.
- A click can start the app. The first `news()` then has it, so read it at the start as well.
- Planning works on Apple platforms, Android and Windows. On Linux and in a browser `news()` says `.Not`. An iPhone keeps 64 planned notifications at most.
- Android shows a planned notification some minutes late at times, to save the battery. After the phone was restarted, the plans go on once the app was opened. For an alarm clock, provide `notices_android.ThroughRestarts` instead of `System`: Android then starts the app in the background after a restart, and the app has the permission `RECEIVE_BOOT_COMPLETED`. Pack such an app with verx 0.17.1 or newer.
- Windows repeats a notification for 60 days if it comes daily and for 26 weeks if it comes weekly. Opening the app extends this. If nobody opens it for that long, no more come.

| System | Provide | Note |
| --- | --- | --- |
| macOS, iOS | `notices_apple.Un` | Provide it before the window opens, so that a click that started the app is heard |
| Windows | `notices_toast.Toasts("Tea")` | The name is shown to the user |
| Linux | `notices_fdo.Bus` | Needs the notification service of the desktop. Not in a Flatpak yet |
| Android | `notices_android.System` | Permission is asked for from Android 13 |
| Web | the browser's notifications | No buttons, and no answer after the page is closed |

## Open the app from a link

**1. Register a URL scheme** in `verx.jsonc`. For Apple platforms:

```json
"apple": {
  "ios": { "info_plist": {
    "CFBundleURLTypes": [{ "CFBundleURLName": "org.example.tasks", "CFBundleURLSchemes": ["tasks"] }]
  } }
}
```

**2. Receive the address.** `u.opened()` returns it, also if the link started the app:

```blood
if u.opened() is .Some(url) { msg = .Some(.Opened(url)) }
```

**3. Go to the page** in `update`. `nav.open` takes an address of your pages and returns `false` if there is none:

```blood
.Opened(url) => if !m.nav.open<Screen>(url) { m.wrong = "This link leads nowhere." }
```

Try it in the simulator:

```sh
xcrun simctl openurl booted "tasks:///tasks/7"
```

Anyone can create a link. Treat its content like input from a stranger: show the page, and ask before you delete or send something.

## Open a file with your app

Files that the user opens with your app arrive in `u.opened()` too. `file_panel.File.opened(address)` turns the address into a `File`, or returns nothing if it is an ordinary link. Declare the types you can open under `CFBundleDocumentTypes` in the same `info_plist`.

## Share something, or open a web page

```blood
let _ = outward.Outward.open("https://verx.app")
let id = outward.Outward.share(outward.Shared { title: "Tea", address: "https://example.org/tea" })?
```

Linux has no share sheet. `open` returns `false` if no app can open the address.

## Save before the app is closed

A phone can stop your app a few seconds after the user leaves it. `u.presence()` tells you when that happens:

```blood
if u.presence() == .Some(.Away) { msg = .Some(.Leaving) }      // in update: todo.work.push(.Save(…))
```

Work from `todo.work` that you ask for at this moment is completed; Verx asks the system for the time it needs. Jobs from `wants` depend on the model, so they continue or stop as it says.

To return to the same page after the system has closed the app, keep the position with `u.resumes`:

```blood
if u.resumes(m.nav.written()) is .Some(text) { msg = .Some(.Resume(text)) }     // in update: m.nav = routes.Nav.read<Screen>(text)
```

It is given back only if the *system* ended the app, not if the user did.

## Keep working in the background

What is possible depends on the system, and phones are strict:

| System | While the app is not visible |
| --- | --- |
| macOS, Windows, Linux | The app keeps running. With `u.tray` it can stay in the menu bar or the tray without a window |
| iOS | A few seconds to finish. Longer only for certain purposes, such as audio with `"UIBackgroundModes": ["audio"]` |
| Android | A short time. Longer with a foreground service, which the service [playing](/api/playing) starts for audio |
| Web | The page is slowed down, and stops when it is closed |

Periodic background tasks on iOS and Android, such as syncing at night, are not supported yet.

For uploads that must not be lost, use a queue on disk: [`fx.jobs`](/docs/fx) continues when the app is started again.

## Open the app at login

On macOS, `computer.open_at_login(true)` registers the app, and `computer.at_login()` says whether it is registered. The app has to be packaged. Always give the user a switch for it.