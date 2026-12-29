# Controls of your own in the browser

A control that an app brings itself (`u.own`) is three packages: `maps` has the line for the view and the types, and knows no system; `maps_appkit`, `maps_uikit` and `maps_web` make it.
The first is the same everywhere and goes into the guest. This page is about the last one. A whole one is `e2e/own_controls/app`, `e2e/own_controls/web` and `e2e/own_controls/cmd/guest`.

```blood
pub const STARS: ui_host.Own<Look, Said> = ui_host.Own.named("dev.blood.stars")

u.own(STARS, Look { name: "Soup", stars: m.stars }, "p-2 rounded-lg")
if u.own_said(STARS) is .Some(.Rated(n)) { msg = .Some(.Rated(n)) }
```

## The types

`own_trial_web/types.blood` names the two types, and `scripts/web.py types own_trial_web` writes `kinds.gen.ts` from them: interfaces, what reads and writes their bytes, and `KIND`.

```blood
@derive(web_types.Told)
service Stars { fn look(v: own_trial.Look); fn said(v: own_trial.Said) }

pub fn main() -> u8 needs { std.sys.Stdio } { web_types.print_own(own_trial.STARS.name, own_trial.STARS.shape(), Stars.lines()) }
```

Run it again whenever a type changes. One that was forgotten does no harm: the number of the types is another then, the app hears that there is no such control, and the console says which file is old.

## The element

A custom element, so whatever is written for the browser fits in, also a component of React or Vue.

```ts
class Stars extends HTMLElement {
  set look(look: OwnTrialLook) { … }                                                       // before it is in the page, and whenever the value is another one
  …  this.dispatchEvent(new CustomEvent<OwnTrialSaid>('said', { detail: { is: 'Rated', 0: 4 } }))
}
own(KIND, Stars, { keys: true, sizes: true })
```

- `dev.blood.stars` is the element `dev-blood-stars`. It lies in a box of ours: place, size, border, corners, opacity and movement are that of the box, and the element fills it.
- `sizes`: where the class of the app gives no size it is as large as what is in it. Without `sizes` it is 300 × 150 then, like an `iframe`.
- `keys`: while it has the keyboard every key without Command is its own, also Escape and the arrows.
- `disconnectedCallback` is the end of it. When the app moves it elsewhere in the page, it stays the same element.
- Our own elements cannot be put into it.

`APP_guest/own.ts` imports the elements of an app. `scripts/web.py` puts it in front of ours, so they are there before the app begins, in a whole page and in `<blood-app>`.
Both folders have a small `tsconfig.json` that says where `ui_web/…` is.

## What nobody makes

`u.has_own(STARS)` is false, and the app can show something else. If it declares the control all the same, the console says so once, and on `localhost` its place has a dashed line and its name.
A server never knows: it writes the empty box, and the browser fills it.
