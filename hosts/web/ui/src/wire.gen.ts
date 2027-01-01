// The types of what crosses between a guest and the browser, and their bytes.
//
// Written by gen/web from the types of the packages. Do not edit: gen/web/generate.sh
import { type Answers, type Reader, told, type Writer } from './bytes.ts'

// The kinds of nodes that have a number of their own: `ui_host.fixed_kind`.
export const KINDS: Record<number, string> = {
  0: 'fragment',
  1: 'root',
  2: 'vstack',
  3: 'hstack',
  4: 'zstack',
  5: 'grid',
  6: 'scroll',
  7: 'spacer',
  8: 'divider',
  9: 'popover',
  10: 'label',
  11: 'paragraph',
  12: 'icon',
  13: 'image',
  14: 'button',
  15: 'row_button',
  16: 'link',
  17: 'form',
  18: 'checkbox',
  19: 'switch',
  20: 'segmented',
  21: 'menu_button',
  22: 'search_field',
  23: 'text_field',
  24: 'slider',
  25: 'progress',
  26: 'refresh_control',
  31: 'heading:1',
  32: 'heading:2',
  33: 'heading:3',
  34: 'heading:4',
  35: 'heading:5',
  36: 'heading:6',
  40: 'landmark:main',
  41: 'landmark:nav',
  42: 'landmark:header',
  43: 'landmark:footer',
  44: 'landmark:aside',
  45: 'landmark:section',
  46: 'landmark:article',
  47: 'landmark:search',
}

// platform.Os
const namesPlatformOs = ['MacOs', 'Ios', 'WatchOs', 'TvOs', 'VisionOs', 'Android', 'Windows', 'Linux', 'Web'] as const
export type PlatformOs = typeof namesPlatformOs[number]
export function takePlatformOs(r: Reader): PlatformOs { return namesPlatformOs[r.tag()] ?? r.wrong('platform.Os') }
export function putPlatformOs(w: Writer, x: PlatformOs) { w.tag(namesPlatformOs.indexOf(x)) }

// platform.Kind
const namesPlatformKind = ['Phone', 'Tablet', 'Desktop', 'Tv', 'Watch', 'Headset'] as const
export type PlatformKind = typeof namesPlatformKind[number]
export function takePlatformKind(r: Reader): PlatformKind { return namesPlatformKind[r.tag()] ?? r.wrong('platform.Kind') }
export function putPlatformKind(w: Writer, x: PlatformKind) { w.tag(namesPlatformKind.indexOf(x)) }

// platform.Version
export interface PlatformVersion { major: bigint, minor: bigint, patch: bigint }
export function takePlatformVersion(r: Reader): PlatformVersion { return { major: r.i64(), minor: r.i64(), patch: r.i64() } }
export function putPlatformVersion(w: Writer, x: PlatformVersion) { w.i64(x.major); w.i64(x.minor); w.i64(x.patch) }

// platform.Desk
const namesPlatformDesk = ['Unknown', 'Gnome', 'Kde', 'Other'] as const
export type PlatformDesk = typeof namesPlatformDesk[number]
export function takePlatformDesk(r: Reader): PlatformDesk { return namesPlatformDesk[r.tag()] ?? r.wrong('platform.Desk') }
export function putPlatformDesk(w: Writer, x: PlatformDesk) { w.tag(namesPlatformDesk.indexOf(x)) }

// platform.Platform
export interface PlatformPlatform { os: PlatformOs, kind: PlatformKind, version: PlatformVersion, build: bigint, desk: PlatformDesk }
export function takePlatformPlatform(r: Reader): PlatformPlatform { return { os: takePlatformOs(r), kind: takePlatformKind(r), version: takePlatformVersion(r), build: r.i64(), desk: takePlatformDesk(r) } }
export function putPlatformPlatform(w: Writer, x: PlatformPlatform) { putPlatformOs(w, x.os); putPlatformKind(w, x.kind); putPlatformVersion(w, x.version); w.i64(x.build); putPlatformDesk(w, x.desk) }

// ui_host.Keycaps
const namesUiHostKeycaps = ['Signs', 'Words'] as const
export type UiHostKeycaps = typeof namesUiHostKeycaps[number]
export function takeUiHostKeycaps(r: Reader): UiHostKeycaps { return namesUiHostKeycaps[r.tag()] ?? r.wrong('ui_host.Keycaps') }
export function putUiHostKeycaps(w: Writer, x: UiHostKeycaps) { w.tag(namesUiHostKeycaps.indexOf(x)) }

// ui_host.Stylus
export interface UiHostStylus { pressure: number, tilt_x: number, tilt_y: number, eraser: boolean }
export function takeUiHostStylus(r: Reader): UiHostStylus { return { pressure: r.f64(), tilt_x: r.f64(), tilt_y: r.f64(), eraser: r.bool() } }
export function putUiHostStylus(w: Writer, x: UiHostStylus) { w.f64(x.pressure); w.f64(x.tilt_x); w.f64(x.tilt_y); w.bool(x.eraser) }

// ui_host.Held
export interface UiHostHeld { cmd: boolean, ctrl: boolean, alt: boolean, shift: boolean, clicks: bigint, pen: UiHostStylus | null }
export function takeUiHostHeld(r: Reader): UiHostHeld { return { cmd: r.bool(), ctrl: r.bool(), alt: r.bool(), shift: r.bool(), clicks: r.i64(), pen: r.maybe(() => takeUiHostStylus(r)) } }
export function putUiHostHeld(w: Writer, x: UiHostHeld) { w.bool(x.cmd); w.bool(x.ctrl); w.bool(x.alt); w.bool(x.shift); w.i64(x.clicks); w.maybe(x.pen, x => putUiHostStylus(w, x)) }

// ui_host.Frame
export interface UiHostFrame { x: number, y: number, width: number, height: number }
export function takeUiHostFrame(r: Reader): UiHostFrame { return { x: r.f64(), y: r.f64(), width: r.f64(), height: r.f64() } }
export function putUiHostFrame(w: Writer, x: UiHostFrame) { w.f64(x.x); w.f64(x.y); w.f64(x.width); w.f64(x.height) }

// ui_host.Screen
export interface UiHostScreen { id: string, name: string, x: number, y: number, width: number, height: number, room: UiHostFrame, scale: number, hertz: number, is_main: boolean, is_here: boolean }
export function takeUiHostScreen(r: Reader): UiHostScreen { return { id: r.str(), name: r.str(), x: r.f64(), y: r.f64(), width: r.f64(), height: r.f64(), room: takeUiHostFrame(r), scale: r.f64(), hertz: r.f64(), is_main: r.bool(), is_here: r.bool() } }
export function putUiHostScreen(w: Writer, x: UiHostScreen) { w.str(x.id); w.str(x.name); w.f64(x.x); w.f64(x.y); w.f64(x.width); w.f64(x.height); putUiHostFrame(w, x.room); w.f64(x.scale); w.f64(x.hertz); w.bool(x.is_main); w.bool(x.is_here) }

// ui_host.Surroundings
export interface UiHostSurroundings { width: number, height: number, safe: [number, number, number, number], platform: PlatformPlatform, calm: boolean, strong: boolean, text: number, by_touch: boolean, keycaps: UiHostKeycaps, holding: UiHostHeld, screens: Array<UiHostScreen>, keyboard: number | null, keys_room: [number, number] | null, buttons: number, buttons_after: number, bars: boolean, heads: boolean, sent: bigint, count: bigint }
export function takeUiHostSurroundings(r: Reader): UiHostSurroundings { return { width: r.f64(), height: r.f64(), safe: [r.f64(), r.f64(), r.f64(), r.f64()] as [number, number, number, number], platform: takePlatformPlatform(r), calm: r.bool(), strong: r.bool(), text: r.f64(), by_touch: r.bool(), keycaps: takeUiHostKeycaps(r), holding: takeUiHostHeld(r), screens: r.many(() => takeUiHostScreen(r)), keyboard: r.maybe(() => r.f64()), keys_room: r.maybe(() => [r.f64(), r.f64()] as [number, number]), buttons: r.f64(), buttons_after: r.f64(), bars: r.bool(), heads: r.bool(), sent: r.u64(), count: r.u64() } }
export function putUiHostSurroundings(w: Writer, x: UiHostSurroundings) { w.f64(x.width); w.f64(x.height); (w.f64(x.safe[0]), w.f64(x.safe[1]), w.f64(x.safe[2]), w.f64(x.safe[3])); putPlatformPlatform(w, x.platform); w.bool(x.calm); w.bool(x.strong); w.f64(x.text); w.bool(x.by_touch); putUiHostKeycaps(w, x.keycaps); putUiHostHeld(w, x.holding); w.many(x.screens, x => putUiHostScreen(w, x)); w.maybe(x.keyboard, x => w.f64(x)); w.maybe(x.keys_room, x => (w.f64(x[0]), w.f64(x[1]))); w.f64(x.buttons); w.f64(x.buttons_after); w.bool(x.bars); w.bool(x.heads); w.u64(x.sent); w.u64(x.count) }

// guest_ui.Seen
export interface GuestUiSeen { uid: bigint, width: number, height: number, inner: number, offset: number, goal: number | null, smooth: boolean, end: boolean, near: boolean }
export function takeGuestUiSeen(r: Reader): GuestUiSeen { return { uid: r.u64(), width: r.f64(), height: r.f64(), inner: r.f64(), offset: r.f64(), goal: r.maybe(() => r.f64()), smooth: r.bool(), end: r.bool(), near: r.bool() } }
export function putGuestUiSeen(w: Writer, x: GuestUiSeen) { w.u64(x.uid); w.f64(x.width); w.f64(x.height); w.f64(x.inner); w.f64(x.offset); w.maybe(x.goal, x => w.f64(x)); w.bool(x.smooth); w.bool(x.end); w.bool(x.near) }

// ui_host.Berth
export interface UiHostBerth { uid: bigint, named: bigint, x: number, y: number }
export function takeUiHostBerth(r: Reader): UiHostBerth { return { uid: r.u64(), named: r.u64(), x: r.f64(), y: r.f64() } }
export function putUiHostBerth(w: Writer, x: UiHostBerth) { w.u64(x.uid); w.u64(x.named); w.f64(x.x); w.f64(x.y) }

// ui_host.Selected
export interface UiHostSelected { uid: bigint, named: bigint, from: bigint, to: bigint }
export function takeUiHostSelected(r: Reader): UiHostSelected { return { uid: r.u64(), named: r.u64(), from: r.u64(), to: r.u64() } }
export function putUiHostSelected(w: Writer, x: UiHostSelected) { w.u64(x.uid); w.u64(x.named); w.u64(x.from); w.u64(x.to) }

// ui_host.GpuHere
export interface UiHostGpuHere { era: bigint, room: bigint }
export function takeUiHostGpuHere(r: Reader): UiHostGpuHere { return { era: r.u64(), room: r.u64() } }
export function putUiHostGpuHere(w: Writer, x: UiHostGpuHere) { w.u64(x.era); w.u64(x.room) }

// guest_ui.Sight
export interface GuestUiSight { around: UiHostSurroundings, holds_boxes: boolean, seen: Array<GuestUiSeen>, berths: Array<UiHostBerth>, selections: Array<UiHostSelected>, gateways: Array<string>, focus: Array<bigint>, grip: Array<bigint>, knows_gpu: boolean, own: Array<[string, boolean]>, gpu: UiHostGpuHere | null }
export function takeGuestUiSight(r: Reader): GuestUiSight { return { around: takeUiHostSurroundings(r), holds_boxes: r.bool(), seen: r.many(() => takeGuestUiSeen(r)), berths: r.many(() => takeUiHostBerth(r)), selections: r.many(() => takeUiHostSelected(r)), gateways: r.many(() => r.str()), focus: r.many(() => r.u64()), grip: r.many(() => r.u64()), knows_gpu: r.bool(), own: r.many(() => [r.str(), r.bool()] as [string, boolean]), gpu: r.maybe(() => takeUiHostGpuHere(r)) } }
export function putGuestUiSight(w: Writer, x: GuestUiSight) { putUiHostSurroundings(w, x.around); w.bool(x.holds_boxes); w.many(x.seen, x => putGuestUiSeen(w, x)); w.many(x.berths, x => putUiHostBerth(w, x)); w.many(x.selections, x => putUiHostSelected(w, x)); w.many(x.gateways, x => w.str(x)); w.many(x.focus, x => w.u64(x)); w.many(x.grip, x => w.u64(x)); w.bool(x.knows_gpu); w.many(x.own, x => (w.str(x[0]), w.bool(x[1]))); w.maybe(x.gpu, x => putUiHostGpuHere(w, x)) }

// guest_ui.Hop
export interface GuestUiHop { uid: bigint, hears: number, button: boolean, spot: [number, number] | null }
export function takeGuestUiHop(r: Reader): GuestUiHop { return { uid: r.u64(), hears: r.u32(), button: r.bool(), spot: r.maybe(() => [r.f64(), r.f64()] as [number, number]) } }
export function putGuestUiHop(w: Writer, x: GuestUiHop) { w.u64(x.uid); w.u32(x.hears); w.bool(x.button); w.maybe(x.spot, x => (w.f64(x[0]), w.f64(x[1]))) }

// ui_core.PanPhase
const namesUiCorePanPhase = ['Start', 'Move', 'End', 'Cancel'] as const
export type UiCorePanPhase = typeof namesUiCorePanPhase[number]
export function takeUiCorePanPhase(r: Reader): UiCorePanPhase { return namesUiCorePanPhase[r.tag()] ?? r.wrong('ui_core.PanPhase') }
export function putUiCorePanPhase(w: Writer, x: UiCorePanPhase) { w.tag(namesUiCorePanPhase.indexOf(x)) }

// ui_core.PanGesture
export interface UiCorePanGesture { x0: number, y0: number, move_x: number, move_y: number, dx: number, dy: number, vx: number, vy: number, active_touches: number }
export function takeUiCorePanGesture(r: Reader): UiCorePanGesture { return { x0: r.f64(), y0: r.f64(), move_x: r.f64(), move_y: r.f64(), dx: r.f64(), dy: r.f64(), vx: r.f64(), vy: r.f64(), active_touches: r.i32() } }
export function putUiCorePanGesture(w: Writer, x: UiCorePanGesture) { w.f64(x.x0); w.f64(x.y0); w.f64(x.move_x); w.f64(x.move_y); w.f64(x.dx); w.f64(x.dy); w.f64(x.vx); w.f64(x.vy); w.i32(x.active_touches) }

// ui_core.HostPropValue
export type UiCoreHostPropValue =
  | { is: 'Str', 0: string }
  | { is: 'Num', 0: number }
  | { is: 'Bool', 0: boolean }
  | { is: 'Bytes', 0: Uint8Array }
export function takeUiCoreHostPropValue(r: Reader): UiCoreHostPropValue {
  switch (r.tag()) {
    case 0: return { is: 'Str', 0: r.str() }
    case 1: return { is: 'Num', 0: r.f64() }
    case 2: return { is: 'Bool', 0: r.bool() }
    case 3: return { is: 'Bytes', 0: r.bytes() }
    default: return r.wrong('ui_core.HostPropValue')
  }
}
export function putUiCoreHostPropValue(w: Writer, x: UiCoreHostPropValue) {
  switch (x.is) {
    case 'Str': w.tag(0); w.str(x[0]); break
    case 'Num': w.tag(1); w.f64(x[0]); break
    case 'Bool': w.tag(2); w.bool(x[0]); break
    case 'Bytes': w.tag(3); w.bytes(x[0]); break
  }
}

// ui_core.HostEvent
export type UiCoreHostEvent =
  | { is: 'Press' }
  | { is: 'PressIn' }
  | { is: 'PressOut' }
  | { is: 'Hover', 0: boolean }
  | { is: 'Focus', 0: boolean }
  | { is: 'QuietFocus' }
  | { is: 'Retired' }
  | { is: 'Edit', 0: string }
  | { is: 'ChangeBool', 0: boolean }
  | { is: 'ChangeStr', 0: string }
  | { is: 'ChangeNum', 0: number }
  | { is: 'Dismiss' }
  | { is: 'KeyDown', 0: string }
  | { is: 'Scroll', 0: number, 1: number }
  | { is: 'Refresh' }
  | { is: 'PointerDown', 0: number, 1: number, 2: number }
  | { is: 'PointerMove', 0: number, 1: number, 2: number }
  | { is: 'PointerUp', 0: number, 1: number, 2: number }
  | { is: 'PointerCancel' }
  | { is: 'Pan', 0: UiCorePanPhase, 1: UiCorePanGesture }
  | { is: 'Custom', 0: string, 1: Array<UiCoreHostPropValue> }
export function takeUiCoreHostEvent(r: Reader): UiCoreHostEvent {
  switch (r.tag()) {
    case 0: return { is: 'Press' }
    case 1: return { is: 'PressIn' }
    case 2: return { is: 'PressOut' }
    case 3: return { is: 'Hover', 0: r.bool() }
    case 4: return { is: 'Focus', 0: r.bool() }
    case 5: return { is: 'QuietFocus' }
    case 6: return { is: 'Retired' }
    case 7: return { is: 'Edit', 0: r.str() }
    case 8: return { is: 'ChangeBool', 0: r.bool() }
    case 9: return { is: 'ChangeStr', 0: r.str() }
    case 10: return { is: 'ChangeNum', 0: r.f64() }
    case 11: return { is: 'Dismiss' }
    case 12: return { is: 'KeyDown', 0: r.str() }
    case 13: return { is: 'Scroll', 0: r.f64(), 1: r.f64() }
    case 14: return { is: 'Refresh' }
    case 15: return { is: 'PointerDown', 0: r.f64(), 1: r.f64(), 2: r.f64() }
    case 16: return { is: 'PointerMove', 0: r.f64(), 1: r.f64(), 2: r.f64() }
    case 17: return { is: 'PointerUp', 0: r.f64(), 1: r.f64(), 2: r.f64() }
    case 18: return { is: 'PointerCancel' }
    case 19: return { is: 'Pan', 0: takeUiCorePanPhase(r), 1: takeUiCorePanGesture(r) }
    case 20: return { is: 'Custom', 0: r.str(), 1: r.many(() => takeUiCoreHostPropValue(r)) }
    default: return r.wrong('ui_core.HostEvent')
  }
}
export function putUiCoreHostEvent(w: Writer, x: UiCoreHostEvent) {
  switch (x.is) {
    case 'Press': w.tag(0); break
    case 'PressIn': w.tag(1); break
    case 'PressOut': w.tag(2); break
    case 'Hover': w.tag(3); w.bool(x[0]); break
    case 'Focus': w.tag(4); w.bool(x[0]); break
    case 'QuietFocus': w.tag(5); break
    case 'Retired': w.tag(6); break
    case 'Edit': w.tag(7); w.str(x[0]); break
    case 'ChangeBool': w.tag(8); w.bool(x[0]); break
    case 'ChangeStr': w.tag(9); w.str(x[0]); break
    case 'ChangeNum': w.tag(10); w.f64(x[0]); break
    case 'Dismiss': w.tag(11); break
    case 'KeyDown': w.tag(12); w.str(x[0]); break
    case 'Scroll': w.tag(13); w.f64(x[0]); w.f64(x[1]); break
    case 'Refresh': w.tag(14); break
    case 'PointerDown': w.tag(15); w.f64(x[0]); w.f64(x[1]); w.f64(x[2]); break
    case 'PointerMove': w.tag(16); w.f64(x[0]); w.f64(x[1]); w.f64(x[2]); break
    case 'PointerUp': w.tag(17); w.f64(x[0]); w.f64(x[1]); w.f64(x[2]); break
    case 'PointerCancel': w.tag(18); break
    case 'Pan': w.tag(19); putUiCorePanPhase(w, x[0]); putUiCorePanGesture(w, x[1]); break
    case 'Custom': w.tag(20); w.str(x[0]); w.many(x[1], x => putUiCoreHostPropValue(w, x)); break
  }
}

// ui_host.Chord
export interface UiHostChord { cmd: boolean, ctrl: boolean, alt: boolean, shift: boolean, key: string }
export function takeUiHostChord(r: Reader): UiHostChord { return { cmd: r.bool(), ctrl: r.bool(), alt: r.bool(), shift: r.bool(), key: r.str() } }
export function putUiHostChord(w: Writer, x: UiHostChord) { w.bool(x.cmd); w.bool(x.ctrl); w.bool(x.alt); w.bool(x.shift); w.str(x.key) }

// ui_host.Presence
const namesUiHostPresence = ['Front', 'Beside', 'Away'] as const
export type UiHostPresence = typeof namesUiHostPresence[number]
export function takeUiHostPresence(r: Reader): UiHostPresence { return namesUiHostPresence[r.tag()] ?? r.wrong('ui_host.Presence') }
export function putUiHostPresence(w: Writer, x: UiHostPresence) { w.tag(namesUiHostPresence.indexOf(x)) }

// ui_host.Hotkey
const namesUiHostHotkey = ['Pressed', 'Refused'] as const
export type UiHostHotkey = typeof namesUiHostHotkey[number]
export function takeUiHostHotkey(r: Reader): UiHostHotkey { return namesUiHostHotkey[r.tag()] ?? r.wrong('ui_host.Hotkey') }
export function putUiHostHotkey(w: Writer, x: UiHostHotkey) { w.tag(namesUiHostHotkey.indexOf(x)) }

// ui_host.LineSize
export interface UiHostLineSize { width: number, above: number, below: number }
export function takeUiHostLineSize(r: Reader): UiHostLineSize { return { width: r.f64(), above: r.f64(), below: r.f64() } }
export function putUiHostLineSize(w: Writer, x: UiHostLineSize) { w.f64(x.width); w.f64(x.above); w.f64(x.below) }

// pixels.Pixels
export interface PixelsPixels { wide: bigint, high: bigint, dots: Uint8Array }
export function takePixelsPixels(r: Reader): PixelsPixels { return { wide: r.u64(), high: r.u64(), dots: r.bytes() } }
export function putPixelsPixels(w: Writer, x: PixelsPixels) { w.u64(x.wide); w.u64(x.high); w.bytes(x.dots) }

// ui_host.Leaving
const namesUiHostLeaving = ['Window', 'App'] as const
export type UiHostLeaving = typeof namesUiHostLeaving[number]
export function takeUiHostLeaving(r: Reader): UiHostLeaving { return namesUiHostLeaving[r.tag()] ?? r.wrong('ui_host.Leaving') }
export function putUiHostLeaving(w: Writer, x: UiHostLeaving) { w.tag(namesUiHostLeaving.indexOf(x)) }

// guest_ui.Heard
export type GuestUiHeard =
  | { is: 'Rang', 0: string }
  | { is: 'Opened', 0: string }
  | { is: 'Resumed', 0: string }
  | { is: 'Presence', 0: UiHostPresence }
  | { is: 'FullScreen', 0: boolean }
  | { is: 'Screens', 0: Array<UiHostScreen> }
  | { is: 'Key', 0: bigint, 1: UiHostHotkey }
  | { is: 'Chosen', 0: bigint, 1: string }
  | { is: 'Sized', 0: string, 1: Array<UiHostLineSize> }
  | { is: 'Rendered', 0: string, 1: PixelsPixels | null }
  | { is: 'ShortOfMemory' }
  | { is: 'Leaving', 0: UiHostLeaving }
  | { is: 'Given', 0: string }
export function takeGuestUiHeard(r: Reader): GuestUiHeard {
  switch (r.tag()) {
    case 0: return { is: 'Rang', 0: r.str() }
    case 1: return { is: 'Opened', 0: r.str() }
    case 2: return { is: 'Resumed', 0: r.str() }
    case 3: return { is: 'Presence', 0: takeUiHostPresence(r) }
    case 4: return { is: 'FullScreen', 0: r.bool() }
    case 5: return { is: 'Screens', 0: r.many(() => takeUiHostScreen(r)) }
    case 6: return { is: 'Key', 0: r.u64(), 1: takeUiHostHotkey(r) }
    case 7: return { is: 'Chosen', 0: r.u64(), 1: r.str() }
    case 8: return { is: 'Sized', 0: r.str(), 1: r.many(() => takeUiHostLineSize(r)) }
    case 9: return { is: 'Rendered', 0: r.str(), 1: r.maybe(() => takePixelsPixels(r)) }
    case 10: return { is: 'ShortOfMemory' }
    case 11: return { is: 'Leaving', 0: takeUiHostLeaving(r) }
    case 12: return { is: 'Given', 0: r.str() }
    default: return r.wrong('guest_ui.Heard')
  }
}
export function putGuestUiHeard(w: Writer, x: GuestUiHeard) {
  switch (x.is) {
    case 'Rang': w.tag(0); w.str(x[0]); break
    case 'Opened': w.tag(1); w.str(x[0]); break
    case 'Resumed': w.tag(2); w.str(x[0]); break
    case 'Presence': w.tag(3); putUiHostPresence(w, x[0]); break
    case 'FullScreen': w.tag(4); w.bool(x[0]); break
    case 'Screens': w.tag(5); w.many(x[0], x => putUiHostScreen(w, x)); break
    case 'Key': w.tag(6); w.u64(x[0]); putUiHostHotkey(w, x[1]); break
    case 'Chosen': w.tag(7); w.u64(x[0]); w.str(x[1]); break
    case 'Sized': w.tag(8); w.str(x[0]); w.many(x[1], x => putUiHostLineSize(w, x)); break
    case 'Rendered': w.tag(9); w.str(x[0]); w.maybe(x[1], x => putPixelsPixels(w, x)); break
    case 'ShortOfMemory': w.tag(10); break
    case 'Leaving': w.tag(11); putUiHostLeaving(w, x[0]); break
    case 'Given': w.tag(12); w.str(x[0]); break
  }
}

// ui_host.RowGoal
export type UiHostRowGoal =
  | { is: 'End' }
  | { is: 'Row', row: bigint, at: number | null, margin: number }
export function takeUiHostRowGoal(r: Reader): UiHostRowGoal {
  switch (r.tag()) {
    case 0: return { is: 'End' }
    case 1: return { is: 'Row', row: r.u64(), at: r.maybe(() => r.f64()), margin: r.f64() }
    default: return r.wrong('ui_host.RowGoal')
  }
}
export function putUiHostRowGoal(w: Writer, x: UiHostRowGoal) {
  switch (x.is) {
    case 'End': w.tag(0); break
    case 'Row': w.tag(1); w.u64(x.row); w.maybe(x.at, x => w.f64(x)); w.f64(x.margin); break
  }
}

// guest_ui.Poke
export type GuestUiPoke =
  | { is: 'Look' }
  | { is: 'Event', path: Array<GuestUiHop>, event: UiCoreHostEvent, held: UiHostHeld, lands: boolean }
  | { is: 'Chord', 0: UiHostChord }
  | { is: 'Heard', 0: GuestUiHeard }
  | { is: 'Tick' }
  | { is: 'Worked', 0: Uint8Array }
  | { is: 'Rows', 0: bigint, 1: UiHostRowGoal }
  | { is: 'Painted', told: Array<[bigint, string | null]>, bare: Array<bigint> }
export function takeGuestUiPoke(r: Reader): GuestUiPoke {
  switch (r.tag()) {
    case 0: return { is: 'Look' }
    case 1: return { is: 'Event', path: r.many(() => takeGuestUiHop(r)), event: takeUiCoreHostEvent(r), held: takeUiHostHeld(r), lands: r.bool() }
    case 2: return { is: 'Chord', 0: takeUiHostChord(r) }
    case 3: return { is: 'Heard', 0: takeGuestUiHeard(r) }
    case 4: return { is: 'Tick' }
    case 5: return { is: 'Worked', 0: r.bytes() }
    case 6: return { is: 'Rows', 0: r.u64(), 1: takeUiHostRowGoal(r) }
    case 7: return { is: 'Painted', told: r.many(() => [r.u64(), r.maybe(() => r.str())] as [bigint, string | null]), bare: r.many(() => r.u64()) }
    default: return r.wrong('guest_ui.Poke')
  }
}
export function putGuestUiPoke(w: Writer, x: GuestUiPoke) {
  switch (x.is) {
    case 'Look': w.tag(0); break
    case 'Event': w.tag(1); w.many(x.path, x => putGuestUiHop(w, x)); putUiCoreHostEvent(w, x.event); putUiHostHeld(w, x.held); w.bool(x.lands); break
    case 'Chord': w.tag(2); putUiHostChord(w, x[0]); break
    case 'Heard': w.tag(3); putGuestUiHeard(w, x[0]); break
    case 'Tick': w.tag(4); break
    case 'Worked': w.tag(5); w.bytes(x[0]); break
    case 'Rows': w.tag(6); w.u64(x[0]); putUiHostRowGoal(w, x[1]); break
    case 'Painted': w.tag(7); w.many(x.told, x => (w.u64(x[0]), w.maybe(x[1], x => w.str(x)))); w.many(x.bare, x => w.u64(x)); break
  }
}

// guest_ui.Turn
export interface GuestUiTurn { now: bigint, sight: GuestUiSight | null, pokes: Array<GuestUiPoke>, drawn: bigint, holds: bigint | null, compares: bigint }
export function takeGuestUiTurn(r: Reader): GuestUiTurn { return { now: r.u64(), sight: r.maybe(() => takeGuestUiSight(r)), pokes: r.many(() => takeGuestUiPoke(r)), drawn: r.i64(), holds: r.maybe(() => r.u64()), compares: r.u64() } }
export function putGuestUiTurn(w: Writer, x: GuestUiTurn) { w.u64(x.now); w.maybe(x.sight, x => putGuestUiSight(w, x)); w.many(x.pokes, x => putGuestUiPoke(w, x)); w.i64(x.drawn); w.maybe(x.holds, x => w.u64(x)); w.u64(x.compares) }

// crossing.Part
export interface CrossingPart { name: string, kind: bigint, bytes: Uint8Array }
export function takeCrossingPart(r: Reader): CrossingPart { return { name: r.str(), kind: r.u64(), bytes: r.bytes() } }
export function putCrossingPart(w: Writer, x: CrossingPart) { w.str(x.name); w.u64(x.kind); w.bytes(x.bytes) }

// guest_ui.Kept
export interface GuestUiKept { parts: Array<CrossingPart>, msgs: bigint }
export function takeGuestUiKept(r: Reader): GuestUiKept { return { parts: r.many(() => takeCrossingPart(r)), msgs: r.u64() } }
export function putGuestUiKept(w: Writer, x: GuestUiKept) { w.many(x.parts, x => putCrossingPart(w, x)); w.u64(x.msgs) }

// guest_ui.Call
export type GuestUiCall =
  | { is: 'Turn', page: bigint, turn: GuestUiTurn }
  | { is: 'Work', 0: Uint8Array }
  | { is: 'Keep', 0: bigint }
  | { is: 'After', turn: GuestUiTurn, kept: GuestUiKept }
export function takeGuestUiCall(r: Reader): GuestUiCall {
  switch (r.tag()) {
    case 0: return { is: 'Turn', page: r.u64(), turn: takeGuestUiTurn(r) }
    case 1: return { is: 'Work', 0: r.bytes() }
    case 2: return { is: 'Keep', 0: r.u64() }
    case 3: return { is: 'After', turn: takeGuestUiTurn(r), kept: takeGuestUiKept(r) }
    default: return r.wrong('guest_ui.Call')
  }
}
export function putGuestUiCall(w: Writer, x: GuestUiCall) {
  switch (x.is) {
    case 'Turn': w.tag(0); w.u64(x.page); putGuestUiTurn(w, x.turn); break
    case 'Work': w.tag(1); w.bytes(x[0]); break
    case 'Keep': w.tag(2); w.u64(x[0]); break
    case 'After': w.tag(3); putGuestUiTurn(w, x.turn); putGuestUiKept(w, x.kept); break
  }
}

// tailwind.Follows
const namesTailwindFollows = ['No', 'Fill', 'Tonal'] as const
export type TailwindFollows = typeof namesTailwindFollows[number]
export function takeTailwindFollows(r: Reader): TailwindFollows { return namesTailwindFollows[r.tag()] ?? r.wrong('tailwind.Follows') }
export function putTailwindFollows(w: Writer, x: TailwindFollows) { w.tag(namesTailwindFollows.indexOf(x)) }

// tailwind.CornerCurve
const namesTailwindCornerCurve = ['Circular', 'Continuous', 'Bevel', 'Square'] as const
export type TailwindCornerCurve = typeof namesTailwindCornerCurve[number]
export function takeTailwindCornerCurve(r: Reader): TailwindCornerCurve { return namesTailwindCornerCurve[r.tag()] ?? r.wrong('tailwind.CornerCurve') }
export function putTailwindCornerCurve(w: Writer, x: TailwindCornerCurve) { w.tag(namesTailwindCornerCurve.indexOf(x)) }

// tailwind.TextScaleEntry
export interface TailwindTextScaleEntry { font_size: number, line_height: number }
export function takeTailwindTextScaleEntry(r: Reader): TailwindTextScaleEntry { return { font_size: r.f64(), line_height: r.f64() } }
export function putTailwindTextScaleEntry(w: Writer, x: TailwindTextScaleEntry) { w.f64(x.font_size); w.f64(x.line_height) }

// tailwind.BoxShadowSpec
export interface TailwindBoxShadowSpec { dx: number, dy: number, blur: number, spread: number, color: number, inset: boolean, token: string, slot: number }
export function takeTailwindBoxShadowSpec(r: Reader): TailwindBoxShadowSpec { return { dx: r.f64(), dy: r.f64(), blur: r.f64(), spread: r.f64(), color: r.u32(), inset: r.bool(), token: r.str(), slot: r.u8() } }
export function putTailwindBoxShadowSpec(w: Writer, x: TailwindBoxShadowSpec) { w.f64(x.dx); w.f64(x.dy); w.f64(x.blur); w.f64(x.spread); w.u32(x.color); w.bool(x.inset); w.str(x.token); w.u8(x.slot) }

// ui_motion.Spring
export interface UiMotionSpring { stiffness: number, damping: number, mass: number }
export function takeUiMotionSpring(r: Reader): UiMotionSpring { return { stiffness: r.f64(), damping: r.f64(), mass: r.f64() } }
export function putUiMotionSpring(w: Writer, x: UiMotionSpring) { w.f64(x.stiffness); w.f64(x.damping); w.f64(x.mass) }

// guest_ui.Design
export interface GuestUiDesign { name: string, follows: TailwindFollows, spacing: number, corners: TailwindCornerCurve, light: Array<[string, number]>, dark: Array<[string, number]>, numbers: Array<[string, number]>, radii: Array<[string, number]>, borders: Array<[string, number]>, fonts: Array<[string, string]>, text: Array<[string, TailwindTextScaleEntry]>, shadows: Array<[string, Array<TailwindBoxShadowSpec>]>, durations: Array<[string, number]>, springs: Array<[string, UiMotionSpring]>, motions: Array<[string, string]>, vars: Array<[string, string]>, keyframes: Array<[string, string]>, parts: Array<[string, string]>, type_on: Array<[PlatformOs, Array<[string, TailwindTextScaleEntry]>]>, radii_on: Array<[PlatformOs, Array<[string, number]>]> }
export function takeGuestUiDesign(r: Reader): GuestUiDesign { return { name: r.str(), follows: takeTailwindFollows(r), spacing: r.f64(), corners: takeTailwindCornerCurve(r), light: r.many(() => [r.str(), r.u32()] as [string, number]), dark: r.many(() => [r.str(), r.u32()] as [string, number]), numbers: r.many(() => [r.str(), r.f64()] as [string, number]), radii: r.many(() => [r.str(), r.f64()] as [string, number]), borders: r.many(() => [r.str(), r.f64()] as [string, number]), fonts: r.many(() => [r.str(), r.str()] as [string, string]), text: r.many(() => [r.str(), takeTailwindTextScaleEntry(r)] as [string, TailwindTextScaleEntry]), shadows: r.many(() => [r.str(), r.many(() => takeTailwindBoxShadowSpec(r))] as [string, Array<TailwindBoxShadowSpec>]), durations: r.many(() => [r.str(), r.f64()] as [string, number]), springs: r.many(() => [r.str(), takeUiMotionSpring(r)] as [string, UiMotionSpring]), motions: r.many(() => [r.str(), r.str()] as [string, string]), vars: r.many(() => [r.str(), r.str()] as [string, string]), keyframes: r.many(() => [r.str(), r.str()] as [string, string]), parts: r.many(() => [r.str(), r.str()] as [string, string]), type_on: r.many(() => [takePlatformOs(r), r.many(() => [r.str(), takeTailwindTextScaleEntry(r)] as [string, TailwindTextScaleEntry])] as [PlatformOs, Array<[string, TailwindTextScaleEntry]>]), radii_on: r.many(() => [takePlatformOs(r), r.many(() => [r.str(), r.f64()] as [string, number])] as [PlatformOs, Array<[string, number]>]) } }
export function putGuestUiDesign(w: Writer, x: GuestUiDesign) { w.str(x.name); putTailwindFollows(w, x.follows); w.f64(x.spacing); putTailwindCornerCurve(w, x.corners); w.many(x.light, x => (w.str(x[0]), w.u32(x[1]))); w.many(x.dark, x => (w.str(x[0]), w.u32(x[1]))); w.many(x.numbers, x => (w.str(x[0]), w.f64(x[1]))); w.many(x.radii, x => (w.str(x[0]), w.f64(x[1]))); w.many(x.borders, x => (w.str(x[0]), w.f64(x[1]))); w.many(x.fonts, x => (w.str(x[0]), w.str(x[1]))); w.many(x.text, x => (w.str(x[0]), putTailwindTextScaleEntry(w, x[1]))); w.many(x.shadows, x => (w.str(x[0]), w.many(x[1], x => putTailwindBoxShadowSpec(w, x)))); w.many(x.durations, x => (w.str(x[0]), w.f64(x[1]))); w.many(x.springs, x => (w.str(x[0]), putUiMotionSpring(w, x[1]))); w.many(x.motions, x => (w.str(x[0]), w.str(x[1]))); w.many(x.vars, x => (w.str(x[0]), w.str(x[1]))); w.many(x.keyframes, x => (w.str(x[0]), w.str(x[1]))); w.many(x.parts, x => (w.str(x[0]), w.str(x[1]))); w.many(x.type_on, x => (putPlatformOs(w, x[0]), w.many(x[1], x => (w.str(x[0]), putTailwindTextScaleEntry(w, x[1]))))); w.many(x.radii_on, x => (putPlatformOs(w, x[0]), w.many(x[1], x => (w.str(x[0]), w.f64(x[1]))))) }

// guest_ui.Dress
export interface GuestUiDress { design: GuestUiDesign | null, dark: boolean | null, mirrored: boolean, parts: Array<[string, boolean | null, GuestUiDesign]>, motions: Array<[string, string, string]> }
export function takeGuestUiDress(r: Reader): GuestUiDress { return { design: r.maybe(() => takeGuestUiDesign(r)), dark: r.maybe(() => r.bool()), mirrored: r.bool(), parts: r.many(() => [r.str(), r.maybe(() => r.bool()), takeGuestUiDesign(r)] as [string, boolean | null, GuestUiDesign]), motions: r.many(() => [r.str(), r.str(), r.str()] as [string, string, string]) } }
export function putGuestUiDress(w: Writer, x: GuestUiDress) { w.maybe(x.design, x => putGuestUiDesign(w, x)); w.maybe(x.dark, x => w.bool(x)); w.bool(x.mirrored); w.many(x.parts, x => (w.str(x[0]), w.maybe(x[1], x => w.bool(x)), putGuestUiDesign(w, x[2]))); w.many(x.motions, x => (w.str(x[0]), w.str(x[1]), w.str(x[2]))) }

// ui_host.Bend
export interface UiHostBend { a: number, b: number, c: number, d: number, e: number, f: number }
export function takeUiHostBend(r: Reader): UiHostBend { return { a: r.f64(), b: r.f64(), c: r.f64(), d: r.f64(), e: r.f64(), f: r.f64() } }
export function putUiHostBend(w: Writer, x: UiHostBend) { w.f64(x.a); w.f64(x.b); w.f64(x.c); w.f64(x.d); w.f64(x.e); w.f64(x.f) }

// ui_host.Mix
const namesUiHostMix = ['SourceOver', 'SourceIn', 'SourceOut', 'SourceAtop', 'DestinationOver', 'DestinationIn', 'DestinationOut', 'DestinationAtop', 'Lighter', 'Copy', 'Xor', 'Multiply', 'Screen', 'Overlay', 'Darken', 'Lighten', 'ColorDodge', 'ColorBurn', 'HardLight', 'SoftLight', 'Difference', 'Exclusion', 'Hue', 'Saturation', 'Color', 'Luminosity'] as const
export type UiHostMix = typeof namesUiHostMix[number]
export function takeUiHostMix(r: Reader): UiHostMix { return namesUiHostMix[r.tag()] ?? r.wrong('ui_host.Mix') }
export function putUiHostMix(w: Writer, x: UiHostMix) { w.tag(namesUiHostMix.indexOf(x)) }

// ui_host.Shade
export interface UiHostShade { dx: number, dy: number, blur: number, color: number }
export function takeUiHostShade(r: Reader): UiHostShade { return { dx: r.f64(), dy: r.f64(), blur: r.f64(), color: r.u32() } }
export function putUiHostShade(w: Writer, x: UiHostShade) { w.f64(x.dx); w.f64(x.dy); w.f64(x.blur); w.u32(x.color) }

// ui_host.Verb
export type UiHostVerb =
  | { is: 'Move', 0: number, 1: number }
  | { is: 'Line', 0: number, 1: number }
  | { is: 'Quad', 0: number, 1: number, 2: number, 3: number }
  | { is: 'Cubic', 0: number, 1: number, 2: number, 3: number, 4: number, 5: number }
  | { is: 'Close' }
export function takeUiHostVerb(r: Reader): UiHostVerb {
  switch (r.tag()) {
    case 0: return { is: 'Move', 0: r.f64(), 1: r.f64() }
    case 1: return { is: 'Line', 0: r.f64(), 1: r.f64() }
    case 2: return { is: 'Quad', 0: r.f64(), 1: r.f64(), 2: r.f64(), 3: r.f64() }
    case 3: return { is: 'Cubic', 0: r.f64(), 1: r.f64(), 2: r.f64(), 3: r.f64(), 4: r.f64(), 5: r.f64() }
    case 4: return { is: 'Close' }
    default: return r.wrong('ui_host.Verb')
  }
}
export function putUiHostVerb(w: Writer, x: UiHostVerb) {
  switch (x.is) {
    case 'Move': w.tag(0); w.f64(x[0]); w.f64(x[1]); break
    case 'Line': w.tag(1); w.f64(x[0]); w.f64(x[1]); break
    case 'Quad': w.tag(2); w.f64(x[0]); w.f64(x[1]); w.f64(x[2]); w.f64(x[3]); break
    case 'Cubic': w.tag(3); w.f64(x[0]); w.f64(x[1]); w.f64(x[2]); w.f64(x[3]); w.f64(x[4]); w.f64(x[5]); break
    case 'Close': w.tag(4); break
  }
}

// ui_host.Shape
export type UiHostShape =
  | { is: 'Rect', x: number, y: number, width: number, height: number }
  | { is: 'Round', x: number, y: number, width: number, height: number, radius: number }
  | { is: 'Circle', x: number, y: number, radius: number }
  | { is: 'Arc', x: number, y: number, radius: number, from: number, to: number }
  | { is: 'Path', 0: Array<UiHostVerb> }
export function takeUiHostShape(r: Reader): UiHostShape {
  switch (r.tag()) {
    case 0: return { is: 'Rect', x: r.f64(), y: r.f64(), width: r.f64(), height: r.f64() }
    case 1: return { is: 'Round', x: r.f64(), y: r.f64(), width: r.f64(), height: r.f64(), radius: r.f64() }
    case 2: return { is: 'Circle', x: r.f64(), y: r.f64(), radius: r.f64() }
    case 3: return { is: 'Arc', x: r.f64(), y: r.f64(), radius: r.f64(), from: r.f64(), to: r.f64() }
    case 4: return { is: 'Path', 0: r.many(() => takeUiHostVerb(r)) }
    default: return r.wrong('ui_host.Shape')
  }
}
export function putUiHostShape(w: Writer, x: UiHostShape) {
  switch (x.is) {
    case 'Rect': w.tag(0); w.f64(x.x); w.f64(x.y); w.f64(x.width); w.f64(x.height); break
    case 'Round': w.tag(1); w.f64(x.x); w.f64(x.y); w.f64(x.width); w.f64(x.height); w.f64(x.radius); break
    case 'Circle': w.tag(2); w.f64(x.x); w.f64(x.y); w.f64(x.radius); break
    case 'Arc': w.tag(3); w.f64(x.x); w.f64(x.y); w.f64(x.radius); w.f64(x.from); w.f64(x.to); break
    case 'Path': w.tag(4); w.many(x[0], x => putUiHostVerb(w, x)); break
  }
}

// ui_host.Stop
export interface UiHostStop { at: number, color: number }
export function takeUiHostStop(r: Reader): UiHostStop { return { at: r.f64(), color: r.u32() } }
export function putUiHostStop(w: Writer, x: UiHostStop) { w.f64(x.at); w.u32(x.color) }

// ui_host.Paint
export type UiHostPaint =
  | { is: 'Color', 0: number }
  | { is: 'Ink', 0: number }
  | { is: 'Linear', x0: number, y0: number, x1: number, y1: number, stops: Array<UiHostStop> }
  | { is: 'Radial', x: number, y: number, radius: number, stops: Array<UiHostStop> }
  | { is: 'Rings', x0: number, y0: number, r0: number, x1: number, y1: number, r1: number, stops: Array<UiHostStop> }
  | { is: 'Conic', x: number, y: number, from: number, stops: Array<UiHostStop> }
export function takeUiHostPaint(r: Reader): UiHostPaint {
  switch (r.tag()) {
    case 0: return { is: 'Color', 0: r.u32() }
    case 1: return { is: 'Ink', 0: r.f64() }
    case 2: return { is: 'Linear', x0: r.f64(), y0: r.f64(), x1: r.f64(), y1: r.f64(), stops: r.many(() => takeUiHostStop(r)) }
    case 3: return { is: 'Radial', x: r.f64(), y: r.f64(), radius: r.f64(), stops: r.many(() => takeUiHostStop(r)) }
    case 4: return { is: 'Rings', x0: r.f64(), y0: r.f64(), r0: r.f64(), x1: r.f64(), y1: r.f64(), r1: r.f64(), stops: r.many(() => takeUiHostStop(r)) }
    case 5: return { is: 'Conic', x: r.f64(), y: r.f64(), from: r.f64(), stops: r.many(() => takeUiHostStop(r)) }
    default: return r.wrong('ui_host.Paint')
  }
}
export function putUiHostPaint(w: Writer, x: UiHostPaint) {
  switch (x.is) {
    case 'Color': w.tag(0); w.u32(x[0]); break
    case 'Ink': w.tag(1); w.f64(x[0]); break
    case 'Linear': w.tag(2); w.f64(x.x0); w.f64(x.y0); w.f64(x.x1); w.f64(x.y1); w.many(x.stops, x => putUiHostStop(w, x)); break
    case 'Radial': w.tag(3); w.f64(x.x); w.f64(x.y); w.f64(x.radius); w.many(x.stops, x => putUiHostStop(w, x)); break
    case 'Rings': w.tag(4); w.f64(x.x0); w.f64(x.y0); w.f64(x.r0); w.f64(x.x1); w.f64(x.y1); w.f64(x.r1); w.many(x.stops, x => putUiHostStop(w, x)); break
    case 'Conic': w.tag(5); w.f64(x.x); w.f64(x.y); w.f64(x.from); w.many(x.stops, x => putUiHostStop(w, x)); break
  }
}

// ui_host.Cap
const namesUiHostCap = ['Butt', 'Round', 'Square'] as const
export type UiHostCap = typeof namesUiHostCap[number]
export function takeUiHostCap(r: Reader): UiHostCap { return namesUiHostCap[r.tag()] ?? r.wrong('ui_host.Cap') }
export function putUiHostCap(w: Writer, x: UiHostCap) { w.tag(namesUiHostCap.indexOf(x)) }

// ui_host.Join
const namesUiHostJoin = ['Miter', 'Round', 'Bevel'] as const
export type UiHostJoin = typeof namesUiHostJoin[number]
export function takeUiHostJoin(r: Reader): UiHostJoin { return namesUiHostJoin[r.tag()] ?? r.wrong('ui_host.Join') }
export function putUiHostJoin(w: Writer, x: UiHostJoin) { w.tag(namesUiHostJoin.indexOf(x)) }

// ui_host.Pen
export interface UiHostPen { width: number, paint: UiHostPaint, cap: UiHostCap, join: UiHostJoin, dash: Array<number>, shift: number, miter: number }
export function takeUiHostPen(r: Reader): UiHostPen { return { width: r.f64(), paint: takeUiHostPaint(r), cap: takeUiHostCap(r), join: takeUiHostJoin(r), dash: r.many(() => r.f64()), shift: r.f64(), miter: r.f64() } }
export function putUiHostPen(w: Writer, x: UiHostPen) { w.f64(x.width); putUiHostPaint(w, x.paint); putUiHostCap(w, x.cap); putUiHostJoin(w, x.join); w.many(x.dash, x => w.f64(x)); w.f64(x.shift); w.f64(x.miter) }

// ui_host.Anchor
const namesUiHostAnchor = ['Start', 'Middle', 'End'] as const
export type UiHostAnchor = typeof namesUiHostAnchor[number]
export function takeUiHostAnchor(r: Reader): UiHostAnchor { return namesUiHostAnchor[r.tag()] ?? r.wrong('ui_host.Anchor') }
export function putUiHostAnchor(w: Writer, x: UiHostAnchor) { w.tag(namesUiHostAnchor.indexOf(x)) }

// ui_host.Lettering
export interface UiHostLettering { text: string, x: number, y: number, size: number, weight: number, italic: boolean, anchor: UiHostAnchor, paint: UiHostPaint, line: number | null }
export function takeUiHostLettering(r: Reader): UiHostLettering { return { text: r.str(), x: r.f64(), y: r.f64(), size: r.f64(), weight: r.i32(), italic: r.bool(), anchor: takeUiHostAnchor(r), paint: takeUiHostPaint(r), line: r.maybe(() => r.f64()) } }
export function putUiHostLettering(w: Writer, x: UiHostLettering) { w.str(x.text); w.f64(x.x); w.f64(x.y); w.f64(x.size); w.i32(x.weight); w.bool(x.italic); putUiHostAnchor(w, x.anchor); putUiHostPaint(w, x.paint); w.maybe(x.line, x => w.f64(x)) }

// ui_host.Mark
export type UiHostMark =
  | { is: 'Save' }
  | { is: 'Restore' }
  | { is: 'Shift', 0: number, 1: number }
  | { is: 'Scale', 0: number, 1: number }
  | { is: 'Turn', 0: number }
  | { is: 'Transform', 0: UiHostBend }
  | { is: 'Fade', 0: number }
  | { is: 'Mix', 0: UiHostMix }
  | { is: 'Shade', 0: UiHostShade }
  | { is: 'Clip', 0: UiHostShape }
  | { is: 'Fill', shape: UiHostShape, paint: UiHostPaint, even_odd: boolean }
  | { is: 'Stroke', shape: UiHostShape, pen: UiHostPen }
  | { is: 'Text', 0: UiHostLettering }
  | { is: 'Pixels', x: number, y: number, width: number, height: number, columns: bigint, rows: bigint, rgba: Uint8Array, part: [number, number, number, number] | null, smooth: boolean }
export function takeUiHostMark(r: Reader): UiHostMark {
  switch (r.tag()) {
    case 0: return { is: 'Save' }
    case 1: return { is: 'Restore' }
    case 2: return { is: 'Shift', 0: r.f64(), 1: r.f64() }
    case 3: return { is: 'Scale', 0: r.f64(), 1: r.f64() }
    case 4: return { is: 'Turn', 0: r.f64() }
    case 5: return { is: 'Transform', 0: takeUiHostBend(r) }
    case 6: return { is: 'Fade', 0: r.f64() }
    case 7: return { is: 'Mix', 0: takeUiHostMix(r) }
    case 8: return { is: 'Shade', 0: takeUiHostShade(r) }
    case 9: return { is: 'Clip', 0: takeUiHostShape(r) }
    case 10: return { is: 'Fill', shape: takeUiHostShape(r), paint: takeUiHostPaint(r), even_odd: r.bool() }
    case 11: return { is: 'Stroke', shape: takeUiHostShape(r), pen: takeUiHostPen(r) }
    case 12: return { is: 'Text', 0: takeUiHostLettering(r) }
    case 13: return { is: 'Pixels', x: r.f64(), y: r.f64(), width: r.f64(), height: r.f64(), columns: r.u64(), rows: r.u64(), rgba: r.bytes(), part: r.maybe(() => [r.f64(), r.f64(), r.f64(), r.f64()] as [number, number, number, number]), smooth: r.bool() }
    default: return r.wrong('ui_host.Mark')
  }
}
export function putUiHostMark(w: Writer, x: UiHostMark) {
  switch (x.is) {
    case 'Save': w.tag(0); break
    case 'Restore': w.tag(1); break
    case 'Shift': w.tag(2); w.f64(x[0]); w.f64(x[1]); break
    case 'Scale': w.tag(3); w.f64(x[0]); w.f64(x[1]); break
    case 'Turn': w.tag(4); w.f64(x[0]); break
    case 'Transform': w.tag(5); putUiHostBend(w, x[0]); break
    case 'Fade': w.tag(6); w.f64(x[0]); break
    case 'Mix': w.tag(7); putUiHostMix(w, x[0]); break
    case 'Shade': w.tag(8); putUiHostShade(w, x[0]); break
    case 'Clip': w.tag(9); putUiHostShape(w, x[0]); break
    case 'Fill': w.tag(10); putUiHostShape(w, x.shape); putUiHostPaint(w, x.paint); w.bool(x.even_odd); break
    case 'Stroke': w.tag(11); putUiHostShape(w, x.shape); putUiHostPen(w, x.pen); break
    case 'Text': w.tag(12); putUiHostLettering(w, x[0]); break
    case 'Pixels': w.tag(13); w.f64(x.x); w.f64(x.y); w.f64(x.width); w.f64(x.height); w.u64(x.columns); w.u64(x.rows); w.bytes(x.rgba); w.maybe(x.part, x => (w.f64(x[0]), w.f64(x[1]), w.f64(x[2]), w.f64(x[3]))); w.bool(x.smooth); break
  }
}

// ui_host.Drawing
export interface UiHostDrawing { marks: Array<UiHostMark>, box: [number, number] | null }
export function takeUiHostDrawing(r: Reader): UiHostDrawing { return { marks: r.many(() => takeUiHostMark(r)), box: r.maybe(() => [r.f64(), r.f64()] as [number, number]) } }
export function putUiHostDrawing(w: Writer, x: UiHostDrawing) { w.many(x.marks, x => putUiHostMark(w, x)); w.maybe(x.box, x => (w.f64(x[0]), w.f64(x[1]))) }

// ui_host.Rail
export interface UiHostRail { low: number | null, high: number | null, stops: Array<number>, give: number, throws: boolean, start: number }
export function takeUiHostRail(r: Reader): UiHostRail { return { low: r.maybe(() => r.f64()), high: r.maybe(() => r.f64()), stops: r.many(() => r.f64()), give: r.f64(), throws: r.bool(), start: r.f64() } }
export function putUiHostRail(w: Writer, x: UiHostRail) { w.maybe(x.low, x => w.f64(x)); w.maybe(x.high, x => w.f64(x)); w.many(x.stops, x => w.f64(x)); w.f64(x.give); w.bool(x.throws); w.f64(x.start) }

// ui_host.Haul
export interface UiHostHaul { x: UiHostRail | null, y: UiHostRail | null, step: number | null, handle: boolean, threshold: number, stiffness: number, damping: number }
export function takeUiHostHaul(r: Reader): UiHostHaul { return { x: r.maybe(() => takeUiHostRail(r)), y: r.maybe(() => takeUiHostRail(r)), step: r.maybe(() => r.f64()), handle: r.bool(), threshold: r.f64(), stiffness: r.f64(), damping: r.f64() } }
export function putUiHostHaul(w: Writer, x: UiHostHaul) { w.maybe(x.x, x => putUiHostRail(w, x)); w.maybe(x.y, x => putUiHostRail(w, x)); w.maybe(x.step, x => w.f64(x)); w.bool(x.handle); w.f64(x.threshold); w.f64(x.stiffness); w.f64(x.damping) }

// webgpu.Id
export interface WebgpuId { owner: bigint, number: number }
export function takeWebgpuId(r: Reader): WebgpuId { return { owner: r.u64(), number: r.u32() } }
export function putWebgpuId(w: Writer, x: WebgpuId) { w.u64(x.owner); w.u32(x.number) }

// webgpu.BufferDescriptor
export interface WebgpuBufferDescriptor { label: string, size: bigint, usage: number }
export function takeWebgpuBufferDescriptor(r: Reader): WebgpuBufferDescriptor { return { label: r.str(), size: r.u64(), usage: r.u32() } }
export function putWebgpuBufferDescriptor(w: Writer, x: WebgpuBufferDescriptor) { w.str(x.label); w.u64(x.size); w.u32(x.usage) }

// webgpu.Extent3d
export interface WebgpuExtent3d { width: number, height: number, depth_or_array_layers: number }
export function takeWebgpuExtent3d(r: Reader): WebgpuExtent3d { return { width: r.u32(), height: r.u32(), depth_or_array_layers: r.u32() } }
export function putWebgpuExtent3d(w: Writer, x: WebgpuExtent3d) { w.u32(x.width); w.u32(x.height); w.u32(x.depth_or_array_layers) }

// webgpu.TextureDimension
const namesWebgpuTextureDimension = ['D1', 'D2', 'D3'] as const
export type WebgpuTextureDimension = typeof namesWebgpuTextureDimension[number]
export function takeWebgpuTextureDimension(r: Reader): WebgpuTextureDimension { return namesWebgpuTextureDimension[r.tag()] ?? r.wrong('webgpu.TextureDimension') }
export function putWebgpuTextureDimension(w: Writer, x: WebgpuTextureDimension) { w.tag(namesWebgpuTextureDimension.indexOf(x)) }

// webgpu.TextureFormat
const namesWebgpuTextureFormat = ['Canvas', 'R8Unorm', 'R8Snorm', 'R8Uint', 'R8Sint', 'R16Unorm', 'R16Snorm', 'R16Uint', 'R16Sint', 'R16Float', 'Rg8Unorm', 'Rg8Snorm', 'Rg8Uint', 'Rg8Sint', 'R32Uint', 'R32Sint', 'R32Float', 'Rg16Unorm', 'Rg16Snorm', 'Rg16Uint', 'Rg16Sint', 'Rg16Float', 'Rgba8Unorm', 'Rgba8UnormSrgb', 'Rgba8Snorm', 'Rgba8Uint', 'Rgba8Sint', 'Bgra8Unorm', 'Bgra8UnormSrgb', 'Rgb9e5Ufloat', 'Rgb10a2Uint', 'Rgb10a2Unorm', 'Rg11b10Ufloat', 'Rg32Uint', 'Rg32Sint', 'Rg32Float', 'Rgba16Unorm', 'Rgba16Snorm', 'Rgba16Uint', 'Rgba16Sint', 'Rgba16Float', 'Rgba32Uint', 'Rgba32Sint', 'Rgba32Float', 'Stencil8', 'Depth16Unorm', 'Depth24Plus', 'Depth24PlusStencil8', 'Depth32Float', 'Depth32FloatStencil8'] as const
export type WebgpuTextureFormat = typeof namesWebgpuTextureFormat[number]
export function takeWebgpuTextureFormat(r: Reader): WebgpuTextureFormat { return namesWebgpuTextureFormat[r.tag()] ?? r.wrong('webgpu.TextureFormat') }
export function putWebgpuTextureFormat(w: Writer, x: WebgpuTextureFormat) { w.tag(namesWebgpuTextureFormat.indexOf(x)) }

// webgpu.TextureDescriptor
export interface WebgpuTextureDescriptor { label: string, size: WebgpuExtent3d, mip_level_count: number, sample_count: number, dimension: WebgpuTextureDimension, format: WebgpuTextureFormat, usage: number, view_formats: Array<WebgpuTextureFormat> }
export function takeWebgpuTextureDescriptor(r: Reader): WebgpuTextureDescriptor { return { label: r.str(), size: takeWebgpuExtent3d(r), mip_level_count: r.u32(), sample_count: r.u32(), dimension: takeWebgpuTextureDimension(r), format: takeWebgpuTextureFormat(r), usage: r.u32(), view_formats: r.many(() => takeWebgpuTextureFormat(r)) } }
export function putWebgpuTextureDescriptor(w: Writer, x: WebgpuTextureDescriptor) { w.str(x.label); putWebgpuExtent3d(w, x.size); w.u32(x.mip_level_count); w.u32(x.sample_count); putWebgpuTextureDimension(w, x.dimension); putWebgpuTextureFormat(w, x.format); w.u32(x.usage); w.many(x.view_formats, x => putWebgpuTextureFormat(w, x)) }

// webgpu.TextureViewDimension
const namesWebgpuTextureViewDimension = ['D1', 'D2', 'D2Array', 'Cube', 'CubeArray', 'D3'] as const
export type WebgpuTextureViewDimension = typeof namesWebgpuTextureViewDimension[number]
export function takeWebgpuTextureViewDimension(r: Reader): WebgpuTextureViewDimension { return namesWebgpuTextureViewDimension[r.tag()] ?? r.wrong('webgpu.TextureViewDimension') }
export function putWebgpuTextureViewDimension(w: Writer, x: WebgpuTextureViewDimension) { w.tag(namesWebgpuTextureViewDimension.indexOf(x)) }

// webgpu.TextureAspect
const namesWebgpuTextureAspect = ['All', 'StencilOnly', 'DepthOnly'] as const
export type WebgpuTextureAspect = typeof namesWebgpuTextureAspect[number]
export function takeWebgpuTextureAspect(r: Reader): WebgpuTextureAspect { return namesWebgpuTextureAspect[r.tag()] ?? r.wrong('webgpu.TextureAspect') }
export function putWebgpuTextureAspect(w: Writer, x: WebgpuTextureAspect) { w.tag(namesWebgpuTextureAspect.indexOf(x)) }

// webgpu.TextureViewDescriptor
export interface WebgpuTextureViewDescriptor { label: string, format: WebgpuTextureFormat | null, dimension: WebgpuTextureViewDimension | null, aspect: WebgpuTextureAspect, base_mip_level: number, mip_level_count: number | null, base_array_layer: number, array_layer_count: number | null }
export function takeWebgpuTextureViewDescriptor(r: Reader): WebgpuTextureViewDescriptor { return { label: r.str(), format: r.maybe(() => takeWebgpuTextureFormat(r)), dimension: r.maybe(() => takeWebgpuTextureViewDimension(r)), aspect: takeWebgpuTextureAspect(r), base_mip_level: r.u32(), mip_level_count: r.maybe(() => r.u32()), base_array_layer: r.u32(), array_layer_count: r.maybe(() => r.u32()) } }
export function putWebgpuTextureViewDescriptor(w: Writer, x: WebgpuTextureViewDescriptor) { w.str(x.label); w.maybe(x.format, x => putWebgpuTextureFormat(w, x)); w.maybe(x.dimension, x => putWebgpuTextureViewDimension(w, x)); putWebgpuTextureAspect(w, x.aspect); w.u32(x.base_mip_level); w.maybe(x.mip_level_count, x => w.u32(x)); w.u32(x.base_array_layer); w.maybe(x.array_layer_count, x => w.u32(x)) }

// webgpu.AddressMode
const namesWebgpuAddressMode = ['ClampToEdge', 'Repeat', 'MirrorRepeat'] as const
export type WebgpuAddressMode = typeof namesWebgpuAddressMode[number]
export function takeWebgpuAddressMode(r: Reader): WebgpuAddressMode { return namesWebgpuAddressMode[r.tag()] ?? r.wrong('webgpu.AddressMode') }
export function putWebgpuAddressMode(w: Writer, x: WebgpuAddressMode) { w.tag(namesWebgpuAddressMode.indexOf(x)) }

// webgpu.FilterMode
const namesWebgpuFilterMode = ['Nearest', 'Linear'] as const
export type WebgpuFilterMode = typeof namesWebgpuFilterMode[number]
export function takeWebgpuFilterMode(r: Reader): WebgpuFilterMode { return namesWebgpuFilterMode[r.tag()] ?? r.wrong('webgpu.FilterMode') }
export function putWebgpuFilterMode(w: Writer, x: WebgpuFilterMode) { w.tag(namesWebgpuFilterMode.indexOf(x)) }

// webgpu.MipmapFilterMode
const namesWebgpuMipmapFilterMode = ['Nearest', 'Linear'] as const
export type WebgpuMipmapFilterMode = typeof namesWebgpuMipmapFilterMode[number]
export function takeWebgpuMipmapFilterMode(r: Reader): WebgpuMipmapFilterMode { return namesWebgpuMipmapFilterMode[r.tag()] ?? r.wrong('webgpu.MipmapFilterMode') }
export function putWebgpuMipmapFilterMode(w: Writer, x: WebgpuMipmapFilterMode) { w.tag(namesWebgpuMipmapFilterMode.indexOf(x)) }

// webgpu.CompareFunction
const namesWebgpuCompareFunction = ['Never', 'Less', 'Equal', 'LessEqual', 'Greater', 'NotEqual', 'GreaterEqual', 'Always'] as const
export type WebgpuCompareFunction = typeof namesWebgpuCompareFunction[number]
export function takeWebgpuCompareFunction(r: Reader): WebgpuCompareFunction { return namesWebgpuCompareFunction[r.tag()] ?? r.wrong('webgpu.CompareFunction') }
export function putWebgpuCompareFunction(w: Writer, x: WebgpuCompareFunction) { w.tag(namesWebgpuCompareFunction.indexOf(x)) }

// webgpu.SamplerDescriptor
export interface WebgpuSamplerDescriptor { label: string, address_mode_u: WebgpuAddressMode, address_mode_v: WebgpuAddressMode, address_mode_w: WebgpuAddressMode, mag_filter: WebgpuFilterMode, min_filter: WebgpuFilterMode, mipmap_filter: WebgpuMipmapFilterMode, lod_min_clamp: number, lod_max_clamp: number, compare: WebgpuCompareFunction | null, max_anisotropy: number }
export function takeWebgpuSamplerDescriptor(r: Reader): WebgpuSamplerDescriptor { return { label: r.str(), address_mode_u: takeWebgpuAddressMode(r), address_mode_v: takeWebgpuAddressMode(r), address_mode_w: takeWebgpuAddressMode(r), mag_filter: takeWebgpuFilterMode(r), min_filter: takeWebgpuFilterMode(r), mipmap_filter: takeWebgpuMipmapFilterMode(r), lod_min_clamp: r.f32(), lod_max_clamp: r.f32(), compare: r.maybe(() => takeWebgpuCompareFunction(r)), max_anisotropy: r.u16() } }
export function putWebgpuSamplerDescriptor(w: Writer, x: WebgpuSamplerDescriptor) { w.str(x.label); putWebgpuAddressMode(w, x.address_mode_u); putWebgpuAddressMode(w, x.address_mode_v); putWebgpuAddressMode(w, x.address_mode_w); putWebgpuFilterMode(w, x.mag_filter); putWebgpuFilterMode(w, x.min_filter); putWebgpuMipmapFilterMode(w, x.mipmap_filter); w.f32(x.lod_min_clamp); w.f32(x.lod_max_clamp); w.maybe(x.compare, x => putWebgpuCompareFunction(w, x)); w.u16(x.max_anisotropy) }

// webgpu.SamplerBindingType
const namesWebgpuSamplerBindingType = ['Filtering', 'NonFiltering', 'Comparison'] as const
export type WebgpuSamplerBindingType = typeof namesWebgpuSamplerBindingType[number]
export function takeWebgpuSamplerBindingType(r: Reader): WebgpuSamplerBindingType { return namesWebgpuSamplerBindingType[r.tag()] ?? r.wrong('webgpu.SamplerBindingType') }
export function putWebgpuSamplerBindingType(w: Writer, x: WebgpuSamplerBindingType) { w.tag(namesWebgpuSamplerBindingType.indexOf(x)) }

// webgpu.TextureSampleType
const namesWebgpuTextureSampleType = ['Float', 'UnfilterableFloat', 'Depth', 'Sint', 'Uint'] as const
export type WebgpuTextureSampleType = typeof namesWebgpuTextureSampleType[number]
export function takeWebgpuTextureSampleType(r: Reader): WebgpuTextureSampleType { return namesWebgpuTextureSampleType[r.tag()] ?? r.wrong('webgpu.TextureSampleType') }
export function putWebgpuTextureSampleType(w: Writer, x: WebgpuTextureSampleType) { w.tag(namesWebgpuTextureSampleType.indexOf(x)) }

// webgpu.StorageTextureAccess
const namesWebgpuStorageTextureAccess = ['WriteOnly', 'ReadOnly', 'ReadWrite'] as const
export type WebgpuStorageTextureAccess = typeof namesWebgpuStorageTextureAccess[number]
export function takeWebgpuStorageTextureAccess(r: Reader): WebgpuStorageTextureAccess { return namesWebgpuStorageTextureAccess[r.tag()] ?? r.wrong('webgpu.StorageTextureAccess') }
export function putWebgpuStorageTextureAccess(w: Writer, x: WebgpuStorageTextureAccess) { w.tag(namesWebgpuStorageTextureAccess.indexOf(x)) }

// webgpu.BindingType
export type WebgpuBindingType =
  | { is: 'Uniform', has_dynamic_offset: boolean, min_binding_size: bigint }
  | { is: 'Storage', read_only: boolean, has_dynamic_offset: boolean, min_binding_size: bigint }
  | { is: 'Sampler', 0: WebgpuSamplerBindingType }
  | { is: 'Texture', sample_type: WebgpuTextureSampleType, view_dimension: WebgpuTextureViewDimension, multisampled: boolean }
  | { is: 'StorageTexture', access: WebgpuStorageTextureAccess, format: WebgpuTextureFormat, view_dimension: WebgpuTextureViewDimension }
export function takeWebgpuBindingType(r: Reader): WebgpuBindingType {
  switch (r.tag()) {
    case 0: return { is: 'Uniform', has_dynamic_offset: r.bool(), min_binding_size: r.u64() }
    case 1: return { is: 'Storage', read_only: r.bool(), has_dynamic_offset: r.bool(), min_binding_size: r.u64() }
    case 2: return { is: 'Sampler', 0: takeWebgpuSamplerBindingType(r) }
    case 3: return { is: 'Texture', sample_type: takeWebgpuTextureSampleType(r), view_dimension: takeWebgpuTextureViewDimension(r), multisampled: r.bool() }
    case 4: return { is: 'StorageTexture', access: takeWebgpuStorageTextureAccess(r), format: takeWebgpuTextureFormat(r), view_dimension: takeWebgpuTextureViewDimension(r) }
    default: return r.wrong('webgpu.BindingType')
  }
}
export function putWebgpuBindingType(w: Writer, x: WebgpuBindingType) {
  switch (x.is) {
    case 'Uniform': w.tag(0); w.bool(x.has_dynamic_offset); w.u64(x.min_binding_size); break
    case 'Storage': w.tag(1); w.bool(x.read_only); w.bool(x.has_dynamic_offset); w.u64(x.min_binding_size); break
    case 'Sampler': w.tag(2); putWebgpuSamplerBindingType(w, x[0]); break
    case 'Texture': w.tag(3); putWebgpuTextureSampleType(w, x.sample_type); putWebgpuTextureViewDimension(w, x.view_dimension); w.bool(x.multisampled); break
    case 'StorageTexture': w.tag(4); putWebgpuStorageTextureAccess(w, x.access); putWebgpuTextureFormat(w, x.format); putWebgpuTextureViewDimension(w, x.view_dimension); break
  }
}

// webgpu.BindGroupLayoutEntry
export interface WebgpuBindGroupLayoutEntry { binding: number, visibility: number, ty: WebgpuBindingType }
export function takeWebgpuBindGroupLayoutEntry(r: Reader): WebgpuBindGroupLayoutEntry { return { binding: r.u32(), visibility: r.u32(), ty: takeWebgpuBindingType(r) } }
export function putWebgpuBindGroupLayoutEntry(w: Writer, x: WebgpuBindGroupLayoutEntry) { w.u32(x.binding); w.u32(x.visibility); putWebgpuBindingType(w, x.ty) }

// webgpu.BindGroupLayoutDescriptor
export interface WebgpuBindGroupLayoutDescriptor { label: string, entries: Array<WebgpuBindGroupLayoutEntry> }
export function takeWebgpuBindGroupLayoutDescriptor(r: Reader): WebgpuBindGroupLayoutDescriptor { return { label: r.str(), entries: r.many(() => takeWebgpuBindGroupLayoutEntry(r)) } }
export function putWebgpuBindGroupLayoutDescriptor(w: Writer, x: WebgpuBindGroupLayoutDescriptor) { w.str(x.label); w.many(x.entries, x => putWebgpuBindGroupLayoutEntry(w, x)) }

// webgpu.BindGroupLayout
export interface WebgpuBindGroupLayout { id: WebgpuId }
export function takeWebgpuBindGroupLayout(r: Reader): WebgpuBindGroupLayout { return { id: takeWebgpuId(r) } }
export function putWebgpuBindGroupLayout(w: Writer, x: WebgpuBindGroupLayout) { putWebgpuId(w, x.id) }

// webgpu.PipelineLayoutDescriptor
export interface WebgpuPipelineLayoutDescriptor { label: string, bind_group_layouts: Array<WebgpuBindGroupLayout> }
export function takeWebgpuPipelineLayoutDescriptor(r: Reader): WebgpuPipelineLayoutDescriptor { return { label: r.str(), bind_group_layouts: r.many(() => takeWebgpuBindGroupLayout(r)) } }
export function putWebgpuPipelineLayoutDescriptor(w: Writer, x: WebgpuPipelineLayoutDescriptor) { w.str(x.label); w.many(x.bind_group_layouts, x => putWebgpuBindGroupLayout(w, x)) }

// webgpu.Buffer
export interface WebgpuBuffer { id: WebgpuId }
export function takeWebgpuBuffer(r: Reader): WebgpuBuffer { return { id: takeWebgpuId(r) } }
export function putWebgpuBuffer(w: Writer, x: WebgpuBuffer) { putWebgpuId(w, x.id) }

// webgpu.Sampler
export interface WebgpuSampler { id: WebgpuId }
export function takeWebgpuSampler(r: Reader): WebgpuSampler { return { id: takeWebgpuId(r) } }
export function putWebgpuSampler(w: Writer, x: WebgpuSampler) { putWebgpuId(w, x.id) }

// webgpu.TextureView
export interface WebgpuTextureView { id: WebgpuId }
export function takeWebgpuTextureView(r: Reader): WebgpuTextureView { return { id: takeWebgpuId(r) } }
export function putWebgpuTextureView(w: Writer, x: WebgpuTextureView) { putWebgpuId(w, x.id) }

// webgpu.BindingResource
export type WebgpuBindingResource =
  | { is: 'Buffer', 0: WebgpuBuffer }
  | { is: 'BufferPart', buffer: WebgpuBuffer, offset: bigint, size: bigint }
  | { is: 'Sampler', 0: WebgpuSampler }
  | { is: 'TextureView', 0: WebgpuTextureView }
export function takeWebgpuBindingResource(r: Reader): WebgpuBindingResource {
  switch (r.tag()) {
    case 0: return { is: 'Buffer', 0: takeWebgpuBuffer(r) }
    case 1: return { is: 'BufferPart', buffer: takeWebgpuBuffer(r), offset: r.u64(), size: r.u64() }
    case 2: return { is: 'Sampler', 0: takeWebgpuSampler(r) }
    case 3: return { is: 'TextureView', 0: takeWebgpuTextureView(r) }
    default: return r.wrong('webgpu.BindingResource')
  }
}
export function putWebgpuBindingResource(w: Writer, x: WebgpuBindingResource) {
  switch (x.is) {
    case 'Buffer': w.tag(0); putWebgpuBuffer(w, x[0]); break
    case 'BufferPart': w.tag(1); putWebgpuBuffer(w, x.buffer); w.u64(x.offset); w.u64(x.size); break
    case 'Sampler': w.tag(2); putWebgpuSampler(w, x[0]); break
    case 'TextureView': w.tag(3); putWebgpuTextureView(w, x[0]); break
  }
}

// webgpu.BindGroupEntry
export interface WebgpuBindGroupEntry { binding: number, resource: WebgpuBindingResource }
export function takeWebgpuBindGroupEntry(r: Reader): WebgpuBindGroupEntry { return { binding: r.u32(), resource: takeWebgpuBindingResource(r) } }
export function putWebgpuBindGroupEntry(w: Writer, x: WebgpuBindGroupEntry) { w.u32(x.binding); putWebgpuBindingResource(w, x.resource) }

// webgpu.BindGroupDescriptor
export interface WebgpuBindGroupDescriptor { label: string, layout: WebgpuBindGroupLayout, entries: Array<WebgpuBindGroupEntry> }
export function takeWebgpuBindGroupDescriptor(r: Reader): WebgpuBindGroupDescriptor { return { label: r.str(), layout: takeWebgpuBindGroupLayout(r), entries: r.many(() => takeWebgpuBindGroupEntry(r)) } }
export function putWebgpuBindGroupDescriptor(w: Writer, x: WebgpuBindGroupDescriptor) { w.str(x.label); putWebgpuBindGroupLayout(w, x.layout); w.many(x.entries, x => putWebgpuBindGroupEntry(w, x)) }

// webgpu.PipelineLayout
export interface WebgpuPipelineLayout { id: WebgpuId }
export function takeWebgpuPipelineLayout(r: Reader): WebgpuPipelineLayout { return { id: takeWebgpuId(r) } }
export function putWebgpuPipelineLayout(w: Writer, x: WebgpuPipelineLayout) { putWebgpuId(w, x.id) }

// webgpu.ShaderModule
export interface WebgpuShaderModule { id: WebgpuId }
export function takeWebgpuShaderModule(r: Reader): WebgpuShaderModule { return { id: takeWebgpuId(r) } }
export function putWebgpuShaderModule(w: Writer, x: WebgpuShaderModule) { putWebgpuId(w, x.id) }

// webgpu.Constant
export interface WebgpuConstant { name: string, value: number }
export function takeWebgpuConstant(r: Reader): WebgpuConstant { return { name: r.str(), value: r.f64() } }
export function putWebgpuConstant(w: Writer, x: WebgpuConstant) { w.str(x.name); w.f64(x.value) }

// webgpu.VertexStepMode
const namesWebgpuVertexStepMode = ['Vertex', 'Instance'] as const
export type WebgpuVertexStepMode = typeof namesWebgpuVertexStepMode[number]
export function takeWebgpuVertexStepMode(r: Reader): WebgpuVertexStepMode { return namesWebgpuVertexStepMode[r.tag()] ?? r.wrong('webgpu.VertexStepMode') }
export function putWebgpuVertexStepMode(w: Writer, x: WebgpuVertexStepMode) { w.tag(namesWebgpuVertexStepMode.indexOf(x)) }

// webgpu.VertexFormat
const namesWebgpuVertexFormat = ['Uint8', 'Uint8x2', 'Uint8x4', 'Sint8', 'Sint8x2', 'Sint8x4', 'Unorm8', 'Unorm8x2', 'Unorm8x4', 'Snorm8', 'Snorm8x2', 'Snorm8x4', 'Uint16', 'Uint16x2', 'Uint16x4', 'Sint16', 'Sint16x2', 'Sint16x4', 'Unorm16', 'Unorm16x2', 'Unorm16x4', 'Snorm16', 'Snorm16x2', 'Snorm16x4', 'Float16', 'Float16x2', 'Float16x4', 'Float32', 'Float32x2', 'Float32x3', 'Float32x4', 'Uint32', 'Uint32x2', 'Uint32x3', 'Uint32x4', 'Sint32', 'Sint32x2', 'Sint32x3', 'Sint32x4', 'Unorm10_10_10_2', 'Unorm8x4Bgra'] as const
export type WebgpuVertexFormat = typeof namesWebgpuVertexFormat[number]
export function takeWebgpuVertexFormat(r: Reader): WebgpuVertexFormat { return namesWebgpuVertexFormat[r.tag()] ?? r.wrong('webgpu.VertexFormat') }
export function putWebgpuVertexFormat(w: Writer, x: WebgpuVertexFormat) { w.tag(namesWebgpuVertexFormat.indexOf(x)) }

// webgpu.VertexAttribute
export interface WebgpuVertexAttribute { format: WebgpuVertexFormat, offset: bigint, shader_location: number }
export function takeWebgpuVertexAttribute(r: Reader): WebgpuVertexAttribute { return { format: takeWebgpuVertexFormat(r), offset: r.u64(), shader_location: r.u32() } }
export function putWebgpuVertexAttribute(w: Writer, x: WebgpuVertexAttribute) { putWebgpuVertexFormat(w, x.format); w.u64(x.offset); w.u32(x.shader_location) }

// webgpu.VertexBufferLayout
export interface WebgpuVertexBufferLayout { array_stride: bigint, step_mode: WebgpuVertexStepMode, attributes: Array<WebgpuVertexAttribute> }
export function takeWebgpuVertexBufferLayout(r: Reader): WebgpuVertexBufferLayout { return { array_stride: r.u64(), step_mode: takeWebgpuVertexStepMode(r), attributes: r.many(() => takeWebgpuVertexAttribute(r)) } }
export function putWebgpuVertexBufferLayout(w: Writer, x: WebgpuVertexBufferLayout) { w.u64(x.array_stride); putWebgpuVertexStepMode(w, x.step_mode); w.many(x.attributes, x => putWebgpuVertexAttribute(w, x)) }

// webgpu.VertexState
export interface WebgpuVertexState { module: WebgpuShaderModule, entry_point: string, constants: Array<WebgpuConstant>, buffers: Array<WebgpuVertexBufferLayout> }
export function takeWebgpuVertexState(r: Reader): WebgpuVertexState { return { module: takeWebgpuShaderModule(r), entry_point: r.str(), constants: r.many(() => takeWebgpuConstant(r)), buffers: r.many(() => takeWebgpuVertexBufferLayout(r)) } }
export function putWebgpuVertexState(w: Writer, x: WebgpuVertexState) { putWebgpuShaderModule(w, x.module); w.str(x.entry_point); w.many(x.constants, x => putWebgpuConstant(w, x)); w.many(x.buffers, x => putWebgpuVertexBufferLayout(w, x)) }

// webgpu.PrimitiveTopology
const namesWebgpuPrimitiveTopology = ['PointList', 'LineList', 'LineStrip', 'TriangleList', 'TriangleStrip'] as const
export type WebgpuPrimitiveTopology = typeof namesWebgpuPrimitiveTopology[number]
export function takeWebgpuPrimitiveTopology(r: Reader): WebgpuPrimitiveTopology { return namesWebgpuPrimitiveTopology[r.tag()] ?? r.wrong('webgpu.PrimitiveTopology') }
export function putWebgpuPrimitiveTopology(w: Writer, x: WebgpuPrimitiveTopology) { w.tag(namesWebgpuPrimitiveTopology.indexOf(x)) }

// webgpu.IndexFormat
const namesWebgpuIndexFormat = ['Uint16', 'Uint32'] as const
export type WebgpuIndexFormat = typeof namesWebgpuIndexFormat[number]
export function takeWebgpuIndexFormat(r: Reader): WebgpuIndexFormat { return namesWebgpuIndexFormat[r.tag()] ?? r.wrong('webgpu.IndexFormat') }
export function putWebgpuIndexFormat(w: Writer, x: WebgpuIndexFormat) { w.tag(namesWebgpuIndexFormat.indexOf(x)) }

// webgpu.FrontFace
const namesWebgpuFrontFace = ['Ccw', 'Cw'] as const
export type WebgpuFrontFace = typeof namesWebgpuFrontFace[number]
export function takeWebgpuFrontFace(r: Reader): WebgpuFrontFace { return namesWebgpuFrontFace[r.tag()] ?? r.wrong('webgpu.FrontFace') }
export function putWebgpuFrontFace(w: Writer, x: WebgpuFrontFace) { w.tag(namesWebgpuFrontFace.indexOf(x)) }

// webgpu.Face
const namesWebgpuFace = ['Front', 'Back'] as const
export type WebgpuFace = typeof namesWebgpuFace[number]
export function takeWebgpuFace(r: Reader): WebgpuFace { return namesWebgpuFace[r.tag()] ?? r.wrong('webgpu.Face') }
export function putWebgpuFace(w: Writer, x: WebgpuFace) { w.tag(namesWebgpuFace.indexOf(x)) }

// webgpu.PrimitiveState
export interface WebgpuPrimitiveState { topology: WebgpuPrimitiveTopology, strip_index_format: WebgpuIndexFormat | null, front_face: WebgpuFrontFace, cull_mode: WebgpuFace | null }
export function takeWebgpuPrimitiveState(r: Reader): WebgpuPrimitiveState { return { topology: takeWebgpuPrimitiveTopology(r), strip_index_format: r.maybe(() => takeWebgpuIndexFormat(r)), front_face: takeWebgpuFrontFace(r), cull_mode: r.maybe(() => takeWebgpuFace(r)) } }
export function putWebgpuPrimitiveState(w: Writer, x: WebgpuPrimitiveState) { putWebgpuPrimitiveTopology(w, x.topology); w.maybe(x.strip_index_format, x => putWebgpuIndexFormat(w, x)); putWebgpuFrontFace(w, x.front_face); w.maybe(x.cull_mode, x => putWebgpuFace(w, x)) }

// webgpu.StencilOperation
const namesWebgpuStencilOperation = ['Keep', 'Zero', 'Replace', 'Invert', 'IncrementClamp', 'DecrementClamp', 'IncrementWrap', 'DecrementWrap'] as const
export type WebgpuStencilOperation = typeof namesWebgpuStencilOperation[number]
export function takeWebgpuStencilOperation(r: Reader): WebgpuStencilOperation { return namesWebgpuStencilOperation[r.tag()] ?? r.wrong('webgpu.StencilOperation') }
export function putWebgpuStencilOperation(w: Writer, x: WebgpuStencilOperation) { w.tag(namesWebgpuStencilOperation.indexOf(x)) }

// webgpu.StencilFaceState
export interface WebgpuStencilFaceState { compare: WebgpuCompareFunction, fail_op: WebgpuStencilOperation, depth_fail_op: WebgpuStencilOperation, pass_op: WebgpuStencilOperation }
export function takeWebgpuStencilFaceState(r: Reader): WebgpuStencilFaceState { return { compare: takeWebgpuCompareFunction(r), fail_op: takeWebgpuStencilOperation(r), depth_fail_op: takeWebgpuStencilOperation(r), pass_op: takeWebgpuStencilOperation(r) } }
export function putWebgpuStencilFaceState(w: Writer, x: WebgpuStencilFaceState) { putWebgpuCompareFunction(w, x.compare); putWebgpuStencilOperation(w, x.fail_op); putWebgpuStencilOperation(w, x.depth_fail_op); putWebgpuStencilOperation(w, x.pass_op) }

// webgpu.DepthStencilState
export interface WebgpuDepthStencilState { format: WebgpuTextureFormat, depth_write_enabled: boolean, depth_compare: WebgpuCompareFunction, stencil_front: WebgpuStencilFaceState, stencil_back: WebgpuStencilFaceState, stencil_read_mask: number, stencil_write_mask: number, depth_bias: number, depth_bias_slope_scale: number, depth_bias_clamp: number }
export function takeWebgpuDepthStencilState(r: Reader): WebgpuDepthStencilState { return { format: takeWebgpuTextureFormat(r), depth_write_enabled: r.bool(), depth_compare: takeWebgpuCompareFunction(r), stencil_front: takeWebgpuStencilFaceState(r), stencil_back: takeWebgpuStencilFaceState(r), stencil_read_mask: r.u32(), stencil_write_mask: r.u32(), depth_bias: r.i32(), depth_bias_slope_scale: r.f32(), depth_bias_clamp: r.f32() } }
export function putWebgpuDepthStencilState(w: Writer, x: WebgpuDepthStencilState) { putWebgpuTextureFormat(w, x.format); w.bool(x.depth_write_enabled); putWebgpuCompareFunction(w, x.depth_compare); putWebgpuStencilFaceState(w, x.stencil_front); putWebgpuStencilFaceState(w, x.stencil_back); w.u32(x.stencil_read_mask); w.u32(x.stencil_write_mask); w.i32(x.depth_bias); w.f32(x.depth_bias_slope_scale); w.f32(x.depth_bias_clamp) }

// webgpu.MultisampleState
export interface WebgpuMultisampleState { count: number, mask: number, alpha_to_coverage_enabled: boolean }
export function takeWebgpuMultisampleState(r: Reader): WebgpuMultisampleState { return { count: r.u32(), mask: r.u32(), alpha_to_coverage_enabled: r.bool() } }
export function putWebgpuMultisampleState(w: Writer, x: WebgpuMultisampleState) { w.u32(x.count); w.u32(x.mask); w.bool(x.alpha_to_coverage_enabled) }

// webgpu.BlendFactor
const namesWebgpuBlendFactor = ['Zero', 'One', 'Src', 'OneMinusSrc', 'SrcAlpha', 'OneMinusSrcAlpha', 'Dst', 'OneMinusDst', 'DstAlpha', 'OneMinusDstAlpha', 'SrcAlphaSaturated', 'Constant', 'OneMinusConstant'] as const
export type WebgpuBlendFactor = typeof namesWebgpuBlendFactor[number]
export function takeWebgpuBlendFactor(r: Reader): WebgpuBlendFactor { return namesWebgpuBlendFactor[r.tag()] ?? r.wrong('webgpu.BlendFactor') }
export function putWebgpuBlendFactor(w: Writer, x: WebgpuBlendFactor) { w.tag(namesWebgpuBlendFactor.indexOf(x)) }

// webgpu.BlendOperation
const namesWebgpuBlendOperation = ['Add', 'Subtract', 'ReverseSubtract', 'Min', 'Max'] as const
export type WebgpuBlendOperation = typeof namesWebgpuBlendOperation[number]
export function takeWebgpuBlendOperation(r: Reader): WebgpuBlendOperation { return namesWebgpuBlendOperation[r.tag()] ?? r.wrong('webgpu.BlendOperation') }
export function putWebgpuBlendOperation(w: Writer, x: WebgpuBlendOperation) { w.tag(namesWebgpuBlendOperation.indexOf(x)) }

// webgpu.BlendComponent
export interface WebgpuBlendComponent { src_factor: WebgpuBlendFactor, dst_factor: WebgpuBlendFactor, operation: WebgpuBlendOperation }
export function takeWebgpuBlendComponent(r: Reader): WebgpuBlendComponent { return { src_factor: takeWebgpuBlendFactor(r), dst_factor: takeWebgpuBlendFactor(r), operation: takeWebgpuBlendOperation(r) } }
export function putWebgpuBlendComponent(w: Writer, x: WebgpuBlendComponent) { putWebgpuBlendFactor(w, x.src_factor); putWebgpuBlendFactor(w, x.dst_factor); putWebgpuBlendOperation(w, x.operation) }

// webgpu.BlendState
export interface WebgpuBlendState { color: WebgpuBlendComponent, alpha: WebgpuBlendComponent }
export function takeWebgpuBlendState(r: Reader): WebgpuBlendState { return { color: takeWebgpuBlendComponent(r), alpha: takeWebgpuBlendComponent(r) } }
export function putWebgpuBlendState(w: Writer, x: WebgpuBlendState) { putWebgpuBlendComponent(w, x.color); putWebgpuBlendComponent(w, x.alpha) }

// webgpu.ColorTargetState
export interface WebgpuColorTargetState { format: WebgpuTextureFormat, blend: WebgpuBlendState | null, write_mask: number }
export function takeWebgpuColorTargetState(r: Reader): WebgpuColorTargetState { return { format: takeWebgpuTextureFormat(r), blend: r.maybe(() => takeWebgpuBlendState(r)), write_mask: r.u32() } }
export function putWebgpuColorTargetState(w: Writer, x: WebgpuColorTargetState) { putWebgpuTextureFormat(w, x.format); w.maybe(x.blend, x => putWebgpuBlendState(w, x)); w.u32(x.write_mask) }

// webgpu.FragmentState
export interface WebgpuFragmentState { module: WebgpuShaderModule, entry_point: string, constants: Array<WebgpuConstant>, targets: Array<WebgpuColorTargetState> }
export function takeWebgpuFragmentState(r: Reader): WebgpuFragmentState { return { module: takeWebgpuShaderModule(r), entry_point: r.str(), constants: r.many(() => takeWebgpuConstant(r)), targets: r.many(() => takeWebgpuColorTargetState(r)) } }
export function putWebgpuFragmentState(w: Writer, x: WebgpuFragmentState) { putWebgpuShaderModule(w, x.module); w.str(x.entry_point); w.many(x.constants, x => putWebgpuConstant(w, x)); w.many(x.targets, x => putWebgpuColorTargetState(w, x)) }

// webgpu.RenderPipelineDescriptor
export interface WebgpuRenderPipelineDescriptor { label: string, layout: WebgpuPipelineLayout | null, vertex: WebgpuVertexState, primitive: WebgpuPrimitiveState, depth_stencil: WebgpuDepthStencilState | null, multisample: WebgpuMultisampleState, fragment: WebgpuFragmentState | null }
export function takeWebgpuRenderPipelineDescriptor(r: Reader): WebgpuRenderPipelineDescriptor { return { label: r.str(), layout: r.maybe(() => takeWebgpuPipelineLayout(r)), vertex: takeWebgpuVertexState(r), primitive: takeWebgpuPrimitiveState(r), depth_stencil: r.maybe(() => takeWebgpuDepthStencilState(r)), multisample: takeWebgpuMultisampleState(r), fragment: r.maybe(() => takeWebgpuFragmentState(r)) } }
export function putWebgpuRenderPipelineDescriptor(w: Writer, x: WebgpuRenderPipelineDescriptor) { w.str(x.label); w.maybe(x.layout, x => putWebgpuPipelineLayout(w, x)); putWebgpuVertexState(w, x.vertex); putWebgpuPrimitiveState(w, x.primitive); w.maybe(x.depth_stencil, x => putWebgpuDepthStencilState(w, x)); putWebgpuMultisampleState(w, x.multisample); w.maybe(x.fragment, x => putWebgpuFragmentState(w, x)) }

// webgpu.ComputePipelineDescriptor
export interface WebgpuComputePipelineDescriptor { label: string, layout: WebgpuPipelineLayout | null, module: WebgpuShaderModule, entry_point: string, constants: Array<WebgpuConstant> }
export function takeWebgpuComputePipelineDescriptor(r: Reader): WebgpuComputePipelineDescriptor { return { label: r.str(), layout: r.maybe(() => takeWebgpuPipelineLayout(r)), module: takeWebgpuShaderModule(r), entry_point: r.str(), constants: r.many(() => takeWebgpuConstant(r)) } }
export function putWebgpuComputePipelineDescriptor(w: Writer, x: WebgpuComputePipelineDescriptor) { w.str(x.label); w.maybe(x.layout, x => putWebgpuPipelineLayout(w, x)); putWebgpuShaderModule(w, x.module); w.str(x.entry_point); w.many(x.constants, x => putWebgpuConstant(w, x)) }

// webgpu.Texture
export interface WebgpuTexture { id: WebgpuId }
export function takeWebgpuTexture(r: Reader): WebgpuTexture { return { id: takeWebgpuId(r) } }
export function putWebgpuTexture(w: Writer, x: WebgpuTexture) { putWebgpuId(w, x.id) }

// webgpu.Origin3d
export interface WebgpuOrigin3d { x: number, y: number, z: number }
export function takeWebgpuOrigin3d(r: Reader): WebgpuOrigin3d { return { x: r.u32(), y: r.u32(), z: r.u32() } }
export function putWebgpuOrigin3d(w: Writer, x: WebgpuOrigin3d) { w.u32(x.x); w.u32(x.y); w.u32(x.z) }

// webgpu.TextureSpot
export interface WebgpuTextureSpot { texture: WebgpuTexture, mip_level: number, origin: WebgpuOrigin3d, aspect: WebgpuTextureAspect }
export function takeWebgpuTextureSpot(r: Reader): WebgpuTextureSpot { return { texture: takeWebgpuTexture(r), mip_level: r.u32(), origin: takeWebgpuOrigin3d(r), aspect: takeWebgpuTextureAspect(r) } }
export function putWebgpuTextureSpot(w: Writer, x: WebgpuTextureSpot) { putWebgpuTexture(w, x.texture); w.u32(x.mip_level); putWebgpuOrigin3d(w, x.origin); putWebgpuTextureAspect(w, x.aspect) }

// webgpu.Rows
export interface WebgpuRows { offset: bigint, bytes_per_row: number, rows_per_image: number | null }
export function takeWebgpuRows(r: Reader): WebgpuRows { return { offset: r.u64(), bytes_per_row: r.u32(), rows_per_image: r.maybe(() => r.u32()) } }
export function putWebgpuRows(w: Writer, x: WebgpuRows) { w.u64(x.offset); w.u32(x.bytes_per_row); w.maybe(x.rows_per_image, x => w.u32(x)) }

// webgpu.Color
export interface WebgpuColor { r: number, g: number, b: number, a: number }
export function takeWebgpuColor(r: Reader): WebgpuColor { return { r: r.f64(), g: r.f64(), b: r.f64(), a: r.f64() } }
export function putWebgpuColor(w: Writer, x: WebgpuColor) { w.f64(x.r); w.f64(x.g); w.f64(x.b); w.f64(x.a) }

// webgpu.LoadOp
export type WebgpuLoadOp =
  | { is: 'Clear', 0: WebgpuColor }
  | { is: 'Load' }
export function takeWebgpuLoadOp(r: Reader): WebgpuLoadOp {
  switch (r.tag()) {
    case 0: return { is: 'Clear', 0: takeWebgpuColor(r) }
    case 1: return { is: 'Load' }
    default: return r.wrong('webgpu.LoadOp')
  }
}
export function putWebgpuLoadOp(w: Writer, x: WebgpuLoadOp) {
  switch (x.is) {
    case 'Clear': w.tag(0); putWebgpuColor(w, x[0]); break
    case 'Load': w.tag(1); break
  }
}

// webgpu.StoreOp
const namesWebgpuStoreOp = ['Store', 'Discard'] as const
export type WebgpuStoreOp = typeof namesWebgpuStoreOp[number]
export function takeWebgpuStoreOp(r: Reader): WebgpuStoreOp { return namesWebgpuStoreOp[r.tag()] ?? r.wrong('webgpu.StoreOp') }
export function putWebgpuStoreOp(w: Writer, x: WebgpuStoreOp) { w.tag(namesWebgpuStoreOp.indexOf(x)) }

// webgpu.ColorAttachment
export interface WebgpuColorAttachment { view: WebgpuTextureView, resolve_target: WebgpuTextureView | null, load: WebgpuLoadOp, store: WebgpuStoreOp }
export function takeWebgpuColorAttachment(r: Reader): WebgpuColorAttachment { return { view: takeWebgpuTextureView(r), resolve_target: r.maybe(() => takeWebgpuTextureView(r)), load: takeWebgpuLoadOp(r), store: takeWebgpuStoreOp(r) } }
export function putWebgpuColorAttachment(w: Writer, x: WebgpuColorAttachment) { putWebgpuTextureView(w, x.view); w.maybe(x.resolve_target, x => putWebgpuTextureView(w, x)); putWebgpuLoadOp(w, x.load); putWebgpuStoreOp(w, x.store) }

// webgpu.DepthStencilAttachment
export interface WebgpuDepthStencilAttachment { view: WebgpuTextureView, depth_clear: number | null, depth_store: WebgpuStoreOp, has_stencil: boolean, stencil_clear: number | null, stencil_store: WebgpuStoreOp }
export function takeWebgpuDepthStencilAttachment(r: Reader): WebgpuDepthStencilAttachment { return { view: takeWebgpuTextureView(r), depth_clear: r.maybe(() => r.f32()), depth_store: takeWebgpuStoreOp(r), has_stencil: r.bool(), stencil_clear: r.maybe(() => r.u32()), stencil_store: takeWebgpuStoreOp(r) } }
export function putWebgpuDepthStencilAttachment(w: Writer, x: WebgpuDepthStencilAttachment) { putWebgpuTextureView(w, x.view); w.maybe(x.depth_clear, x => w.f32(x)); putWebgpuStoreOp(w, x.depth_store); w.bool(x.has_stencil); w.maybe(x.stencil_clear, x => w.u32(x)); putWebgpuStoreOp(w, x.stencil_store) }

// webgpu.RenderPassDescriptor
export interface WebgpuRenderPassDescriptor { label: string, color_attachments: Array<WebgpuColorAttachment>, depth_stencil_attachment: WebgpuDepthStencilAttachment | null }
export function takeWebgpuRenderPassDescriptor(r: Reader): WebgpuRenderPassDescriptor { return { label: r.str(), color_attachments: r.many(() => takeWebgpuColorAttachment(r)), depth_stencil_attachment: r.maybe(() => takeWebgpuDepthStencilAttachment(r)) } }
export function putWebgpuRenderPassDescriptor(w: Writer, x: WebgpuRenderPassDescriptor) { w.str(x.label); w.many(x.color_attachments, x => putWebgpuColorAttachment(w, x)); w.maybe(x.depth_stencil_attachment, x => putWebgpuDepthStencilAttachment(w, x)) }

// webgpu.Command
export type WebgpuCommand =
  | { is: 'BeginRenderPass', 0: WebgpuRenderPassDescriptor }
  | { is: 'BeginComputePass', 0: string }
  | { is: 'EndPass' }
  | { is: 'SetRenderPipeline', 0: WebgpuId }
  | { is: 'SetComputePipeline', 0: WebgpuId }
  | { is: 'SetBindGroup', index: number, group: WebgpuId, offsets: Array<number> }
  | { is: 'SetVertexBuffer', slot: number, buffer: WebgpuId, offset: bigint, size: bigint | null }
  | { is: 'SetIndexBuffer', buffer: WebgpuId, format: WebgpuIndexFormat, offset: bigint, size: bigint | null }
  | { is: 'SetViewport', x: number, y: number, width: number, height: number, min_depth: number, max_depth: number }
  | { is: 'SetScissorRect', x: number, y: number, width: number, height: number }
  | { is: 'SetBlendConstant', 0: WebgpuColor }
  | { is: 'SetStencilReference', 0: number }
  | { is: 'Draw', vertex_count: number, instance_count: number, first_vertex: number, first_instance: number }
  | { is: 'DrawIndexed', index_count: number, instance_count: number, first_index: number, base_vertex: number, first_instance: number }
  | { is: 'DrawIndirect', buffer: WebgpuId, offset: bigint }
  | { is: 'DrawIndexedIndirect', buffer: WebgpuId, offset: bigint }
  | { is: 'Dispatch', x: number, y: number, z: number }
  | { is: 'DispatchIndirect', buffer: WebgpuId, offset: bigint }
  | { is: 'CopyBufferToBuffer', from: WebgpuId, from_offset: bigint, to: WebgpuId, to_offset: bigint, size: bigint }
  | { is: 'CopyBufferToTexture', from: WebgpuId, rows: WebgpuRows, to: WebgpuTextureSpot, size: WebgpuExtent3d }
  | { is: 'CopyTextureToBuffer', from: WebgpuTextureSpot, to: WebgpuId, rows: WebgpuRows, size: WebgpuExtent3d }
  | { is: 'CopyTextureToTexture', from: WebgpuTextureSpot, to: WebgpuTextureSpot, size: WebgpuExtent3d }
  | { is: 'ClearBuffer', buffer: WebgpuId, offset: bigint, size: bigint | null }
  | { is: 'PushDebugGroup', 0: string }
  | { is: 'PopDebugGroup' }
export function takeWebgpuCommand(r: Reader): WebgpuCommand {
  switch (r.tag()) {
    case 0: return { is: 'BeginRenderPass', 0: takeWebgpuRenderPassDescriptor(r) }
    case 1: return { is: 'BeginComputePass', 0: r.str() }
    case 2: return { is: 'EndPass' }
    case 3: return { is: 'SetRenderPipeline', 0: takeWebgpuId(r) }
    case 4: return { is: 'SetComputePipeline', 0: takeWebgpuId(r) }
    case 5: return { is: 'SetBindGroup', index: r.u32(), group: takeWebgpuId(r), offsets: r.many(() => r.u32()) }
    case 6: return { is: 'SetVertexBuffer', slot: r.u32(), buffer: takeWebgpuId(r), offset: r.u64(), size: r.maybe(() => r.u64()) }
    case 7: return { is: 'SetIndexBuffer', buffer: takeWebgpuId(r), format: takeWebgpuIndexFormat(r), offset: r.u64(), size: r.maybe(() => r.u64()) }
    case 8: return { is: 'SetViewport', x: r.f32(), y: r.f32(), width: r.f32(), height: r.f32(), min_depth: r.f32(), max_depth: r.f32() }
    case 9: return { is: 'SetScissorRect', x: r.u32(), y: r.u32(), width: r.u32(), height: r.u32() }
    case 10: return { is: 'SetBlendConstant', 0: takeWebgpuColor(r) }
    case 11: return { is: 'SetStencilReference', 0: r.u32() }
    case 12: return { is: 'Draw', vertex_count: r.u32(), instance_count: r.u32(), first_vertex: r.u32(), first_instance: r.u32() }
    case 13: return { is: 'DrawIndexed', index_count: r.u32(), instance_count: r.u32(), first_index: r.u32(), base_vertex: r.i32(), first_instance: r.u32() }
    case 14: return { is: 'DrawIndirect', buffer: takeWebgpuId(r), offset: r.u64() }
    case 15: return { is: 'DrawIndexedIndirect', buffer: takeWebgpuId(r), offset: r.u64() }
    case 16: return { is: 'Dispatch', x: r.u32(), y: r.u32(), z: r.u32() }
    case 17: return { is: 'DispatchIndirect', buffer: takeWebgpuId(r), offset: r.u64() }
    case 18: return { is: 'CopyBufferToBuffer', from: takeWebgpuId(r), from_offset: r.u64(), to: takeWebgpuId(r), to_offset: r.u64(), size: r.u64() }
    case 19: return { is: 'CopyBufferToTexture', from: takeWebgpuId(r), rows: takeWebgpuRows(r), to: takeWebgpuTextureSpot(r), size: takeWebgpuExtent3d(r) }
    case 20: return { is: 'CopyTextureToBuffer', from: takeWebgpuTextureSpot(r), to: takeWebgpuId(r), rows: takeWebgpuRows(r), size: takeWebgpuExtent3d(r) }
    case 21: return { is: 'CopyTextureToTexture', from: takeWebgpuTextureSpot(r), to: takeWebgpuTextureSpot(r), size: takeWebgpuExtent3d(r) }
    case 22: return { is: 'ClearBuffer', buffer: takeWebgpuId(r), offset: r.u64(), size: r.maybe(() => r.u64()) }
    case 23: return { is: 'PushDebugGroup', 0: r.str() }
    case 24: return { is: 'PopDebugGroup' }
    default: return r.wrong('webgpu.Command')
  }
}
export function putWebgpuCommand(w: Writer, x: WebgpuCommand) {
  switch (x.is) {
    case 'BeginRenderPass': w.tag(0); putWebgpuRenderPassDescriptor(w, x[0]); break
    case 'BeginComputePass': w.tag(1); w.str(x[0]); break
    case 'EndPass': w.tag(2); break
    case 'SetRenderPipeline': w.tag(3); putWebgpuId(w, x[0]); break
    case 'SetComputePipeline': w.tag(4); putWebgpuId(w, x[0]); break
    case 'SetBindGroup': w.tag(5); w.u32(x.index); putWebgpuId(w, x.group); w.many(x.offsets, x => w.u32(x)); break
    case 'SetVertexBuffer': w.tag(6); w.u32(x.slot); putWebgpuId(w, x.buffer); w.u64(x.offset); w.maybe(x.size, x => w.u64(x)); break
    case 'SetIndexBuffer': w.tag(7); putWebgpuId(w, x.buffer); putWebgpuIndexFormat(w, x.format); w.u64(x.offset); w.maybe(x.size, x => w.u64(x)); break
    case 'SetViewport': w.tag(8); w.f32(x.x); w.f32(x.y); w.f32(x.width); w.f32(x.height); w.f32(x.min_depth); w.f32(x.max_depth); break
    case 'SetScissorRect': w.tag(9); w.u32(x.x); w.u32(x.y); w.u32(x.width); w.u32(x.height); break
    case 'SetBlendConstant': w.tag(10); putWebgpuColor(w, x[0]); break
    case 'SetStencilReference': w.tag(11); w.u32(x[0]); break
    case 'Draw': w.tag(12); w.u32(x.vertex_count); w.u32(x.instance_count); w.u32(x.first_vertex); w.u32(x.first_instance); break
    case 'DrawIndexed': w.tag(13); w.u32(x.index_count); w.u32(x.instance_count); w.u32(x.first_index); w.i32(x.base_vertex); w.u32(x.first_instance); break
    case 'DrawIndirect': w.tag(14); putWebgpuId(w, x.buffer); w.u64(x.offset); break
    case 'DrawIndexedIndirect': w.tag(15); putWebgpuId(w, x.buffer); w.u64(x.offset); break
    case 'Dispatch': w.tag(16); w.u32(x.x); w.u32(x.y); w.u32(x.z); break
    case 'DispatchIndirect': w.tag(17); putWebgpuId(w, x.buffer); w.u64(x.offset); break
    case 'CopyBufferToBuffer': w.tag(18); putWebgpuId(w, x.from); w.u64(x.from_offset); putWebgpuId(w, x.to); w.u64(x.to_offset); w.u64(x.size); break
    case 'CopyBufferToTexture': w.tag(19); putWebgpuId(w, x.from); putWebgpuRows(w, x.rows); putWebgpuTextureSpot(w, x.to); putWebgpuExtent3d(w, x.size); break
    case 'CopyTextureToBuffer': w.tag(20); putWebgpuTextureSpot(w, x.from); putWebgpuId(w, x.to); putWebgpuRows(w, x.rows); putWebgpuExtent3d(w, x.size); break
    case 'CopyTextureToTexture': w.tag(21); putWebgpuTextureSpot(w, x.from); putWebgpuTextureSpot(w, x.to); putWebgpuExtent3d(w, x.size); break
    case 'ClearBuffer': w.tag(22); putWebgpuId(w, x.buffer); w.u64(x.offset); w.maybe(x.size, x => w.u64(x)); break
    case 'PushDebugGroup': w.tag(23); w.str(x[0]); break
    case 'PopDebugGroup': w.tag(24); break
  }
}

// webgpu.MapMode
const namesWebgpuMapMode = ['Read', 'Write'] as const
export type WebgpuMapMode = typeof namesWebgpuMapMode[number]
export function takeWebgpuMapMode(r: Reader): WebgpuMapMode { return namesWebgpuMapMode[r.tag()] ?? r.wrong('webgpu.MapMode') }
export function putWebgpuMapMode(w: Writer, x: WebgpuMapMode) { w.tag(namesWebgpuMapMode.indexOf(x)) }

// webgpu.Op
export type WebgpuOp =
  | { is: 'CreateBuffer', id: WebgpuId, desc: WebgpuBufferDescriptor }
  | { is: 'CreateTexture', id: WebgpuId, desc: WebgpuTextureDescriptor }
  | { is: 'CreateAttachment', id: WebgpuId, format: WebgpuTextureFormat, sample_count: number }
  | { is: 'CreateView', id: WebgpuId, texture: WebgpuId, desc: WebgpuTextureViewDescriptor }
  | { is: 'CreateSampler', id: WebgpuId, desc: WebgpuSamplerDescriptor }
  | { is: 'CreateShader', id: WebgpuId, label: string, code: string }
  | { is: 'CreateBindGroupLayout', id: WebgpuId, desc: WebgpuBindGroupLayoutDescriptor }
  | { is: 'LayoutOf', id: WebgpuId, pipeline: WebgpuId, group: number }
  | { is: 'CreatePipelineLayout', id: WebgpuId, desc: WebgpuPipelineLayoutDescriptor }
  | { is: 'CreateBindGroup', id: WebgpuId, desc: WebgpuBindGroupDescriptor }
  | { is: 'CreateRenderPipeline', id: WebgpuId, desc: WebgpuRenderPipelineDescriptor }
  | { is: 'CreateComputePipeline', id: WebgpuId, desc: WebgpuComputePipelineDescriptor }
  | { is: 'WriteBuffer', buffer: WebgpuId, offset: bigint, data: Uint8Array }
  | { is: 'WriteTexture', to: WebgpuTextureSpot, data: Uint8Array, rows: WebgpuRows, size: WebgpuExtent3d }
  | { is: 'Submit', 0: Array<WebgpuCommand> }
  | { is: 'Map', buffer: WebgpuId, mode: WebgpuMapMode, offset: bigint, size: bigint | null }
  | { is: 'WriteMapped', buffer: WebgpuId, offset: bigint, data: Uint8Array }
  | { is: 'Unmap', 0: WebgpuId }
  | { is: 'Drop', 0: WebgpuId }
  | { is: 'Destroy', 0: WebgpuId }
  | { is: 'Forget', 0: bigint }
export function takeWebgpuOp(r: Reader): WebgpuOp {
  switch (r.tag()) {
    case 0: return { is: 'CreateBuffer', id: takeWebgpuId(r), desc: takeWebgpuBufferDescriptor(r) }
    case 1: return { is: 'CreateTexture', id: takeWebgpuId(r), desc: takeWebgpuTextureDescriptor(r) }
    case 2: return { is: 'CreateAttachment', id: takeWebgpuId(r), format: takeWebgpuTextureFormat(r), sample_count: r.u32() }
    case 3: return { is: 'CreateView', id: takeWebgpuId(r), texture: takeWebgpuId(r), desc: takeWebgpuTextureViewDescriptor(r) }
    case 4: return { is: 'CreateSampler', id: takeWebgpuId(r), desc: takeWebgpuSamplerDescriptor(r) }
    case 5: return { is: 'CreateShader', id: takeWebgpuId(r), label: r.str(), code: r.str() }
    case 6: return { is: 'CreateBindGroupLayout', id: takeWebgpuId(r), desc: takeWebgpuBindGroupLayoutDescriptor(r) }
    case 7: return { is: 'LayoutOf', id: takeWebgpuId(r), pipeline: takeWebgpuId(r), group: r.u32() }
    case 8: return { is: 'CreatePipelineLayout', id: takeWebgpuId(r), desc: takeWebgpuPipelineLayoutDescriptor(r) }
    case 9: return { is: 'CreateBindGroup', id: takeWebgpuId(r), desc: takeWebgpuBindGroupDescriptor(r) }
    case 10: return { is: 'CreateRenderPipeline', id: takeWebgpuId(r), desc: takeWebgpuRenderPipelineDescriptor(r) }
    case 11: return { is: 'CreateComputePipeline', id: takeWebgpuId(r), desc: takeWebgpuComputePipelineDescriptor(r) }
    case 12: return { is: 'WriteBuffer', buffer: takeWebgpuId(r), offset: r.u64(), data: r.bytes() }
    case 13: return { is: 'WriteTexture', to: takeWebgpuTextureSpot(r), data: r.bytes(), rows: takeWebgpuRows(r), size: takeWebgpuExtent3d(r) }
    case 14: return { is: 'Submit', 0: r.many(() => takeWebgpuCommand(r)) }
    case 15: return { is: 'Map', buffer: takeWebgpuId(r), mode: takeWebgpuMapMode(r), offset: r.u64(), size: r.maybe(() => r.u64()) }
    case 16: return { is: 'WriteMapped', buffer: takeWebgpuId(r), offset: r.u64(), data: r.bytes() }
    case 17: return { is: 'Unmap', 0: takeWebgpuId(r) }
    case 18: return { is: 'Drop', 0: takeWebgpuId(r) }
    case 19: return { is: 'Destroy', 0: takeWebgpuId(r) }
    case 20: return { is: 'Forget', 0: r.u64() }
    default: return r.wrong('webgpu.Op')
  }
}
export function putWebgpuOp(w: Writer, x: WebgpuOp) {
  switch (x.is) {
    case 'CreateBuffer': w.tag(0); putWebgpuId(w, x.id); putWebgpuBufferDescriptor(w, x.desc); break
    case 'CreateTexture': w.tag(1); putWebgpuId(w, x.id); putWebgpuTextureDescriptor(w, x.desc); break
    case 'CreateAttachment': w.tag(2); putWebgpuId(w, x.id); putWebgpuTextureFormat(w, x.format); w.u32(x.sample_count); break
    case 'CreateView': w.tag(3); putWebgpuId(w, x.id); putWebgpuId(w, x.texture); putWebgpuTextureViewDescriptor(w, x.desc); break
    case 'CreateSampler': w.tag(4); putWebgpuId(w, x.id); putWebgpuSamplerDescriptor(w, x.desc); break
    case 'CreateShader': w.tag(5); putWebgpuId(w, x.id); w.str(x.label); w.str(x.code); break
    case 'CreateBindGroupLayout': w.tag(6); putWebgpuId(w, x.id); putWebgpuBindGroupLayoutDescriptor(w, x.desc); break
    case 'LayoutOf': w.tag(7); putWebgpuId(w, x.id); putWebgpuId(w, x.pipeline); w.u32(x.group); break
    case 'CreatePipelineLayout': w.tag(8); putWebgpuId(w, x.id); putWebgpuPipelineLayoutDescriptor(w, x.desc); break
    case 'CreateBindGroup': w.tag(9); putWebgpuId(w, x.id); putWebgpuBindGroupDescriptor(w, x.desc); break
    case 'CreateRenderPipeline': w.tag(10); putWebgpuId(w, x.id); putWebgpuRenderPipelineDescriptor(w, x.desc); break
    case 'CreateComputePipeline': w.tag(11); putWebgpuId(w, x.id); putWebgpuComputePipelineDescriptor(w, x.desc); break
    case 'WriteBuffer': w.tag(12); putWebgpuId(w, x.buffer); w.u64(x.offset); w.bytes(x.data); break
    case 'WriteTexture': w.tag(13); putWebgpuTextureSpot(w, x.to); w.bytes(x.data); putWebgpuRows(w, x.rows); putWebgpuExtent3d(w, x.size); break
    case 'Submit': w.tag(14); w.many(x[0], x => putWebgpuCommand(w, x)); break
    case 'Map': w.tag(15); putWebgpuId(w, x.buffer); putWebgpuMapMode(w, x.mode); w.u64(x.offset); w.maybe(x.size, x => w.u64(x)); break
    case 'WriteMapped': w.tag(16); putWebgpuId(w, x.buffer); w.u64(x.offset); w.bytes(x.data); break
    case 'Unmap': w.tag(17); putWebgpuId(w, x[0]); break
    case 'Drop': w.tag(18); putWebgpuId(w, x[0]); break
    case 'Destroy': w.tag(19); putWebgpuId(w, x[0]); break
    case 'Forget': w.tag(20); w.u64(x[0]); break
  }
}

// webgpu.Frame
export interface WebgpuFrame { owner: bigint, setup: Array<WebgpuOp>, commands: Array<WebgpuCommand>, going: boolean, opaque: boolean }
export function takeWebgpuFrame(r: Reader): WebgpuFrame { return { owner: r.u64(), setup: r.many(() => takeWebgpuOp(r)), commands: r.many(() => takeWebgpuCommand(r)), going: r.bool(), opaque: r.bool() } }
export function putWebgpuFrame(w: Writer, x: WebgpuFrame) { w.u64(x.owner); w.many(x.setup, x => putWebgpuOp(w, x)); w.many(x.commands, x => putWebgpuCommand(w, x)); w.bool(x.going); w.bool(x.opaque) }

// guest_ui.Order
export interface GuestUiOrder { key: string, work: Uint8Array, after: bigint, lasts: boolean, broke: Uint8Array | null }
export function takeGuestUiOrder(r: Reader): GuestUiOrder { return { key: r.str(), work: r.bytes(), after: r.i64(), lasts: r.bool(), broke: r.maybe(() => r.bytes()) } }
export function putGuestUiOrder(w: Writer, x: GuestUiOrder) { w.str(x.key); w.bytes(x.work); w.i64(x.after); w.bool(x.lasts); w.maybe(x.broke, x => w.bytes(x)) }

// ui_host.Feel
const namesUiHostFeel = ['Selection', 'Tap', 'Success', 'Warning', 'Failure'] as const
export type UiHostFeel = typeof namesUiHostFeel[number]
export function takeUiHostFeel(r: Reader): UiHostFeel { return namesUiHostFeel[r.tag()] ?? r.wrong('ui_host.Feel') }
export function putUiHostFeel(w: Writer, x: UiHostFeel) { w.tag(namesUiHostFeel.indexOf(x)) }

// ui_host.WindowStep
export type UiHostWindowStep =
  | { is: 'Minimize' }
  | { is: 'Maximize' }
  | { is: 'Restore' }
  | { is: 'Hide' }
  | { is: 'Place', screen: string, x: number, y: number }
export function takeUiHostWindowStep(r: Reader): UiHostWindowStep {
  switch (r.tag()) {
    case 0: return { is: 'Minimize' }
    case 1: return { is: 'Maximize' }
    case 2: return { is: 'Restore' }
    case 3: return { is: 'Hide' }
    case 4: return { is: 'Place', screen: r.str(), x: r.f64(), y: r.f64() }
    default: return r.wrong('ui_host.WindowStep')
  }
}
export function putUiHostWindowStep(w: Writer, x: UiHostWindowStep) {
  switch (x.is) {
    case 'Minimize': w.tag(0); break
    case 'Maximize': w.tag(1); break
    case 'Restore': w.tag(2); break
    case 'Hide': w.tag(3); break
    case 'Place': w.tag(4); w.str(x.screen); w.f64(x.x); w.f64(x.y); break
  }
}

// ui_host.BrowseStep
export type UiHostBrowseStep =
  | { is: 'Open', 0: string }
  | { is: 'Back' }
  | { is: 'Forward' }
  | { is: 'Stop' }
  | { is: 'Reload' }
export function takeUiHostBrowseStep(r: Reader): UiHostBrowseStep {
  switch (r.tag()) {
    case 0: return { is: 'Open', 0: r.str() }
    case 1: return { is: 'Back' }
    case 2: return { is: 'Forward' }
    case 3: return { is: 'Stop' }
    case 4: return { is: 'Reload' }
    default: return r.wrong('ui_host.BrowseStep')
  }
}
export function putUiHostBrowseStep(w: Writer, x: UiHostBrowseStep) {
  switch (x.is) {
    case 'Open': w.tag(0); w.str(x[0]); break
    case 'Back': w.tag(1); break
    case 'Forward': w.tag(2); break
    case 'Stop': w.tag(3); break
    case 'Reload': w.tag(4); break
  }
}

// ui_host.FilmStep
export type UiHostFilmStep =
  | { is: 'Play' }
  | { is: 'Pause' }
  | { is: 'Seek', 0: number }
export function takeUiHostFilmStep(r: Reader): UiHostFilmStep {
  switch (r.tag()) {
    case 0: return { is: 'Play' }
    case 1: return { is: 'Pause' }
    case 2: return { is: 'Seek', 0: r.f64() }
    default: return r.wrong('ui_host.FilmStep')
  }
}
export function putUiHostFilmStep(w: Writer, x: UiHostFilmStep) {
  switch (x.is) {
    case 'Play': w.tag(0); break
    case 'Pause': w.tag(1); break
    case 'Seek': w.tag(2); w.f64(x[0]); break
  }
}

// ui_host.Tone
const namesUiHostTone = ['System', 'Light', 'Dark', 'Other'] as const
export type UiHostTone = typeof namesUiHostTone[number]
export function takeUiHostTone(r: Reader): UiHostTone { return namesUiHostTone[r.tag()] ?? r.wrong('ui_host.Tone') }
export function putUiHostTone(w: Writer, x: UiHostTone) { w.tag(namesUiHostTone.indexOf(x)) }

// guest_ui.Wish
export type GuestUiWish =
  | { is: 'Copy', 0: string }
  | { is: 'ScrollTo', 0: string, 1: number, 2: number }
  | { is: 'ScrollToRow', 0: string, 1: UiHostRowGoal }
  | { is: 'HaulTo', 0: string, 1: number, 2: number }
  | { is: 'Select', 0: string, 1: bigint, 2: bigint }
  | { is: 'ToFront' }
  | { is: 'Feel', 0: UiHostFeel }
  | { is: 'SizeLines', 0: string, 1: Array<UiHostLettering> }
  | { is: 'Step', 0: UiHostWindowStep }
  | { is: 'Quit' }
  | { is: 'Browse', 0: string, 1: UiHostBrowseStep }
  | { is: 'Film', 0: string, 1: UiHostFilmStep }
  | { is: 'Render', 0: string, 1: UiHostDrawing, 2: number, 3: number, 4: number }
  | { is: 'Scroll', 0: bigint, 1: number, 2: number }
  | { is: 'Tell', 0: string }
  | { is: 'Tone', 0: UiHostTone }
export function takeGuestUiWish(r: Reader): GuestUiWish {
  switch (r.tag()) {
    case 0: return { is: 'Copy', 0: r.str() }
    case 1: return { is: 'ScrollTo', 0: r.str(), 1: r.f64(), 2: r.f64() }
    case 2: return { is: 'ScrollToRow', 0: r.str(), 1: takeUiHostRowGoal(r) }
    case 3: return { is: 'HaulTo', 0: r.str(), 1: r.f64(), 2: r.f64() }
    case 4: return { is: 'Select', 0: r.str(), 1: r.u64(), 2: r.u64() }
    case 5: return { is: 'ToFront' }
    case 6: return { is: 'Feel', 0: takeUiHostFeel(r) }
    case 7: return { is: 'SizeLines', 0: r.str(), 1: r.many(() => takeUiHostLettering(r)) }
    case 8: return { is: 'Step', 0: takeUiHostWindowStep(r) }
    case 9: return { is: 'Quit' }
    case 10: return { is: 'Browse', 0: r.str(), 1: takeUiHostBrowseStep(r) }
    case 11: return { is: 'Film', 0: r.str(), 1: takeUiHostFilmStep(r) }
    case 12: return { is: 'Render', 0: r.str(), 1: takeUiHostDrawing(r), 2: r.f64(), 3: r.f64(), 4: r.f64() }
    case 13: return { is: 'Scroll', 0: r.u64(), 1: r.f64(), 2: r.u8() }
    case 14: return { is: 'Tell', 0: r.str() }
    case 15: return { is: 'Tone', 0: takeUiHostTone(r) }
    default: return r.wrong('guest_ui.Wish')
  }
}
export function putGuestUiWish(w: Writer, x: GuestUiWish) {
  switch (x.is) {
    case 'Copy': w.tag(0); w.str(x[0]); break
    case 'ScrollTo': w.tag(1); w.str(x[0]); w.f64(x[1]); w.f64(x[2]); break
    case 'ScrollToRow': w.tag(2); w.str(x[0]); putUiHostRowGoal(w, x[1]); break
    case 'HaulTo': w.tag(3); w.str(x[0]); w.f64(x[1]); w.f64(x[2]); break
    case 'Select': w.tag(4); w.str(x[0]); w.u64(x[1]); w.u64(x[2]); break
    case 'ToFront': w.tag(5); break
    case 'Feel': w.tag(6); putUiHostFeel(w, x[0]); break
    case 'SizeLines': w.tag(7); w.str(x[0]); w.many(x[1], x => putUiHostLettering(w, x)); break
    case 'Step': w.tag(8); putUiHostWindowStep(w, x[0]); break
    case 'Quit': w.tag(9); break
    case 'Browse': w.tag(10); w.str(x[0]); putUiHostBrowseStep(w, x[1]); break
    case 'Film': w.tag(11); w.str(x[0]); putUiHostFilmStep(w, x[1]); break
    case 'Render': w.tag(12); w.str(x[0]); putUiHostDrawing(w, x[1]); w.f64(x[2]); w.f64(x[3]); w.f64(x[4]); break
    case 'Scroll': w.tag(13); w.u64(x[0]); w.f64(x[1]); w.u8(x[2]); break
    case 'Tell': w.tag(14); w.str(x[0]); break
    case 'Tone': w.tag(15); putUiHostTone(w, x[0]); break
  }
}

// ui_host.OwnKey
export interface UiHostOwnKey { id: bigint, chord: UiHostChord }
export function takeUiHostOwnKey(r: Reader): UiHostOwnKey { return { id: r.u64(), chord: takeUiHostChord(r) } }
export function putUiHostOwnKey(w: Writer, x: UiHostOwnKey) { w.u64(x.id); putUiHostChord(w, x.chord) }

// ui_host.Tray
export interface UiHostTray { title: string, icon: string, tip: string }
export function takeUiHostTray(r: Reader): UiHostTray { return { title: r.str(), icon: r.str(), tip: r.str() } }
export function putUiHostTray(w: Writer, x: UiHostTray) { w.str(x.title); w.str(x.icon); w.str(x.tip) }

// ui_host.OwnTray
export interface UiHostOwnTray { id: bigint, tray: UiHostTray, entries: string }
export function takeUiHostOwnTray(r: Reader): UiHostOwnTray { return { id: r.u64(), tray: takeUiHostTray(r), entries: r.str() } }
export function putUiHostOwnTray(w: Writer, x: UiHostOwnTray) { w.u64(x.id); putUiHostTray(w, x.tray); w.str(x.entries) }

// ui_host.Here
export interface UiHostHere { title: string, url: string }
export function takeUiHostHere(r: Reader): UiHostHere { return { title: r.str(), url: r.str() } }
export function putUiHostHere(w: Writer, x: UiHostHere) { w.str(x.title); w.str(x.url) }

// ui_host.MenuPlace
const namesUiHostMenuPlace = ['App', 'File', 'Edit', 'View', 'Own', 'Help'] as const
export type UiHostMenuPlace = typeof namesUiHostMenuPlace[number]
export function takeUiHostMenuPlace(r: Reader): UiHostMenuPlace { return namesUiHostMenuPlace[r.tag()] ?? r.wrong('ui_host.MenuPlace') }
export function putUiHostMenuPlace(w: Writer, x: UiHostMenuPlace) { w.tag(namesUiHostMenuPlace.indexOf(x)) }

// ui_host.OwnMenu
export interface UiHostOwnMenu { place: UiHostMenuPlace, title: string, entries: string }
export function takeUiHostOwnMenu(r: Reader): UiHostOwnMenu { return { place: takeUiHostMenuPlace(r), title: r.str(), entries: r.str() } }
export function putUiHostOwnMenu(w: Writer, x: UiHostOwnMenu) { putUiHostMenuPlace(w, x.place); w.str(x.title); w.str(x.entries) }

// ui_host.AboutKind
const namesUiHostAboutKind = ['Website', 'Article'] as const
export type UiHostAboutKind = typeof namesUiHostAboutKind[number]
export function takeUiHostAboutKind(r: Reader): UiHostAboutKind { return namesUiHostAboutKind[r.tag()] ?? r.wrong('ui_host.AboutKind') }
export function putUiHostAboutKind(w: Writer, x: UiHostAboutKind) { w.tag(namesUiHostAboutKind.indexOf(x)) }

// ui_host.About
export interface UiHostAbout { text: string, picture: string, picture_says: string, kind: UiHostAboutKind, counts_as: string }
export function takeUiHostAbout(r: Reader): UiHostAbout { return { text: r.str(), picture: r.str(), picture_says: r.str(), kind: takeUiHostAboutKind(r), counts_as: r.str() } }
export function putUiHostAbout(w: Writer, x: UiHostAbout) { w.str(x.text); w.str(x.picture); w.str(x.picture_says); putUiHostAboutKind(w, x.kind); w.str(x.counts_as) }

// ui_host.Outside
export interface UiHostOutside { keys: Array<UiHostOwnKey>, trays: Array<UiHostOwnTray>, dock: [bigint, string] | null, here: UiHostHere | null, resumes: [bigint, string] | null, full: [bigint, boolean] | null, holds: bigint | null, nowhere: boolean, menus: [bigint, Array<UiHostOwnMenu>] | null, about: UiHostAbout | null }
export function takeUiHostOutside(r: Reader): UiHostOutside { return { keys: r.many(() => takeUiHostOwnKey(r)), trays: r.many(() => takeUiHostOwnTray(r)), dock: r.maybe(() => [r.u64(), r.str()] as [bigint, string]), here: r.maybe(() => takeUiHostHere(r)), resumes: r.maybe(() => [r.u64(), r.str()] as [bigint, string]), full: r.maybe(() => [r.u64(), r.bool()] as [bigint, boolean]), holds: r.maybe(() => r.u64()), nowhere: r.bool(), menus: r.maybe(() => [r.u64(), r.many(() => takeUiHostOwnMenu(r))] as [bigint, Array<UiHostOwnMenu>]), about: r.maybe(() => takeUiHostAbout(r)) } }
export function putUiHostOutside(w: Writer, x: UiHostOutside) { w.many(x.keys, x => putUiHostOwnKey(w, x)); w.many(x.trays, x => putUiHostOwnTray(w, x)); w.maybe(x.dock, x => (w.u64(x[0]), w.str(x[1]))); w.maybe(x.here, x => putUiHostHere(w, x)); w.maybe(x.resumes, x => (w.u64(x[0]), w.str(x[1]))); w.maybe(x.full, x => (w.u64(x[0]), w.bool(x[1]))); w.maybe(x.holds, x => w.u64(x)); w.bool(x.nowhere); w.maybe(x.menus, x => (w.u64(x[0]), w.many(x[1], x => putUiHostOwnMenu(w, x)))); w.maybe(x.about, x => putUiHostAbout(w, x)) }

// guest_ui.Frame
export interface GuestUiFrame { page: bigint, tree_2: Uint8Array | null, number: bigint, on: bigint, parts: Array<[bigint, Uint8Array]>, names: [Array<string>, Array<string>] | null, themes: GuestUiDress | null, numbers: Array<bigint>, drawings: Array<[bigint, UiHostDrawing]>, photos: Array<[bigint, Uint8Array]>, courses: Array<[bigint, UiHostHaul]>, belongings: Array<[bigint, Uint8Array]>, own_asks: Array<string>, asks_gpu: boolean, easels: Array<[bigint, bigint]>, paintings: Array<WebgpuFrame>, watch: Array<bigint>, lists: Array<bigint>, chords: Array<UiHostChord>, due: bigint | null, jobs: Array<GuestUiOrder>, once: Array<Uint8Array>, wishes: Array<GuestUiWish>, outside: UiHostOutside, reads: [boolean, boolean], problems: Array<string>, lost: Array<string>, is_heir: boolean }
export function takeGuestUiFrame(r: Reader): GuestUiFrame { return { page: r.u64(), tree_2: r.maybe(() => r.bytes()), number: r.u64(), on: r.u64(), parts: r.many(() => [r.u64(), r.bytes()] as [bigint, Uint8Array]), names: r.maybe(() => [r.many(() => r.str()), r.many(() => r.str())] as [Array<string>, Array<string>]), themes: r.maybe(() => takeGuestUiDress(r)), numbers: r.many(() => r.i64()), drawings: r.many(() => [r.i64(), takeUiHostDrawing(r)] as [bigint, UiHostDrawing]), photos: r.many(() => [r.i64(), r.bytes()] as [bigint, Uint8Array]), courses: r.many(() => [r.i64(), takeUiHostHaul(r)] as [bigint, UiHostHaul]), belongings: r.many(() => [r.i64(), r.bytes()] as [bigint, Uint8Array]), own_asks: r.many(() => r.str()), asks_gpu: r.bool(), easels: r.many(() => [r.i64(), r.u64()] as [bigint, bigint]), paintings: r.many(() => takeWebgpuFrame(r)), watch: r.many(() => r.u64()), lists: r.many(() => r.u64()), chords: r.many(() => takeUiHostChord(r)), due: r.maybe(() => r.u64()), jobs: r.many(() => takeGuestUiOrder(r)), once: r.many(() => r.bytes()), wishes: r.many(() => takeGuestUiWish(r)), outside: takeUiHostOutside(r), reads: [r.bool(), r.bool()] as [boolean, boolean], problems: r.many(() => r.str()), lost: r.many(() => r.str()), is_heir: r.bool() } }
export function putGuestUiFrame(w: Writer, x: GuestUiFrame) { w.u64(x.page); w.maybe(x.tree_2, x => w.bytes(x)); w.u64(x.number); w.u64(x.on); w.many(x.parts, x => (w.u64(x[0]), w.bytes(x[1]))); w.maybe(x.names, x => (w.many(x[0], x => w.str(x)), w.many(x[1], x => w.str(x)))); w.maybe(x.themes, x => putGuestUiDress(w, x)); w.many(x.numbers, x => w.i64(x)); w.many(x.drawings, x => (w.i64(x[0]), putUiHostDrawing(w, x[1]))); w.many(x.photos, x => (w.i64(x[0]), w.bytes(x[1]))); w.many(x.courses, x => (w.i64(x[0]), putUiHostHaul(w, x[1]))); w.many(x.belongings, x => (w.i64(x[0]), w.bytes(x[1]))); w.many(x.own_asks, x => w.str(x)); w.bool(x.asks_gpu); w.many(x.easels, x => (w.i64(x[0]), w.u64(x[1]))); w.many(x.paintings, x => putWebgpuFrame(w, x)); w.many(x.watch, x => w.u64(x)); w.many(x.lists, x => w.u64(x)); w.many(x.chords, x => putUiHostChord(w, x)); w.maybe(x.due, x => w.u64(x)); w.many(x.jobs, x => putGuestUiOrder(w, x)); w.many(x.once, x => w.bytes(x)); w.many(x.wishes, x => putGuestUiWish(w, x)); putUiHostOutside(w, x.outside); (w.bool(x.reads[0]), w.bool(x.reads[1])); w.many(x.problems, x => w.str(x)); w.many(x.lost, x => w.str(x)); w.bool(x.is_heir) }

// guest_ui.Said
export type GuestUiSaid =
  | { is: 'Frame', 0: GuestUiFrame }
  | { is: 'Worked', 0: Uint8Array | null }
  | { is: 'Kept', 0: GuestUiKept | null }
export function takeGuestUiSaid(r: Reader): GuestUiSaid {
  switch (r.tag()) {
    case 0: return { is: 'Frame', 0: takeGuestUiFrame(r) }
    case 1: return { is: 'Worked', 0: r.maybe(() => r.bytes()) }
    case 2: return { is: 'Kept', 0: r.maybe(() => takeGuestUiKept(r)) }
    default: return r.wrong('guest_ui.Said')
  }
}
export function putGuestUiSaid(w: Writer, x: GuestUiSaid) {
  switch (x.is) {
    case 'Frame': w.tag(0); putGuestUiFrame(w, x[0]); break
    case 'Worked': w.tag(1); w.maybe(x[0], x => w.bytes(x)); break
    case 'Kept': w.tag(2); w.maybe(x[0], x => putGuestUiKept(w, x)); break
  }
}

// sql.Dialect
const namesSqlDialect = ['Sqlite', 'Postgres', 'Mysql', 'Duckdb'] as const
export type SqlDialect = typeof namesSqlDialect[number]
export function takeSqlDialect(r: Reader): SqlDialect { return namesSqlDialect[r.tag()] ?? r.wrong('sql.Dialect') }
export function putSqlDialect(w: Writer, x: SqlDialect) { w.tag(namesSqlDialect.indexOf(x)) }

// sql.TxScope
export type SqlTxScope =
  | { is: 'Auto' }
  | { is: 'In', 0: bigint }
export function takeSqlTxScope(r: Reader): SqlTxScope {
  switch (r.tag()) {
    case 0: return { is: 'Auto' }
    case 1: return { is: 'In', 0: r.u64() }
    default: return r.wrong('sql.TxScope')
  }
}
export function putSqlTxScope(w: Writer, x: SqlTxScope) {
  switch (x.is) {
    case 'Auto': w.tag(0); break
    case 'In': w.tag(1); w.u64(x[0]); break
  }
}

// sql.BatchKind
const namesSqlBatchKind = ['Exec', 'Query', 'Returning'] as const
export type SqlBatchKind = typeof namesSqlBatchKind[number]
export function takeSqlBatchKind(r: Reader): SqlBatchKind { return namesSqlBatchKind[r.tag()] ?? r.wrong('sql.BatchKind') }
export function putSqlBatchKind(w: Writer, x: SqlBatchKind) { w.tag(namesSqlBatchKind.indexOf(x)) }

// sql.Val
export type SqlVal =
  | { is: 'Null' }
  | { is: 'Bool', 0: boolean }
  | { is: 'Int', 0: bigint }
  | { is: 'Real', 0: number }
  | { is: 'Text', 0: string }
  | { is: 'Bytes', 0: Uint8Array }
  | { is: 'Ext', dialect: SqlDialect, tag: number, binary: boolean, bytes: Uint8Array }
export function takeSqlVal(r: Reader): SqlVal {
  switch (r.tag()) {
    case 0: return { is: 'Null' }
    case 1: return { is: 'Bool', 0: r.bool() }
    case 2: return { is: 'Int', 0: r.i64() }
    case 3: return { is: 'Real', 0: r.f64() }
    case 4: return { is: 'Text', 0: r.str() }
    case 5: return { is: 'Bytes', 0: r.bytes() }
    case 6: return { is: 'Ext', dialect: takeSqlDialect(r), tag: r.u32(), binary: r.bool(), bytes: r.bytes() }
    default: return r.wrong('sql.Val')
  }
}
export function putSqlVal(w: Writer, x: SqlVal) {
  switch (x.is) {
    case 'Null': w.tag(0); break
    case 'Bool': w.tag(1); w.bool(x[0]); break
    case 'Int': w.tag(2); w.i64(x[0]); break
    case 'Real': w.tag(3); w.f64(x[0]); break
    case 'Text': w.tag(4); w.str(x[0]); break
    case 'Bytes': w.tag(5); w.bytes(x[0]); break
    case 'Ext': w.tag(6); putSqlDialect(w, x.dialect); w.u32(x.tag); w.bool(x.binary); w.bytes(x.bytes); break
  }
}

// sql.Record
export interface SqlRecord { vals: Array<SqlVal> }
export function takeSqlRecord(r: Reader): SqlRecord { return { vals: r.many(() => takeSqlVal(r)) } }
export function putSqlRecord(w: Writer, x: SqlRecord) { w.many(x.vals, x => putSqlVal(w, x)) }

// sql.Rows
export interface SqlRows { columns: Array<string>, items: Array<SqlRecord> }
export function takeSqlRows(r: Reader): SqlRows { return { columns: r.many(() => r.str()), items: r.many(() => takeSqlRecord(r)) } }
export function putSqlRows(w: Writer, x: SqlRows) { w.many(x.columns, x => w.str(x)); w.many(x.items, x => putSqlRecord(w, x)) }

// sql.BatchOut
export type SqlBatchOut =
  | { is: 'Exec', changes: bigint }
  | { is: 'Rows', rows: SqlRows }
export function takeSqlBatchOut(r: Reader): SqlBatchOut {
  switch (r.tag()) {
    case 0: return { is: 'Exec', changes: r.i64() }
    case 1: return { is: 'Rows', rows: takeSqlRows(r) }
    default: return r.wrong('sql.BatchOut')
  }
}
export function putSqlBatchOut(w: Writer, x: SqlBatchOut) {
  switch (x.is) {
    case 'Exec': w.tag(0); w.i64(x.changes); break
    case 'Rows': w.tag(1); putSqlRows(w, x.rows); break
  }
}

// sql.Error
export type SqlError =
  | { is: 'Connection' }
  | { is: 'Busy' }
  | { is: 'Timeout' }
  | { is: 'UniqueViolation' }
  | { is: 'ForeignKeyViolation' }
  | { is: 'Constraint' }
  | { is: 'Syntax', at: bigint }
  | { is: 'NotFound' }
  | { is: 'Decode' }
  | { is: 'Transaction' }
  | { is: 'MigrationMismatch', version: bigint }
  | { is: 'Usage' }
  | { is: 'Internal' }
export function takeSqlError(r: Reader): SqlError {
  switch (r.tag()) {
    case 0: return { is: 'Connection' }
    case 1: return { is: 'Busy' }
    case 2: return { is: 'Timeout' }
    case 3: return { is: 'UniqueViolation' }
    case 4: return { is: 'ForeignKeyViolation' }
    case 5: return { is: 'Constraint' }
    case 6: return { is: 'Syntax', at: r.u64() }
    case 7: return { is: 'NotFound' }
    case 8: return { is: 'Decode' }
    case 9: return { is: 'Transaction' }
    case 10: return { is: 'MigrationMismatch', version: r.i64() }
    case 11: return { is: 'Usage' }
    case 12: return { is: 'Internal' }
    default: return r.wrong('sql.Error')
  }
}
export function putSqlError(w: Writer, x: SqlError) {
  switch (x.is) {
    case 'Connection': w.tag(0); break
    case 'Busy': w.tag(1); break
    case 'Timeout': w.tag(2); break
    case 'UniqueViolation': w.tag(3); break
    case 'ForeignKeyViolation': w.tag(4); break
    case 'Constraint': w.tag(5); break
    case 'Syntax': w.tag(6); w.u64(x.at); break
    case 'NotFound': w.tag(7); break
    case 'Decode': w.tag(8); break
    case 'Transaction': w.tag(9); break
    case 'MigrationMismatch': w.tag(10); w.i64(x.version); break
    case 'Usage': w.tag(11); break
    case 'Internal': w.tag(12); break
  }
}

// sql.TxMode
const namesSqlTxMode = ['Deferred', 'Immediate', 'Exclusive', 'ReadOnly'] as const
export type SqlTxMode = typeof namesSqlTxMode[number]
export function takeSqlTxMode(r: Reader): SqlTxMode { return namesSqlTxMode[r.tag()] ?? r.wrong('sql.TxMode') }
export function putSqlTxMode(w: Writer, x: SqlTxMode) { w.tag(namesSqlTxMode.indexOf(x)) }

// sql.BatchOp
export interface SqlBatchOp { kind: SqlBatchKind, sql: string, params: Array<SqlVal>, stmt_id: bigint }
export function takeSqlBatchOp(r: Reader): SqlBatchOp { return { kind: takeSqlBatchKind(r), sql: r.str(), params: r.many(() => takeSqlVal(r)), stmt_id: r.u64() } }
export function putSqlBatchOp(w: Writer, x: SqlBatchOp) { putSqlBatchKind(w, x.kind); w.str(x.sql); w.many(x.params, x => putSqlVal(w, x)); w.u64(x.stmt_id) }

// database.Feature
const namesDatabaseFeature = ['FullText', 'Ranges', 'Json', 'Maths'] as const
export type DatabaseFeature = typeof namesDatabaseFeature[number]
export function takeDatabaseFeature(r: Reader): DatabaseFeature { return namesDatabaseFeature[r.tag()] ?? r.wrong('database.Feature') }
export function putDatabaseFeature(w: Writer, x: DatabaseFeature) { w.tag(namesDatabaseFeature.indexOf(x)) }

// database.About
export interface DatabaseAbout { engine: string, version: string, can: Array<DatabaseFeature>, added: Array<string> }
export function takeDatabaseAbout(r: Reader): DatabaseAbout { return { engine: r.str(), version: r.str(), can: r.many(() => takeDatabaseFeature(r)), added: r.many(() => r.str()) } }
export function putDatabaseAbout(w: Writer, x: DatabaseAbout) { w.str(x.engine); w.str(x.version); w.many(x.can, x => putDatabaseFeature(w, x)); w.many(x.added, x => w.str(x)) }

// http.Method
const namesHttpMethod = ['Get', 'Head', 'Post', 'Put', 'Delete', 'Patch', 'Options', 'Connect', 'Trace', 'Query'] as const
export type HttpMethod = typeof namesHttpMethod[number]
export function takeHttpMethod(r: Reader): HttpMethod { return namesHttpMethod[r.tag()] ?? r.wrong('http.Method') }
export function putHttpMethod(w: Writer, x: HttpMethod) { w.tag(namesHttpMethod.indexOf(x)) }

// http.ClientHeader
export interface HttpClientHeader { name: string, value: Uint8Array }
export function takeHttpClientHeader(r: Reader): HttpClientHeader { return { name: r.str(), value: r.bytes() } }
export function putHttpClientHeader(w: Writer, x: HttpClientHeader) { w.str(x.name); w.bytes(x.value) }

// guest_http.Kind
const namesGuestHttpKind = ['Empty', 'Bytes', 'Text', 'Json'] as const
export type GuestHttpKind = typeof namesGuestHttpKind[number]
export function takeGuestHttpKind(r: Reader): GuestHttpKind { return namesGuestHttpKind[r.tag()] ?? r.wrong('guest_http.Kind') }
export function putGuestHttpKind(w: Writer, x: GuestHttpKind) { w.tag(namesGuestHttpKind.indexOf(x)) }

// http.ClientTimeout
export interface HttpClientTimeout { connect_ms: bigint, headers_ms: bigint, total_ms: bigint, idle_ms: bigint }
export function takeHttpClientTimeout(r: Reader): HttpClientTimeout { return { connect_ms: r.u64(), headers_ms: r.u64(), total_ms: r.u64(), idle_ms: r.u64() } }
export function putHttpClientTimeout(w: Writer, x: HttpClientTimeout) { w.u64(x.connect_ms); w.u64(x.headers_ms); w.u64(x.total_ms); w.u64(x.idle_ms) }

// guest_http.Ask
export interface GuestHttpAsk { method: HttpMethod, url: string, headers: Array<HttpClientHeader>, kind: GuestHttpKind, timeout: HttpClientTimeout, most: bigint }
export function takeGuestHttpAsk(r: Reader): GuestHttpAsk { return { method: takeHttpMethod(r), url: r.str(), headers: r.many(() => takeHttpClientHeader(r)), kind: takeGuestHttpKind(r), timeout: takeHttpClientTimeout(r), most: r.u64() } }
export function putGuestHttpAsk(w: Writer, x: GuestHttpAsk) { putHttpMethod(w, x.method); w.str(x.url); w.many(x.headers, x => putHttpClientHeader(w, x)); putGuestHttpKind(w, x.kind); putHttpClientTimeout(w, x.timeout); w.u64(x.most) }

// guest_http.Head
export interface GuestHttpHead { status: number, headers: Array<HttpClientHeader>, body: bigint }
export function takeGuestHttpHead(r: Reader): GuestHttpHead { return { status: r.u16(), headers: r.many(() => takeHttpClientHeader(r)), body: r.u64() } }
export function putGuestHttpHead(w: Writer, x: GuestHttpHead) { w.u16(x.status); w.many(x.headers, x => putHttpClientHeader(w, x)); w.u64(x.body) }

// http.InvalidHeader
export type HttpInvalidHeader =
  | { is: 'EmptyName' }
  | { is: 'BadNameByte', name: string, at: bigint, byte: number }
  | { is: 'BadValueByte', name: string, at: bigint, byte: number }
  | { is: 'EmptyBearerToken' }
export function takeHttpInvalidHeader(r: Reader): HttpInvalidHeader {
  switch (r.tag()) {
    case 0: return { is: 'EmptyName' }
    case 1: return { is: 'BadNameByte', name: r.str(), at: r.u64(), byte: r.u8() }
    case 2: return { is: 'BadValueByte', name: r.str(), at: r.u64(), byte: r.u8() }
    case 3: return { is: 'EmptyBearerToken' }
    default: return r.wrong('http.InvalidHeader')
  }
}
export function putHttpInvalidHeader(w: Writer, x: HttpInvalidHeader) {
  switch (x.is) {
    case 'EmptyName': w.tag(0); break
    case 'BadNameByte': w.tag(1); w.str(x.name); w.u64(x.at); w.u8(x.byte); break
    case 'BadValueByte': w.tag(2); w.str(x.name); w.u64(x.at); w.u8(x.byte); break
    case 'EmptyBearerToken': w.tag(3); break
  }
}

// http.TlsErrorKind
const namesHttpTlsErrorKind = ['Disabled', 'Handshake', 'BadCert', 'UnknownCa', 'HostnameMismatch', 'Expired', 'Protocol', 'Closed'] as const
export type HttpTlsErrorKind = typeof namesHttpTlsErrorKind[number]
export function takeHttpTlsErrorKind(r: Reader): HttpTlsErrorKind { return namesHttpTlsErrorKind[r.tag()] ?? r.wrong('http.TlsErrorKind') }
export function putHttpTlsErrorKind(w: Writer, x: HttpTlsErrorKind) { w.tag(namesHttpTlsErrorKind.indexOf(x)) }

// http.TimeoutPhase
const namesHttpTimeoutPhase = ['Connect', 'Header', 'Idle', 'Total'] as const
export type HttpTimeoutPhase = typeof namesHttpTimeoutPhase[number]
export function takeHttpTimeoutPhase(r: Reader): HttpTimeoutPhase { return namesHttpTimeoutPhase[r.tag()] ?? r.wrong('http.TimeoutPhase') }
export function putHttpTimeoutPhase(w: Writer, x: HttpTimeoutPhase) { w.tag(namesHttpTimeoutPhase.indexOf(x)) }

// http.RequestError
export type HttpRequestError =
  | { is: 'InvalidUrl', detail: string }
  | { is: 'InvalidHeader', err: HttpInvalidHeader }
  | { is: 'Insecure' }
  | { is: 'PrivateAddress', host: string, addr: string }
  | { is: 'Downgrade', target: string }
  | { is: 'BadRedirect', detail: string }
  | { is: 'TooManyRedirects', max: number }
  | { is: 'Connect', detail: string }
  | { is: 'Dns', host: string, detail: string }
  | { is: 'Tls', kind: HttpTlsErrorKind, detail: string }
  | { is: 'Timeout', phase: HttpTimeoutPhase }
  | { is: 'Cancelled' }
  | { is: 'Transport', detail: string }
  | { is: 'BodyRead', detail: string }
export function takeHttpRequestError(r: Reader): HttpRequestError {
  switch (r.tag()) {
    case 0: return { is: 'InvalidUrl', detail: r.str() }
    case 1: return { is: 'InvalidHeader', err: takeHttpInvalidHeader(r) }
    case 2: return { is: 'Insecure' }
    case 3: return { is: 'PrivateAddress', host: r.str(), addr: r.str() }
    case 4: return { is: 'Downgrade', target: r.str() }
    case 5: return { is: 'BadRedirect', detail: r.str() }
    case 6: return { is: 'TooManyRedirects', max: r.u8() }
    case 7: return { is: 'Connect', detail: r.str() }
    case 8: return { is: 'Dns', host: r.str(), detail: r.str() }
    case 9: return { is: 'Tls', kind: takeHttpTlsErrorKind(r), detail: r.str() }
    case 10: return { is: 'Timeout', phase: takeHttpTimeoutPhase(r) }
    case 11: return { is: 'Cancelled' }
    case 12: return { is: 'Transport', detail: r.str() }
    case 13: return { is: 'BodyRead', detail: r.str() }
    default: return r.wrong('http.RequestError')
  }
}
export function putHttpRequestError(w: Writer, x: HttpRequestError) {
  switch (x.is) {
    case 'InvalidUrl': w.tag(0); w.str(x.detail); break
    case 'InvalidHeader': w.tag(1); putHttpInvalidHeader(w, x.err); break
    case 'Insecure': w.tag(2); break
    case 'PrivateAddress': w.tag(3); w.str(x.host); w.str(x.addr); break
    case 'Downgrade': w.tag(4); w.str(x.target); break
    case 'BadRedirect': w.tag(5); w.str(x.detail); break
    case 'TooManyRedirects': w.tag(6); w.u8(x.max); break
    case 'Connect': w.tag(7); w.str(x.detail); break
    case 'Dns': w.tag(8); w.str(x.host); w.str(x.detail); break
    case 'Tls': w.tag(9); putHttpTlsErrorKind(w, x.kind); w.str(x.detail); break
    case 'Timeout': w.tag(10); putHttpTimeoutPhase(w, x.phase); break
    case 'Cancelled': w.tag(11); break
    case 'Transport': w.tag(12); w.str(x.detail); break
    case 'BodyRead': w.tag(13); w.str(x.detail); break
  }
}

// http.ResponseError
export type HttpResponseError =
  | { is: 'Status' }
  | { is: 'BodyTooLarge', seen: bigint, max: bigint }
  | { is: 'Decode', detail: string }
  | { is: 'Malformed', detail: string }
export function takeHttpResponseError(r: Reader): HttpResponseError {
  switch (r.tag()) {
    case 0: return { is: 'Status' }
    case 1: return { is: 'BodyTooLarge', seen: r.u64(), max: r.u64() }
    case 2: return { is: 'Decode', detail: r.str() }
    case 3: return { is: 'Malformed', detail: r.str() }
    default: return r.wrong('http.ResponseError')
  }
}
export function putHttpResponseError(w: Writer, x: HttpResponseError) {
  switch (x.is) {
    case 'Status': w.tag(0); break
    case 'BodyTooLarge': w.tag(1); w.u64(x.seen); w.u64(x.max); break
    case 'Decode': w.tag(2); w.str(x.detail); break
    case 'Malformed': w.tag(3); w.str(x.detail); break
  }
}

// guest_http.Why
export type GuestHttpWhy =
  | { is: 'Request', method: HttpMethod, url: string, kind: HttpRequestError }
  | { is: 'Response', method: HttpMethod, url: string, status: number, headers: Array<HttpClientHeader>, body: Uint8Array, kind: HttpResponseError }
export function takeGuestHttpWhy(r: Reader): GuestHttpWhy {
  switch (r.tag()) {
    case 0: return { is: 'Request', method: takeHttpMethod(r), url: r.str(), kind: takeHttpRequestError(r) }
    case 1: return { is: 'Response', method: takeHttpMethod(r), url: r.str(), status: r.u16(), headers: r.many(() => takeHttpClientHeader(r)), body: r.bytes(), kind: takeHttpResponseError(r) }
    default: return r.wrong('guest_http.Why')
  }
}
export function putGuestHttpWhy(w: Writer, x: GuestHttpWhy) {
  switch (x.is) {
    case 'Request': w.tag(0); putHttpMethod(w, x.method); w.str(x.url); putHttpRequestError(w, x.kind); break
    case 'Response': w.tag(1); putHttpMethod(w, x.method); w.str(x.url); w.u16(x.status); w.many(x.headers, x => putHttpClientHeader(w, x)); w.bytes(x.body); putHttpResponseError(w, x.kind); break
  }
}

// guest_http.Failure
export interface GuestHttpFailure { why: GuestHttpWhy }
export function takeGuestHttpFailure(r: Reader): GuestHttpFailure { return { why: takeGuestHttpWhy(r) } }
export function putGuestHttpFailure(w: Writer, x: GuestHttpFailure) { putGuestHttpWhy(w, x.why) }

// guest_http.Chunk
export interface GuestHttpChunk { data: Uint8Array, done: boolean }
export function takeGuestHttpChunk(r: Reader): GuestHttpChunk { return { data: r.bytes(), done: r.bool() } }
export function putGuestHttpChunk(w: Writer, x: GuestHttpChunk) { w.bytes(x.data); w.bool(x.done) }

// guest_http.Whole
export interface GuestHttpWhole { status: number, headers: Array<HttpClientHeader>, body: Uint8Array, method: HttpMethod, url: string }
export function takeGuestHttpWhole(r: Reader): GuestHttpWhole { return { status: r.u16(), headers: r.many(() => takeHttpClientHeader(r)), body: r.bytes(), method: takeHttpMethod(r), url: r.str() } }
export function putGuestHttpWhole(w: Writer, x: GuestHttpWhole) { w.u16(x.status); w.many(x.headers, x => putHttpClientHeader(w, x)); w.bytes(x.body); putHttpMethod(w, x.method); w.str(x.url) }

// guest_http.Came
export type GuestHttpCame =
  | { is: 'Whole', 0: GuestHttpWhole }
  | { is: 'Not', 0: GuestHttpFailure }
export function takeGuestHttpCame(r: Reader): GuestHttpCame {
  switch (r.tag()) {
    case 0: return { is: 'Whole', 0: takeGuestHttpWhole(r) }
    case 1: return { is: 'Not', 0: takeGuestHttpFailure(r) }
    default: return r.wrong('guest_http.Came')
  }
}
export function putGuestHttpCame(w: Writer, x: GuestHttpCame) {
  switch (x.is) {
    case 'Whole': w.tag(0); putGuestHttpWhole(w, x[0]); break
    case 'Not': w.tag(1); putGuestHttpFailure(w, x[0]); break
  }
}

// cached.Error
export type CachedError =
  | { is: 'BadKey' }
  | { is: 'TooLarge', most: bigint }
  | { is: 'TooShort', least: bigint }
  | { is: 'Busy' }
  | { is: 'Other', text: string }
export function takeCachedError(r: Reader): CachedError {
  switch (r.tag()) {
    case 0: return { is: 'BadKey' }
    case 1: return { is: 'TooLarge', most: r.u64() }
    case 2: return { is: 'TooShort', least: r.u64() }
    case 3: return { is: 'Busy' }
    case 4: return { is: 'Other', text: r.str() }
    default: return r.wrong('cached.Error')
  }
}
export function putCachedError(w: Writer, x: CachedError) {
  switch (x.is) {
    case 'BadKey': w.tag(0); break
    case 'TooLarge': w.tag(1); w.u64(x.most); break
    case 'TooShort': w.tag(2); w.u64(x.least); break
    case 'Busy': w.tag(3); break
    case 'Other': w.tag(4); w.str(x.text); break
  }
}

// blobs.Info
export interface BlobsInfo { key: string, kind: string, size: bigint, version: string, at: bigint }
export function takeBlobsInfo(r: Reader): BlobsInfo { return { key: r.str(), kind: r.str(), size: r.u64(), version: r.str(), at: r.i64() } }
export function putBlobsInfo(w: Writer, x: BlobsInfo) { w.str(x.key); w.str(x.kind); w.u64(x.size); w.str(x.version); w.i64(x.at) }

// blobs.Error
export type BlobsError =
  | { is: 'BadKey' }
  | { is: 'BadKind' }
  | { is: 'TooLarge', most: bigint }
  | { is: 'Changed' }
  | { is: 'Busy' }
  | { is: 'Other', text: string }
export function takeBlobsError(r: Reader): BlobsError {
  switch (r.tag()) {
    case 0: return { is: 'BadKey' }
    case 1: return { is: 'BadKind' }
    case 2: return { is: 'TooLarge', most: r.u64() }
    case 3: return { is: 'Changed' }
    case 4: return { is: 'Busy' }
    case 5: return { is: 'Other', text: r.str() }
    default: return r.wrong('blobs.Error')
  }
}
export function putBlobsError(w: Writer, x: BlobsError) {
  switch (x.is) {
    case 'BadKey': w.tag(0); break
    case 'BadKind': w.tag(1); break
    case 'TooLarge': w.tag(2); w.u64(x.most); break
    case 'Changed': w.tag(3); break
    case 'Busy': w.tag(4); break
    case 'Other': w.tag(5); w.str(x.text); break
  }
}

// blobs.Piece
export interface BlobsPiece { info: BlobsInfo, bytes: Uint8Array }
export function takeBlobsPiece(r: Reader): BlobsPiece { return { info: takeBlobsInfo(r), bytes: r.bytes() } }
export function putBlobsPiece(w: Writer, x: BlobsPiece) { putBlobsInfo(w, x.info); w.bytes(x.bytes) }

// blobs.Only
export type BlobsOnly =
  | { is: 'Always' }
  | { is: 'Absent' }
  | { is: 'Same', version: string }
export function takeBlobsOnly(r: Reader): BlobsOnly {
  switch (r.tag()) {
    case 0: return { is: 'Always' }
    case 1: return { is: 'Absent' }
    case 2: return { is: 'Same', version: r.str() }
    default: return r.wrong('blobs.Only')
  }
}
export function putBlobsOnly(w: Writer, x: BlobsOnly) {
  switch (x.is) {
    case 'Always': w.tag(0); break
    case 'Absent': w.tag(1); break
    case 'Same': w.tag(2); w.str(x.version); break
  }
}

// blobs.Page
export interface BlobsPage { items: Array<BlobsInfo>, more: boolean }
export function takeBlobsPage(r: Reader): BlobsPage { return { items: r.many(() => takeBlobsInfo(r)), more: r.bool() } }
export function putBlobsPage(w: Writer, x: BlobsPage) { w.many(x.items, x => putBlobsInfo(w, x)); w.bool(x.more) }

// device.Battery
export interface DeviceBattery { level: number, charging: boolean, plugged: boolean }
export function takeDeviceBattery(r: Reader): DeviceBattery { return { level: r.f64(), charging: r.bool(), plugged: r.bool() } }
export function putDeviceBattery(w: Writer, x: DeviceBattery) { w.f64(x.level); w.bool(x.charging); w.bool(x.plugged) }

// device.Heat
const namesDeviceHeat = ['Usual', 'Warm', 'Hot', 'TooHot'] as const
export type DeviceHeat = typeof namesDeviceHeat[number]
export function takeDeviceHeat(r: Reader): DeviceHeat { return namesDeviceHeat[r.tag()] ?? r.wrong('device.Heat') }
export function putDeviceHeat(w: Writer, x: DeviceHeat) { w.tag(namesDeviceHeat.indexOf(x)) }

// device.Power
export interface DevicePower { battery: DeviceBattery | null, saving: boolean, heat: DeviceHeat }
export function takeDevicePower(r: Reader): DevicePower { return { battery: r.maybe(() => takeDeviceBattery(r)), saving: r.bool(), heat: takeDeviceHeat(r) } }
export function putDevicePower(w: Writer, x: DevicePower) { w.maybe(x.battery, x => putDeviceBattery(w, x)); w.bool(x.saving); putDeviceHeat(w, x.heat) }

// device.Way
const namesDeviceWay = ['Wifi', 'Cable', 'Cellular', 'Other'] as const
export type DeviceWay = typeof namesDeviceWay[number]
export function takeDeviceWay(r: Reader): DeviceWay { return namesDeviceWay[r.tag()] ?? r.wrong('device.Way') }
export function putDeviceWay(w: Writer, x: DeviceWay) { w.tag(namesDeviceWay.indexOf(x)) }

// device.Network
export interface DeviceNetwork { way: DeviceWay, metered: boolean, works: boolean }
export function takeDeviceNetwork(r: Reader): DeviceNetwork { return { way: takeDeviceWay(r), metered: r.bool(), works: r.bool() } }
export function putDeviceNetwork(w: Writer, x: DeviceNetwork) { putDeviceWay(w, x.way); w.bool(x.metered); w.bool(x.works) }

// device.About
export interface DeviceAbout { maker: string, model: string, system: string, version: string }
export function takeDeviceAbout(r: Reader): DeviceAbout { return { maker: r.str(), model: r.str(), system: r.str(), version: r.str() } }
export function putDeviceAbout(w: Writer, x: DeviceAbout) { w.str(x.maker); w.str(x.model); w.str(x.system); w.str(x.version) }

// fx.store.Doing
const namesFxStoreDoing = ['Open', 'Read', 'Write', 'Remove', 'Keys'] as const
export type FxStoreDoing = typeof namesFxStoreDoing[number]
export function takeFxStoreDoing(r: Reader): FxStoreDoing { return namesFxStoreDoing[r.tag()] ?? r.wrong('fx.store.Doing') }
export function putFxStoreDoing(w: Writer, x: FxStoreDoing) { w.tag(namesFxStoreDoing.indexOf(x)) }

// std.sys.IoKind
export type StdSysIoKind =
  | { is: 'NotFound' }
  | { is: 'Denied' }
  | { is: 'Exists' }
  | { is: 'NotDir' }
  | { is: 'IsDir' }
  | { is: 'Invalid' }
  | { is: 'Other', code: number }
  | { is: 'NotEmpty' }
  | { is: 'TimedOut' }
  | { is: 'BrokenPipe' }
  | { is: 'UnexpectedEof' }
  | { is: 'WouldBlock' }
  | { is: 'NotPermitted' }
export function takeStdSysIoKind(r: Reader): StdSysIoKind {
  switch (r.tag()) {
    case 0: return { is: 'NotFound' }
    case 1: return { is: 'Denied' }
    case 2: return { is: 'Exists' }
    case 3: return { is: 'NotDir' }
    case 4: return { is: 'IsDir' }
    case 5: return { is: 'Invalid' }
    case 6: return { is: 'Other', code: r.i32() }
    case 7: return { is: 'NotEmpty' }
    case 8: return { is: 'TimedOut' }
    case 9: return { is: 'BrokenPipe' }
    case 10: return { is: 'UnexpectedEof' }
    case 11: return { is: 'WouldBlock' }
    case 12: return { is: 'NotPermitted' }
    default: return r.wrong('std.sys.IoKind')
  }
}
export function putStdSysIoKind(w: Writer, x: StdSysIoKind) {
  switch (x.is) {
    case 'NotFound': w.tag(0); break
    case 'Denied': w.tag(1); break
    case 'Exists': w.tag(2); break
    case 'NotDir': w.tag(3); break
    case 'IsDir': w.tag(4); break
    case 'Invalid': w.tag(5); break
    case 'Other': w.tag(6); w.i32(x.code); break
    case 'NotEmpty': w.tag(7); break
    case 'TimedOut': w.tag(8); break
    case 'BrokenPipe': w.tag(9); break
    case 'UnexpectedEof': w.tag(10); break
    case 'WouldBlock': w.tag(11); break
    case 'NotPermitted': w.tag(12); break
  }
}

// fx.store.Why
export type FxStoreWhy =
  | { is: 'BadKey' }
  | { is: 'NotText' }
  | { is: 'File', kind: StdSysIoKind }
  | { is: 'Other', text: string }
export function takeFxStoreWhy(r: Reader): FxStoreWhy {
  switch (r.tag()) {
    case 0: return { is: 'BadKey' }
    case 1: return { is: 'NotText' }
    case 2: return { is: 'File', kind: takeStdSysIoKind(r) }
    case 3: return { is: 'Other', text: r.str() }
    default: return r.wrong('fx.store.Why')
  }
}
export function putFxStoreWhy(w: Writer, x: FxStoreWhy) {
  switch (x.is) {
    case 'BadKey': w.tag(0); break
    case 'NotText': w.tag(1); break
    case 'File': w.tag(2); putStdSysIoKind(w, x.kind); break
    case 'Other': w.tag(3); w.str(x.text); break
  }
}

// fx.store.StoreError
export interface FxStoreStoreError { doing: FxStoreDoing, key: string, why: FxStoreWhy }
export function takeFxStoreStoreError(r: Reader): FxStoreStoreError { return { doing: takeFxStoreDoing(r), key: r.str(), why: takeFxStoreWhy(r) } }
export function putFxStoreStoreError(w: Writer, x: FxStoreStoreError) { putFxStoreDoing(w, x.doing); w.str(x.key); putFxStoreWhy(w, x.why) }

// fx.store.Entry
export interface FxStoreEntry { key: string, bytes: Uint8Array }
export function takeFxStoreEntry(r: Reader): FxStoreEntry { return { key: r.str(), bytes: r.bytes() } }
export function putFxStoreEntry(w: Writer, x: FxStoreEntry) { w.str(x.key); w.bytes(x.bytes) }

// web_kit.Ask
export type WebKitAsk =
  | { is: 'Dress', desk: bigint, dress: GuestUiDress }
  | { is: 'Wear', desk: bigint, part: number, dark: boolean | null, lists: Array<string> }
  | { is: 'Throw', desk: bigint, part: number, classes: string, by: [number, number], fast: [number, number] }
export function takeWebKitAsk(r: Reader): WebKitAsk {
  switch (r.tag()) {
    case 0: return { is: 'Dress', desk: r.u64(), dress: takeGuestUiDress(r) }
    case 1: return { is: 'Wear', desk: r.u64(), part: r.u32(), dark: r.maybe(() => r.bool()), lists: r.many(() => r.str()) }
    case 2: return { is: 'Throw', desk: r.u64(), part: r.u32(), classes: r.str(), by: [r.f64(), r.f64()] as [number, number], fast: [r.f64(), r.f64()] as [number, number] }
    default: return r.wrong('web_kit.Ask')
  }
}
export function putWebKitAsk(w: Writer, x: WebKitAsk) {
  switch (x.is) {
    case 'Dress': w.tag(0); w.u64(x.desk); putGuestUiDress(w, x.dress); break
    case 'Wear': w.tag(1); w.u64(x.desk); w.u32(x.part); w.maybe(x.dark, x => w.bool(x)); w.many(x.lists, x => w.str(x)); break
    case 'Throw': w.tag(2); w.u64(x.desk); w.u32(x.part); w.str(x.classes); (w.f64(x.by[0]), w.f64(x.by[1])); (w.f64(x.fast[0]), w.f64(x.fast[1])); break
  }
}

// ui_html.Worn
export interface UiHtmlWorn { name: string, css: string, unknown: Array<string> }
export function takeUiHtmlWorn(r: Reader): UiHtmlWorn { return { name: r.str(), css: r.str(), unknown: r.many(() => r.str()) } }
export function putUiHtmlWorn(w: Writer, x: UiHtmlWorn) { w.str(x.name); w.str(x.css); w.many(x.unknown, x => w.str(x)) }

// web_kit.Said
export type WebKitSaid =
  | { is: 'Dressed', desk: bigint, css: string }
  | { is: 'Worn', 0: Array<UiHtmlWorn> }
  | { is: 'Thrown', ms: number, way: Array<[number, number]> }
export function takeWebKitSaid(r: Reader): WebKitSaid {
  switch (r.tag()) {
    case 0: return { is: 'Dressed', desk: r.u64(), css: r.str() }
    case 1: return { is: 'Worn', 0: r.many(() => takeUiHtmlWorn(r)) }
    case 2: return { is: 'Thrown', ms: r.f64(), way: r.many(() => [r.f64(), r.f64()] as [number, number]) }
    default: return r.wrong('web_kit.Said')
  }
}
export function putWebKitSaid(w: Writer, x: WebKitSaid) {
  switch (x.is) {
    case 'Dressed': w.tag(0); w.u64(x.desk); w.str(x.css); break
    case 'Worn': w.tag(1); w.many(x[0], x => putUiHtmlWorn(w, x)); break
    case 'Thrown': w.tag(2); w.f64(x.ms); w.many(x.way, x => (w.f64(x[0]), w.f64(x[1]))); break
  }
}

// file_panel.File
export interface FilePanelFile { name: string, address: string }
export function takeFilePanelFile(r: Reader): FilePanelFile { return { name: r.str(), address: r.str() } }
export function putFilePanelFile(w: Writer, x: FilePanelFile) { w.str(x.name); w.str(x.address) }

// outward.Made
export interface OutwardMade { name: string, bytes: Uint8Array }
export function takeOutwardMade(r: Reader): OutwardMade { return { name: r.str(), bytes: r.bytes() } }
export function putOutwardMade(w: Writer, x: OutwardMade) { w.str(x.name); w.bytes(x.bytes) }

// outward.Shared
export interface OutwardShared { title: string, text: string, address: string, files: Array<FilePanelFile>, made: Array<OutwardMade> }
export function takeOutwardShared(r: Reader): OutwardShared { return { title: r.str(), text: r.str(), address: r.str(), files: r.many(() => takeFilePanelFile(r)), made: r.many(() => takeOutwardMade(r)) } }
export function putOutwardShared(w: Writer, x: OutwardShared) { w.str(x.title); w.str(x.text); w.str(x.address); w.many(x.files, x => putFilePanelFile(w, x)); w.many(x.made, x => putOutwardMade(w, x)) }

// trouble.Kind
const namesTroubleKind = ['Refused', 'Missing', 'Cancelled', 'NotNow', 'Failed'] as const
export type TroubleKind = typeof namesTroubleKind[number]
export function takeTroubleKind(r: Reader): TroubleKind { return namesTroubleKind[r.tag()] ?? r.wrong('trouble.Kind') }
export function putTroubleKind(w: Writer, x: TroubleKind) { w.tag(namesTroubleKind.indexOf(x)) }

// trouble.Trouble
export interface TroubleTrouble { kind: TroubleKind, why: string }
export function takeTroubleTrouble(r: Reader): TroubleTrouble { return { kind: takeTroubleKind(r), why: r.str() } }
export function putTroubleTrouble(w: Writer, x: TroubleTrouble) { putTroubleKind(w, x.kind); w.str(x.why) }

// outward.Handed
export type OutwardHanded =
  | { is: 'Waiting' }
  | { is: 'Taken', 0: string }
  | { is: 'Not', 0: TroubleTrouble }
  | { is: 'Over' }
export function takeOutwardHanded(r: Reader): OutwardHanded {
  switch (r.tag()) {
    case 0: return { is: 'Waiting' }
    case 1: return { is: 'Taken', 0: r.str() }
    case 2: return { is: 'Not', 0: takeTroubleTrouble(r) }
    case 3: return { is: 'Over' }
    default: return r.wrong('outward.Handed')
  }
}
export function putOutwardHanded(w: Writer, x: OutwardHanded) {
  switch (x.is) {
    case 'Waiting': w.tag(0); break
    case 'Taken': w.tag(1); w.str(x[0]); break
    case 'Not': w.tag(2); putTroubleTrouble(w, x[0]); break
    case 'Over': w.tag(3); break
  }
}

// clipboard.Kind
const namesClipboardKind = ['Text', 'Html', 'Picture', 'Files'] as const
export type ClipboardKind = typeof namesClipboardKind[number]
export function takeClipboardKind(r: Reader): ClipboardKind { return namesClipboardKind[r.tag()] ?? r.wrong('clipboard.Kind') }
export function putClipboardKind(w: Writer, x: ClipboardKind) { w.tag(namesClipboardKind.indexOf(x)) }

// clipboard.Clip
export interface ClipboardClip { text: string | null, html: string | null, picture: Uint8Array | null, files: Array<FilePanelFile> }
export function takeClipboardClip(r: Reader): ClipboardClip { return { text: r.maybe(() => r.str()), html: r.maybe(() => r.str()), picture: r.maybe(() => r.bytes()), files: r.many(() => takeFilePanelFile(r)) } }
export function putClipboardClip(w: Writer, x: ClipboardClip) { w.maybe(x.text, x => w.str(x)); w.maybe(x.html, x => w.str(x)); w.maybe(x.picture, x => w.bytes(x)); w.many(x.files, x => putFilePanelFile(w, x)) }

// file_panel.Wanted
export interface FilePanelWanted { folder: boolean, many: boolean, endings: Array<string>, button: string, from: string }
export function takeFilePanelWanted(r: Reader): FilePanelWanted { return { folder: r.bool(), many: r.bool(), endings: r.many(() => r.str()), button: r.str(), from: r.str() } }
export function putFilePanelWanted(w: Writer, x: FilePanelWanted) { w.bool(x.folder); w.bool(x.many); w.many(x.endings, x => w.str(x)); w.str(x.button); w.str(x.from) }

// file_panel.Answer
export type FilePanelAnswer =
  | { is: 'Waiting' }
  | { is: 'Files', 0: Array<FilePanelFile> }
  | { is: 'Saved', 0: FilePanelFile }
  | { is: 'Not', 0: TroubleTrouble }
  | { is: 'Over' }
export function takeFilePanelAnswer(r: Reader): FilePanelAnswer {
  switch (r.tag()) {
    case 0: return { is: 'Waiting' }
    case 1: return { is: 'Files', 0: r.many(() => takeFilePanelFile(r)) }
    case 2: return { is: 'Saved', 0: takeFilePanelFile(r) }
    case 3: return { is: 'Not', 0: takeTroubleTrouble(r) }
    case 4: return { is: 'Over' }
    default: return r.wrong('file_panel.Answer')
  }
}
export function putFilePanelAnswer(w: Writer, x: FilePanelAnswer) {
  switch (x.is) {
    case 'Waiting': w.tag(0); break
    case 'Files': w.tag(1); w.many(x[0], x => putFilePanelFile(w, x)); break
    case 'Saved': w.tag(2); putFilePanelFile(w, x[0]); break
    case 'Not': w.tag(3); putTroubleTrouble(w, x[0]); break
    case 'Over': w.tag(4); break
  }
}

// file_panel.Unreadable
export interface FilePanelUnreadable { file: FilePanelFile, trouble: TroubleTrouble }
export function takeFilePanelUnreadable(r: Reader): FilePanelUnreadable { return { file: takeFilePanelFile(r), trouble: takeTroubleTrouble(r) } }
export function putFilePanelUnreadable(w: Writer, x: FilePanelUnreadable) { putFilePanelFile(w, x.file); putTroubleTrouble(w, x.trouble) }

// file_panel.Item
export interface FilePanelItem { file: FilePanelFile, folder: boolean, bytes: bigint }
export function takeFilePanelItem(r: Reader): FilePanelItem { return { file: takeFilePanelFile(r), folder: r.bool(), bytes: r.u64() } }
export function putFilePanelItem(w: Writer, x: FilePanelItem) { putFilePanelFile(w, x.file); w.bool(x.folder); w.u64(x.bytes) }

// photo_panel.Wanted
export interface PhotoPanelWanted { most: number, largest: number }
export function takePhotoPanelWanted(r: Reader): PhotoPanelWanted { return { most: r.u32(), largest: r.u32() } }
export function putPhotoPanelWanted(w: Writer, x: PhotoPanelWanted) { w.u32(x.most); w.u32(x.largest) }

// photo_panel.Answer
export type PhotoPanelAnswer =
  | { is: 'Waiting' }
  | { is: 'Photos', files: Array<FilePanelFile>, missed: number }
  | { is: 'Not', 0: TroubleTrouble }
  | { is: 'Over' }
export function takePhotoPanelAnswer(r: Reader): PhotoPanelAnswer {
  switch (r.tag()) {
    case 0: return { is: 'Waiting' }
    case 1: return { is: 'Photos', files: r.many(() => takeFilePanelFile(r)), missed: r.u32() }
    case 2: return { is: 'Not', 0: takeTroubleTrouble(r) }
    case 3: return { is: 'Over' }
    default: return r.wrong('photo_panel.Answer')
  }
}
export function putPhotoPanelAnswer(w: Writer, x: PhotoPanelAnswer) {
  switch (x.is) {
    case 'Waiting': w.tag(0); break
    case 'Photos': w.tag(1); w.many(x.files, x => putFilePanelFile(w, x)); w.u32(x.missed); break
    case 'Not': w.tag(2); putTroubleTrouble(w, x[0]); break
    case 'Over': w.tag(3); break
  }
}

// notices.Notice
export interface NoticesNotice { id: string, title: string, body: string, sound: boolean, actions: Array<[string, string]> }
export function takeNoticesNotice(r: Reader): NoticesNotice { return { id: r.str(), title: r.str(), body: r.str(), sound: r.bool(), actions: r.many(() => [r.str(), r.str()] as [string, string]) } }
export function putNoticesNotice(w: Writer, x: NoticesNotice) { w.str(x.id); w.str(x.title); w.str(x.body); w.bool(x.sound); w.many(x.actions, x => (w.str(x[0]), w.str(x[1]))) }

// notices.News
export type NoticesNews =
  | { is: 'Shown', 0: string }
  | { is: 'Opened', 0: string }
  | { is: 'Chosen', 0: string, 1: string }
  | { is: 'Dismissed', 0: string }
  | { is: 'Not', 0: string, 1: TroubleTrouble }
export function takeNoticesNews(r: Reader): NoticesNews {
  switch (r.tag()) {
    case 0: return { is: 'Shown', 0: r.str() }
    case 1: return { is: 'Opened', 0: r.str() }
    case 2: return { is: 'Chosen', 0: r.str(), 1: r.str() }
    case 3: return { is: 'Dismissed', 0: r.str() }
    case 4: return { is: 'Not', 0: r.str(), 1: takeTroubleTrouble(r) }
    default: return r.wrong('notices.News')
  }
}
export function putNoticesNews(w: Writer, x: NoticesNews) {
  switch (x.is) {
    case 'Shown': w.tag(0); w.str(x[0]); break
    case 'Opened': w.tag(1); w.str(x[0]); break
    case 'Chosen': w.tag(2); w.str(x[0]); w.str(x[1]); break
    case 'Dismissed': w.tag(3); w.str(x[0]); break
    case 'Not': w.tag(4); w.str(x[0]); putTroubleTrouble(w, x[1]); break
  }
}

// notices.When
export type NoticesWhen =
  | { is: 'After', seconds: bigint }
  | { is: 'At', unix: bigint }
  | { is: 'Daily', hour: number, minute: number }
  | { is: 'Weekly', day: number, hour: number, minute: number }
export function takeNoticesWhen(r: Reader): NoticesWhen {
  switch (r.tag()) {
    case 0: return { is: 'After', seconds: r.u64() }
    case 1: return { is: 'At', unix: r.i64() }
    case 2: return { is: 'Daily', hour: r.u8(), minute: r.u8() }
    case 3: return { is: 'Weekly', day: r.u8(), hour: r.u8(), minute: r.u8() }
    default: return r.wrong('notices.When')
  }
}
export function putNoticesWhen(w: Writer, x: NoticesWhen) {
  switch (x.is) {
    case 'After': w.tag(0); w.u64(x.seconds); break
    case 'At': w.tag(1); w.i64(x.unix); break
    case 'Daily': w.tag(2); w.u8(x.hour); w.u8(x.minute); break
    case 'Weekly': w.tag(3); w.u8(x.day); w.u8(x.hour); w.u8(x.minute); break
  }
}

// location.Spot
export interface LocationSpot { north: number, east: number, within: number }
export function takeLocationSpot(r: Reader): LocationSpot { return { north: r.f64(), east: r.f64(), within: r.f64() } }
export function putLocationSpot(w: Writer, x: LocationSpot) { w.f64(x.north); w.f64(x.east); w.f64(x.within) }

// location.Found
export type LocationFound =
  | { is: 'Looking' }
  | { is: 'At', 0: LocationSpot }
  | { is: 'Not', 0: TroubleTrouble }
export function takeLocationFound(r: Reader): LocationFound {
  switch (r.tag()) {
    case 0: return { is: 'Looking' }
    case 1: return { is: 'At', 0: takeLocationSpot(r) }
    case 2: return { is: 'Not', 0: takeTroubleTrouble(r) }
    default: return r.wrong('location.Found')
  }
}
export function putLocationFound(w: Writer, x: LocationFound) {
  switch (x.is) {
    case 'Looking': w.tag(0); break
    case 'At': w.tag(1); putLocationSpot(w, x[0]); break
    case 'Not': w.tag(2); putTroubleTrouble(w, x[0]); break
  }
}

// formats.Style
export type FormatsStyle =
  | { is: 'Plain' }
  | { is: 'Money', 0: string }
  | { is: 'Percent' }
export function takeFormatsStyle(r: Reader): FormatsStyle {
  switch (r.tag()) {
    case 0: return { is: 'Plain' }
    case 1: return { is: 'Money', 0: r.str() }
    case 2: return { is: 'Percent' }
    default: return r.wrong('formats.Style')
  }
}
export function putFormatsStyle(w: Writer, x: FormatsStyle) {
  switch (x.is) {
    case 'Plain': w.tag(0); break
    case 'Money': w.tag(1); w.str(x[0]); break
    case 'Percent': w.tag(2); break
  }
}

// formats.Digits
export interface FormatsDigits { style: FormatsStyle, groups: boolean, least: bigint | null, most: bigint | null }
export function takeFormatsDigits(r: Reader): FormatsDigits { return { style: takeFormatsStyle(r), groups: r.bool(), least: r.maybe(() => r.u64()), most: r.maybe(() => r.u64()) } }
export function putFormatsDigits(w: Writer, x: FormatsDigits) { putFormatsStyle(w, x.style); w.bool(x.groups); w.maybe(x.least, x => w.u64(x)); w.maybe(x.most, x => w.u64(x)) }

// std.time.Timestamp
export interface StdTimeTimestamp { ns: bigint }
export function takeStdTimeTimestamp(r: Reader): StdTimeTimestamp { return { ns: r.i64() } }
export function putStdTimeTimestamp(w: Writer, x: StdTimeTimestamp) { w.i64(x.ns) }

// formats.Long
const namesFormatsLong = ['No', 'Short', 'Medium', 'Long', 'Full'] as const
export type FormatsLong = typeof namesFormatsLong[number]
export function takeFormatsLong(r: Reader): FormatsLong { return namesFormatsLong[r.tag()] ?? r.wrong('formats.Long') }
export function putFormatsLong(w: Writer, x: FormatsLong) { w.tag(namesFormatsLong.indexOf(x)) }

// formats.When
export interface FormatsWhen { day: FormatsLong, time: FormatsLong, zone: string }
export function takeFormatsWhen(r: Reader): FormatsWhen { return { day: takeFormatsLong(r), time: takeFormatsLong(r), zone: r.str() } }
export function putFormatsWhen(w: Writer, x: FormatsWhen) { putFormatsLong(w, x.day); putFormatsLong(w, x.time); w.str(x.zone) }

// formats.Unit
const namesFormatsUnit = ['Second', 'Minute', 'Hour', 'Day', 'Week', 'Month', 'Year'] as const
export type FormatsUnit = typeof namesFormatsUnit[number]
export function takeFormatsUnit(r: Reader): FormatsUnit { return namesFormatsUnit[r.tag()] ?? r.wrong('formats.Unit') }
export function putFormatsUnit(w: Writer, x: FormatsUnit) { w.tag(namesFormatsUnit.indexOf(x)) }

// formats.Named
const namesFormatsNamed = ['Language', 'Country', 'Script', 'Currency'] as const
export type FormatsNamed = typeof namesFormatsNamed[number]
export function takeFormatsNamed(r: Reader): FormatsNamed { return namesFormatsNamed[r.tag()] ?? r.wrong('formats.Named') }
export function putFormatsNamed(w: Writer, x: FormatsNamed) { w.tag(namesFormatsNamed.indexOf(x)) }

// formats.Order
export interface FormatsOrder { numbers: boolean, same_case: boolean, same_accents: boolean }
export function takeFormatsOrder(r: Reader): FormatsOrder { return { numbers: r.bool(), same_case: r.bool(), same_accents: r.bool() } }
export function putFormatsOrder(w: Writer, x: FormatsOrder) { w.bool(x.numbers); w.bool(x.same_case); w.bool(x.same_accents) }

// sounds.Use
const namesSoundsUse = ['Music', 'Signal'] as const
export type SoundsUse = typeof namesSoundsUse[number]
export function takeSoundsUse(r: Reader): SoundsUse { return namesSoundsUse[r.tag()] ?? r.wrong('sounds.Use') }
export function putSoundsUse(w: Writer, x: SoundsUse) { w.tag(namesSoundsUse.indexOf(x)) }

// sounds.Sound
export interface SoundsSound { id: bigint }
export function takeSoundsSound(r: Reader): SoundsSound { return { id: r.u64() } }
export function putSoundsSound(w: Writer, x: SoundsSound) { w.u64(x.id) }

// sounds.State
export type SoundsState =
  | { is: 'Loading' }
  | { is: 'Paused' }
  | { is: 'Playing' }
  | { is: 'Ended' }
  | { is: 'Not', 0: TroubleTrouble }
export function takeSoundsState(r: Reader): SoundsState {
  switch (r.tag()) {
    case 0: return { is: 'Loading' }
    case 1: return { is: 'Paused' }
    case 2: return { is: 'Playing' }
    case 3: return { is: 'Ended' }
    case 4: return { is: 'Not', 0: takeTroubleTrouble(r) }
    default: return r.wrong('sounds.State')
  }
}
export function putSoundsState(w: Writer, x: SoundsState) {
  switch (x.is) {
    case 'Loading': w.tag(0); break
    case 'Paused': w.tag(1); break
    case 'Playing': w.tag(2); break
    case 'Ended': w.tag(3); break
    case 'Not': w.tag(4); putTroubleTrouble(w, x[0]); break
  }
}

// sounds.Now
export interface SoundsNow { state: SoundsState, at: number, length: number }
export function takeSoundsNow(r: Reader): SoundsNow { return { state: takeSoundsState(r), at: r.f64(), length: r.f64() } }
export function putSoundsNow(w: Writer, x: SoundsNow) { putSoundsState(w, x.state); w.f64(x.at); w.f64(x.length) }

// sounds.Take
export type SoundsTake =
  | { is: 'Idle' }
  | { is: 'Asking' }
  | { is: 'Recording', 0: number, 1: number }
  | { is: 'Paused', 0: number }
  | { is: 'Not', 0: TroubleTrouble }
export function takeSoundsTake(r: Reader): SoundsTake {
  switch (r.tag()) {
    case 0: return { is: 'Idle' }
    case 1: return { is: 'Asking' }
    case 2: return { is: 'Recording', 0: r.f64(), 1: r.f64() }
    case 3: return { is: 'Paused', 0: r.f64() }
    case 4: return { is: 'Not', 0: takeTroubleTrouble(r) }
    default: return r.wrong('sounds.Take')
  }
}
export function putSoundsTake(w: Writer, x: SoundsTake) {
  switch (x.is) {
    case 'Idle': w.tag(0); break
    case 'Asking': w.tag(1); break
    case 'Recording': w.tag(2); w.f64(x[0]); w.f64(x[1]); break
    case 'Paused': w.tag(3); w.f64(x[0]); break
    case 'Not': w.tag(4); putTroubleTrouble(w, x[0]); break
  }
}

// spoken.Aloud
export type SpokenAloud =
  | { is: 'Silent' }
  | { is: 'Preparing' }
  | { is: 'Reading' }
  | { is: 'Not', 0: TroubleTrouble }
export function takeSpokenAloud(r: Reader): SpokenAloud {
  switch (r.tag()) {
    case 0: return { is: 'Silent' }
    case 1: return { is: 'Preparing' }
    case 2: return { is: 'Reading' }
    case 3: return { is: 'Not', 0: takeTroubleTrouble(r) }
    default: return r.wrong('spoken.Aloud')
  }
}
export function putSpokenAloud(w: Writer, x: SpokenAloud) {
  switch (x.is) {
    case 'Silent': w.tag(0); break
    case 'Preparing': w.tag(1); break
    case 'Reading': w.tag(2); break
    case 'Not': w.tag(3); putTroubleTrouble(w, x[0]); break
  }
}

// spoken.Heard
export type SpokenHeard =
  | { is: 'Began' }
  | { is: 'Words', 0: string }
  | { is: 'Over', 0: TroubleTrouble | null }
export function takeSpokenHeard(r: Reader): SpokenHeard {
  switch (r.tag()) {
    case 0: return { is: 'Began' }
    case 1: return { is: 'Words', 0: r.str() }
    case 2: return { is: 'Over', 0: r.maybe(() => takeTroubleTrouble(r)) }
    default: return r.wrong('spoken.Heard')
  }
}
export function putSpokenHeard(w: Writer, x: SpokenHeard) {
  switch (x.is) {
    case 'Began': w.tag(0); break
    case 'Words': w.tag(1); w.str(x[0]); break
    case 'Over': w.tag(2); w.maybe(x[0], x => putTroubleTrouble(w, x)); break
  }
}

// playing.Track
export interface PlayingTrack { title: string, artist: string, album: string, length: number }
export function takePlayingTrack(r: Reader): PlayingTrack { return { title: r.str(), artist: r.str(), album: r.str(), length: r.f64() } }
export function putPlayingTrack(w: Writer, x: PlayingTrack) { w.str(x.title); w.str(x.artist); w.str(x.album); w.f64(x.length) }

// playing.Wish
export type PlayingWish =
  | { is: 'Play' }
  | { is: 'Pause' }
  | { is: 'Turn' }
  | { is: 'Next' }
  | { is: 'Previous' }
  | { is: 'GoTo', 0: number }
export function takePlayingWish(r: Reader): PlayingWish {
  switch (r.tag()) {
    case 0: return { is: 'Play' }
    case 1: return { is: 'Pause' }
    case 2: return { is: 'Turn' }
    case 3: return { is: 'Next' }
    case 4: return { is: 'Previous' }
    case 5: return { is: 'GoTo', 0: r.f64() }
    default: return r.wrong('playing.Wish')
  }
}
export function putPlayingWish(w: Writer, x: PlayingWish) {
  switch (x.is) {
    case 'Play': w.tag(0); break
    case 'Pause': w.tag(1); break
    case 'Turn': w.tag(2); break
    case 'Next': w.tag(3); break
    case 'Previous': w.tag(4); break
    case 'GoTo': w.tag(5); w.f64(x[0]); break
  }
}

// pads.Family
const namesPadsFamily = ['Xbox', 'PlayStation', 'Nintendo', 'Other'] as const
export type PadsFamily = typeof namesPadsFamily[number]
export function takePadsFamily(r: Reader): PadsFamily { return namesPadsFamily[r.tag()] ?? r.wrong('pads.Family') }
export function putPadsFamily(w: Writer, x: PadsFamily) { w.tag(namesPadsFamily.indexOf(x)) }

// pads.Stick
export interface PadsStick { x: number, y: number }
export function takePadsStick(r: Reader): PadsStick { return { x: r.f64(), y: r.f64() } }
export function putPadsStick(w: Writer, x: PadsStick) { w.f64(x.x); w.f64(x.y) }

// pads.Pad
export interface PadsPad { number: bigint, name: string, family: PadsFamily, left: PadsStick, right: PadsStick, pressed: Array<number>, battery: number | null, charging: boolean, shakes: boolean }
export function takePadsPad(r: Reader): PadsPad { return { number: r.u64(), name: r.str(), family: takePadsFamily(r), left: takePadsStick(r), right: takePadsStick(r), pressed: r.many(() => r.f64()), battery: r.maybe(() => r.f64()), charging: r.bool(), shakes: r.bool() } }
export function putPadsPad(w: Writer, x: PadsPad) { w.u64(x.number); w.str(x.name); putPadsFamily(w, x.family); putPadsStick(w, x.left); putPadsStick(w, x.right); w.many(x.pressed, x => w.f64(x)); w.maybe(x.battery, x => w.f64(x)); w.bool(x.charging); w.bool(x.shakes) }

// pads.Shake
export interface PadsShake { rumble: number, buzz: number, ms: bigint }
export function takePadsShake(r: Reader): PadsShake { return { rumble: r.f64(), buzz: r.f64(), ms: r.u64() } }
export function putPadsShake(w: Writer, x: PadsShake) { w.f64(x.rumble); w.f64(x.buzz); w.u64(x.ms) }

// guest_ui.Pages. What fails throws `Failed` with the value.
export interface GuestUiPages {
  call(what: GuestUiCall): GuestUiSaid | Promise<GuestUiSaid>
  say(msg: Uint8Array): boolean | Promise<boolean>
}
export function answersGuestUiPages(s: GuestUiPages): Array<Answers> {
  return [
    { id: 0x0f37b898aebc4aa6n, name: 'guest_ui.Pages.call', answer: (r, beside) => { const a = [takeGuestUiCall(r)] as const; return told(() => s.call(...a), (w, x) => putGuestUiSaid(w, x)) } },
    { id: 0x83630cf490e17cefn, name: 'guest_ui.Pages.say', answer: (r, beside) => { const a = [r.bytes()] as const; return told(() => s.say(...a), (w, x) => w.bool(x)) } },
  ]
}

// database.Database. What fails throws `Failed` with the value.
export interface DatabaseDatabase {
  dialect(): SqlDialect | Promise<SqlDialect>
  run(tx: SqlTxScope, kind: SqlBatchKind, s_: string, params: Array<SqlVal>, stmt_id: bigint): SqlBatchOut | Promise<SqlBatchOut>
  exec_script(s_: string): void | Promise<void>
  begin(mode: SqlTxMode): bigint | Promise<bigint>
  commit(tx_id: bigint): void | Promise<void>
  rollback(tx_id: bigint): void | Promise<void>
  together(ops: Array<SqlBatchOp>): Array<SqlBatchOut> | Promise<Array<SqlBatchOut>>
  about(): DatabaseAbout | Promise<DatabaseAbout>
  why(): string | Promise<string>
}
export function answersDatabaseDatabase(s: DatabaseDatabase): Array<Answers> {
  return [
    { id: 0x9c97d59889ff666en, name: 'database.Database.dialect', answer: (r, beside) => { const a = [] as const; return told(() => s.dialect(...a), (w, x) => putSqlDialect(w, x)) } },
    { id: 0x8d221723f57de4fdn, name: 'database.Database.run', answer: (r, beside) => { const a = [takeSqlTxScope(r), takeSqlBatchKind(r), r.str(), r.many(() => takeSqlVal(r)), r.u64()] as const; return told(() => s.run(...a), (w, x) => putSqlBatchOut(w, x), (w, x: SqlError) => putSqlError(w, x)) } },
    { id: 0x99cc66fb3051b779n, name: 'database.Database.exec_script', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.exec_script(...a), (w, x) => undefined, (w, x: SqlError) => putSqlError(w, x)) } },
    { id: 0x4b2e2b3c991e6328n, name: 'database.Database.begin', answer: (r, beside) => { const a = [takeSqlTxMode(r)] as const; return told(() => s.begin(...a), (w, x) => w.u64(x), (w, x: SqlError) => putSqlError(w, x)) } },
    { id: 0x585d6d3092b2a499n, name: 'database.Database.commit', answer: (r, beside) => { const a = [r.u64()] as const; return told(() => s.commit(...a), (w, x) => undefined, (w, x: SqlError) => putSqlError(w, x)) } },
    { id: 0x4a9327b0ce4dc354n, name: 'database.Database.rollback', answer: (r, beside) => { const a = [r.u64()] as const; return told(() => s.rollback(...a), (w, x) => undefined, (w, x: SqlError) => putSqlError(w, x)) } },
    { id: 0x2c047e8fe3074df9n, name: 'database.Database.together', answer: (r, beside) => { const a = [r.many(() => takeSqlBatchOp(r))] as const; return told(() => s.together(...a), (w, x) => w.many(x, x => putSqlBatchOut(w, x)), (w, x: SqlError) => putSqlError(w, x)) } },
    { id: 0x19a376267adc1f75n, name: 'database.Database.about', answer: (r, beside) => { const a = [] as const; return told(() => s.about(...a), (w, x) => putDatabaseAbout(w, x)) } },
    { id: 0x1732a0131faaf753n, name: 'database.Database.why', answer: (r, beside) => { const a = [] as const; return told(() => s.why(...a), (w, x) => w.str(x)) } },
  ]
}

// guest_http.Requests. What fails throws `Failed` with the value.
export interface GuestHttpRequests {
  open(ask: GuestHttpAsk, body: Uint8Array): GuestHttpHead | Promise<GuestHttpHead>
  read(body: bigint, most: bigint): GuestHttpChunk | Promise<GuestHttpChunk>
  close(body: bigint): void | Promise<void>
  all(asks: Array<[GuestHttpAsk, Uint8Array]>, at_once: bigint): Array<GuestHttpCame> | Promise<Array<GuestHttpCame>>
}
export function answersGuestHttpRequests(s: GuestHttpRequests): Array<Answers> {
  return [
    { id: 0xa94d78a70ab1de54n, name: 'guest_http.Requests.open', answer: (r, beside) => { const a = [takeGuestHttpAsk(r), beside] as const; return told(() => s.open(...a), (w, x) => putGuestHttpHead(w, x), (w, x: GuestHttpFailure) => putGuestHttpFailure(w, x)) } },
    { id: 0xf6be1cc179db446bn, name: 'guest_http.Requests.read', answer: (r, beside) => { const a = [r.u64(), r.u64()] as const; return told(() => s.read(...a), (w, x) => putGuestHttpChunk(w, x), (w, x: GuestHttpFailure) => putGuestHttpFailure(w, x)) } },
    { id: 0xa1ab4a4948d93d6an, name: 'guest_http.Requests.close', answer: (r, beside) => { const a = [r.u64()] as const; return told(() => s.close(...a), (w, x) => undefined, (w, x: GuestHttpFailure) => putGuestHttpFailure(w, x)) } },
    { id: 0x8e48bbbdb1127aecn, name: 'guest_http.Requests.all', answer: (r, beside) => { const a = [r.many(() => [takeGuestHttpAsk(r), r.bytes()] as [GuestHttpAsk, Uint8Array]), r.u64()] as const; return told(() => s.all(...a), (w, x) => w.many(x, x => putGuestHttpCame(w, x))) } },
  ]
}

// guest_random.Chance. What fails throws `Failed` with the value.
export interface GuestRandomChance {
  bytes(n: bigint): Uint8Array | null | Promise<Uint8Array | null>
}
export function answersGuestRandomChance(s: GuestRandomChance): Array<Answers> {
  return [
    { id: 0xa8c486c7a28cbad4n, name: 'guest_random.Chance.bytes', answer: (r, beside) => { const a = [r.u64()] as const; return told(() => s.bytes(...a), (w, x) => w.maybe(x, x => w.bytes(x))) } },
  ]
}

// guest_clock.Time. What fails throws `Failed` with the value.
export interface GuestClockTime {
  now(): bigint | Promise<bigint>
  wall(): bigint | Promise<bigint>
  zone(at: bigint): bigint | null | Promise<bigint | null>
  sleep(ns: bigint): void | Promise<void>
}
export function answersGuestClockTime(s: GuestClockTime): Array<Answers> {
  return [
    { id: 0x0aea1207a91e8b15n, name: 'guest_clock.Time.now', answer: (r, beside) => { const a = [] as const; return told(() => s.now(...a), (w, x) => w.u64(x)) } },
    { id: 0x5d6f30b02eb49867n, name: 'guest_clock.Time.wall', answer: (r, beside) => { const a = [] as const; return told(() => s.wall(...a), (w, x) => w.i64(x)) } },
    { id: 0xbee92c5911a1c87fn, name: 'guest_clock.Time.zone', answer: (r, beside) => { const a = [r.i64()] as const; return told(() => s.zone(...a), (w, x) => w.maybe(x, x => w.i64(x))) } },
    { id: 0xa54e82b4d07e6f09n, name: 'guest_clock.Time.sleep', answer: (r, beside) => { const a = [r.i64()] as const; return told(() => s.sleep(...a), (w, x) => undefined) } },
  ]
}

// guest_env.Bound. What fails throws `Failed` with the value.
export interface GuestEnvBound {
  value(name: string): string | null | Promise<string | null>
}
export function answersGuestEnvBound(s: GuestEnvBound): Array<Answers> {
  return [
    { id: 0xaccc2cd3a3cbd4c6n, name: 'guest_env.Bound.value', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.value(...a), (w, x) => w.maybe(x, x => w.str(x))) } },
  ]
}

// cached.Cached. What fails throws `Failed` with the value.
export interface CachedCached {
  get(key: string): Uint8Array | null | Promise<Uint8Array | null>
  put(key: string, seconds: bigint, bytes: Uint8Array): void | Promise<void>
  forget(key: string): void | Promise<void>
}
export function answersCachedCached(s: CachedCached): Array<Answers> {
  return [
    { id: 0x826705cf645d438bn, name: 'cached.Cached.get', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.get(...a), (w, x) => w.maybe(x, x => w.bytes(x)), (w, x: CachedError) => putCachedError(w, x)) } },
    { id: 0x0931185a692ebd6dn, name: 'cached.Cached.put', answer: (r, beside) => { const a = [r.str(), r.u64(), beside] as const; return told(() => s.put(...a), (w, x) => undefined, (w, x: CachedError) => putCachedError(w, x)) } },
    { id: 0x39177b901efb2ad9n, name: 'cached.Cached.forget', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.forget(...a), (w, x) => undefined, (w, x: CachedError) => putCachedError(w, x)) } },
  ]
}

// blobs.Blobs. What fails throws `Failed` with the value.
export interface BlobsBlobs {
  head(key: string): BlobsInfo | null | Promise<BlobsInfo | null>
  read(key: string, from: bigint, most: bigint): BlobsPiece | null | Promise<BlobsPiece | null>
  write(key: string, kind: string, only: BlobsOnly, bytes: Uint8Array): BlobsInfo | Promise<BlobsInfo>
  remove(key: string): void | Promise<void>
  list(prefix: string, after: string, most: bigint): BlobsPage | Promise<BlobsPage>
}
export function answersBlobsBlobs(s: BlobsBlobs): Array<Answers> {
  return [
    { id: 0x813596961df49a14n, name: 'blobs.Blobs.head', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.head(...a), (w, x) => w.maybe(x, x => putBlobsInfo(w, x)), (w, x: BlobsError) => putBlobsError(w, x)) } },
    { id: 0xbcc21c6a7cdfdd2en, name: 'blobs.Blobs.read', answer: (r, beside) => { const a = [r.str(), r.u64(), r.u64()] as const; return told(() => s.read(...a), (w, x) => w.maybe(x, x => putBlobsPiece(w, x)), (w, x: BlobsError) => putBlobsError(w, x)) } },
    { id: 0xa25aaec291fdb27cn, name: 'blobs.Blobs.write', answer: (r, beside) => { const a = [r.str(), r.str(), takeBlobsOnly(r), beside] as const; return told(() => s.write(...a), (w, x) => putBlobsInfo(w, x), (w, x: BlobsError) => putBlobsError(w, x)) } },
    { id: 0xe12029977567a428n, name: 'blobs.Blobs.remove', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.remove(...a), (w, x) => undefined, (w, x: BlobsError) => putBlobsError(w, x)) } },
    { id: 0xa468bb519a845c70n, name: 'blobs.Blobs.list', answer: (r, beside) => { const a = [r.str(), r.str(), r.u64()] as const; return told(() => s.list(...a), (w, x) => putBlobsPage(w, x), (w, x: BlobsError) => putBlobsError(w, x)) } },
  ]
}

// device.Device. What fails throws `Failed` with the value.
export interface DeviceDevice {
  power(): DevicePower | Promise<DevicePower>
  network(): DeviceNetwork | null | Promise<DeviceNetwork | null>
  about(): DeviceAbout | Promise<DeviceAbout>
}
export function answersDeviceDevice(s: DeviceDevice): Array<Answers> {
  return [
    { id: 0x0872e240a1b6a415n, name: 'device.Device.power', answer: (r, beside) => { const a = [] as const; return told(() => s.power(...a), (w, x) => putDevicePower(w, x)) } },
    { id: 0x84813fb9b8f3b0ean, name: 'device.Device.network', answer: (r, beside) => { const a = [] as const; return told(() => s.network(...a), (w, x) => w.maybe(x, x => putDeviceNetwork(w, x))) } },
    { id: 0x1c8dbf7cb8a6316fn, name: 'device.Device.about', answer: (r, beside) => { const a = [] as const; return told(() => s.about(...a), (w, x) => putDeviceAbout(w, x)) } },
  ]
}

// fx.store.Store. What fails throws `Failed` with the value.
export interface FxStoreStore {
  read(key: string): Uint8Array | null | Promise<Uint8Array | null>
  write(key: string, bytes: Uint8Array): void | Promise<void>
  remove(key: string): void | Promise<void>
  keys(prefix: string): Array<string> | Promise<Array<string>>
  has(key: string): boolean | Promise<boolean>
  write_all(entries: Array<FxStoreEntry>): void | Promise<void>
  clear(prefix: string): void | Promise<void>
}
export function answersFxStoreStore(s: FxStoreStore): Array<Answers> {
  return [
    { id: 0xca57f679713ff987n, name: 'fx.store.Store.read', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.read(...a), (w, x) => w.maybe(x, x => w.bytes(x)), (w, x: FxStoreStoreError) => putFxStoreStoreError(w, x)) } },
    { id: 0xfb385b2a52aea502n, name: 'fx.store.Store.write', answer: (r, beside) => { const a = [r.str(), beside] as const; return told(() => s.write(...a), (w, x) => undefined, (w, x: FxStoreStoreError) => putFxStoreStoreError(w, x)) } },
    { id: 0x950700ec8d34495an, name: 'fx.store.Store.remove', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.remove(...a), (w, x) => undefined, (w, x: FxStoreStoreError) => putFxStoreStoreError(w, x)) } },
    { id: 0x4b2f3635636f8994n, name: 'fx.store.Store.keys', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.keys(...a), (w, x) => w.many(x, x => w.str(x)), (w, x: FxStoreStoreError) => putFxStoreStoreError(w, x)) } },
    { id: 0xee8e916791b761efn, name: 'fx.store.Store.has', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.has(...a), (w, x) => w.bool(x), (w, x: FxStoreStoreError) => putFxStoreStoreError(w, x)) } },
    { id: 0xa28062e84e887dc6n, name: 'fx.store.Store.write_all', answer: (r, beside) => { const a = [r.many(() => takeFxStoreEntry(r))] as const; return told(() => s.write_all(...a), (w, x) => undefined, (w, x: FxStoreStoreError) => putFxStoreStoreError(w, x)) } },
    { id: 0x3179d6f3771ad37dn, name: 'fx.store.Store.clear', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.clear(...a), (w, x) => undefined, (w, x: FxStoreStoreError) => putFxStoreStoreError(w, x)) } },
  ]
}

// web_kit.Kit. What fails throws `Failed` with the value.
export interface WebKitKit {
  call(ask: WebKitAsk): WebKitSaid | Promise<WebKitSaid>
}
export function answersWebKitKit(s: WebKitKit): Array<Answers> {
  return [
    { id: 0x6c3d1a1fc091e604n, name: 'web_kit.Kit.call', answer: (r, beside) => { const a = [takeWebKitAsk(r)] as const; return told(() => s.call(...a), (w, x) => putWebKitSaid(w, x)) } },
  ]
}

// outward.Outward. What fails throws `Failed` with the value.
export interface OutwardOutward {
  open(address: string): boolean | Promise<boolean>
  show(path: string): boolean | Promise<boolean>
  share(what: OutwardShared): bigint | Promise<bigint>
  shared(number: bigint): OutwardHanded | Promise<OutwardHanded>
  end_share(number: bigint): void | Promise<void>
  stay_awake(why: string): bigint | null | Promise<bigint | null>
  may_sleep(number: bigint): void | Promise<void>
}
export function answersOutwardOutward(s: OutwardOutward): Array<Answers> {
  return [
    { id: 0xdac67f5d43ba0129n, name: 'outward.Outward.open', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.open(...a), (w, x) => w.bool(x)) } },
    { id: 0x4e5d34fb67211e34n, name: 'outward.Outward.show', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.show(...a), (w, x) => w.bool(x)) } },
    { id: 0xe119787a65a0c3c7n, name: 'outward.Outward.share', answer: (r, beside) => { const a = [takeOutwardShared(r)] as const; return told(() => s.share(...a), (w, x) => w.u64(x), (w, x: TroubleTrouble) => putTroubleTrouble(w, x)) } },
    { id: 0x70ac2e34fd5d0dbbn, name: 'outward.Outward.shared', answer: (r, beside) => { const a = [r.u64()] as const; return told(() => s.shared(...a), (w, x) => putOutwardHanded(w, x)) } },
    { id: 0x983a350e369d232bn, name: 'outward.Outward.end_share', answer: (r, beside) => { const a = [r.u64()] as const; return told(() => s.end_share(...a), (w, x) => undefined) } },
    { id: 0x8a12573430a7ceb6n, name: 'outward.Outward.stay_awake', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.stay_awake(...a), (w, x) => w.maybe(x, x => w.u64(x))) } },
    { id: 0x9f0661181b181a63n, name: 'outward.Outward.may_sleep', answer: (r, beside) => { const a = [r.u64()] as const; return told(() => s.may_sleep(...a), (w, x) => undefined) } },
  ]
}

// clipboard.Clipboard. What fails throws `Failed` with the value.
export interface ClipboardClipboard {
  kinds(): Array<ClipboardKind> | Promise<Array<ClipboardKind>>
  read(): ClipboardClip | Promise<ClipboardClip>
  write(c: ClipboardClip, secret: boolean): boolean | Promise<boolean>
  turn(): bigint | Promise<bigint>
}
export function answersClipboardClipboard(s: ClipboardClipboard): Array<Answers> {
  return [
    { id: 0x1beb7600675d37ccn, name: 'clipboard.Clipboard.kinds', answer: (r, beside) => { const a = [] as const; return told(() => s.kinds(...a), (w, x) => w.many(x, x => putClipboardKind(w, x))) } },
    { id: 0x88adda44282d31dcn, name: 'clipboard.Clipboard.read', answer: (r, beside) => { const a = [] as const; return told(() => s.read(...a), (w, x) => putClipboardClip(w, x)) } },
    { id: 0xe389216624b65411n, name: 'clipboard.Clipboard.write', answer: (r, beside) => { const a = [takeClipboardClip(r), r.bool()] as const; return told(() => s.write(...a), (w, x) => w.bool(x)) } },
    { id: 0x9e88985a28ed2a3en, name: 'clipboard.Clipboard.turn', answer: (r, beside) => { const a = [] as const; return told(() => s.turn(...a), (w, x) => w.i64(x)) } },
  ]
}

// file_panel.FilePanels. What fails throws `Failed` with the value.
export interface FilePanelFilePanels {
  choose(w_: FilePanelWanted): bigint | Promise<bigint>
  save(name: string, bytes: Uint8Array): bigint | Promise<bigint>
  place(name: string): bigint | Promise<bigint>
  has_paths(): boolean | Promise<boolean>
  answer(panel: bigint): FilePanelAnswer | Promise<FilePanelAnswer>
  end(panel: bigint): void | Promise<void>
}
export function answersFilePanelFilePanels(s: FilePanelFilePanels): Array<Answers> {
  return [
    { id: 0x7ba394cb7d7d40a0n, name: 'file_panel.FilePanels.choose', answer: (r, beside) => { const a = [takeFilePanelWanted(r)] as const; return told(() => s.choose(...a), (w, x) => w.u64(x), (w, x: TroubleTrouble) => putTroubleTrouble(w, x)) } },
    { id: 0x9652d69468a78b10n, name: 'file_panel.FilePanels.save', answer: (r, beside) => { const a = [r.str(), beside] as const; return told(() => s.save(...a), (w, x) => w.u64(x), (w, x: TroubleTrouble) => putTroubleTrouble(w, x)) } },
    { id: 0x217004104d61777bn, name: 'file_panel.FilePanels.place', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.place(...a), (w, x) => w.u64(x), (w, x: TroubleTrouble) => putTroubleTrouble(w, x)) } },
    { id: 0x02cdb2b2f4d72ef7n, name: 'file_panel.FilePanels.has_paths', answer: (r, beside) => { const a = [] as const; return told(() => s.has_paths(...a), (w, x) => w.bool(x)) } },
    { id: 0x3361dbc692e40d6bn, name: 'file_panel.FilePanels.answer', answer: (r, beside) => { const a = [r.u64()] as const; return told(() => s.answer(...a), (w, x) => putFilePanelAnswer(w, x)) } },
    { id: 0xbd8c52a9a42b6477n, name: 'file_panel.FilePanels.end', answer: (r, beside) => { const a = [r.u64()] as const; return told(() => s.end(...a), (w, x) => undefined) } },
  ]
}

// file_panel.Files. What fails throws `Failed` with the value.
export interface FilePanelFiles {
  read(f: FilePanelFile): Uint8Array | Promise<Uint8Array>
  first(f: FilePanelFile, most: bigint): Uint8Array | Promise<Uint8Array>
  list(folder: FilePanelFile): Array<FilePanelItem> | Promise<Array<FilePanelItem>>
}
export function answersFilePanelFiles(s: FilePanelFiles): Array<Answers> {
  return [
    { id: 0xedc1876140cadc8an, name: 'file_panel.Files.read', answer: (r, beside) => { const a = [takeFilePanelFile(r)] as const; return told(() => s.read(...a), (w, x) => w.bytes(x), (w, x: FilePanelUnreadable) => putFilePanelUnreadable(w, x)) } },
    { id: 0xfec6c1b6f1de2a07n, name: 'file_panel.Files.first', answer: (r, beside) => { const a = [takeFilePanelFile(r), r.u64()] as const; return told(() => s.first(...a), (w, x) => w.bytes(x), (w, x: FilePanelUnreadable) => putFilePanelUnreadable(w, x)) } },
    { id: 0x914ccf23014b89b2n, name: 'file_panel.Files.list', answer: (r, beside) => { const a = [takeFilePanelFile(r)] as const; return told(() => s.list(...a), (w, x) => w.many(x, x => putFilePanelItem(w, x)), (w, x: FilePanelUnreadable) => putFilePanelUnreadable(w, x)) } },
  ]
}

// photo_panel.PhotoPanels. What fails throws `Failed` with the value.
export interface PhotoPanelPhotoPanels {
  choose(w_: PhotoPanelWanted): bigint | Promise<bigint>
  take(largest: number): bigint | Promise<bigint>
  can_take(): boolean | Promise<boolean>
  answer(panel: bigint): PhotoPanelAnswer | Promise<PhotoPanelAnswer>
  end(panel: bigint): void | Promise<void>
}
export function answersPhotoPanelPhotoPanels(s: PhotoPanelPhotoPanels): Array<Answers> {
  return [
    { id: 0x68c5c458ce246bc7n, name: 'photo_panel.PhotoPanels.choose', answer: (r, beside) => { const a = [takePhotoPanelWanted(r)] as const; return told(() => s.choose(...a), (w, x) => w.u64(x), (w, x: TroubleTrouble) => putTroubleTrouble(w, x)) } },
    { id: 0x934a5e96b8aba7d0n, name: 'photo_panel.PhotoPanels.take', answer: (r, beside) => { const a = [r.u32()] as const; return told(() => s.take(...a), (w, x) => w.u64(x), (w, x: TroubleTrouble) => putTroubleTrouble(w, x)) } },
    { id: 0x26a09929141294b0n, name: 'photo_panel.PhotoPanels.can_take', answer: (r, beside) => { const a = [] as const; return told(() => s.can_take(...a), (w, x) => w.bool(x)) } },
    { id: 0x03524de13912a408n, name: 'photo_panel.PhotoPanels.answer', answer: (r, beside) => { const a = [r.u64()] as const; return told(() => s.answer(...a), (w, x) => putPhotoPanelAnswer(w, x)) } },
    { id: 0xa376e718d4906a49n, name: 'photo_panel.PhotoPanels.end', answer: (r, beside) => { const a = [r.u64()] as const; return told(() => s.end(...a), (w, x) => undefined) } },
  ]
}

// notices.Notices. What fails throws `Failed` with the value.
export interface NoticesNotices {
  post(n: NoticesNotice): void | Promise<void>
  news(): Array<NoticesNews> | Promise<Array<NoticesNews>>
  remove(id: string): void | Promise<void>
  remove_all(): void | Promise<void>
  plan(n: NoticesNotice, when: NoticesWhen): void | Promise<void>
  planned(): Array<string> | Promise<Array<string>>
}
export function answersNoticesNotices(s: NoticesNotices): Array<Answers> {
  return [
    { id: 0x4457a32a72f19d9an, name: 'notices.Notices.post', answer: (r, beside) => { const a = [takeNoticesNotice(r)] as const; return told(() => s.post(...a), (w, x) => undefined) } },
    { id: 0xea61c30cd2951999n, name: 'notices.Notices.news', answer: (r, beside) => { const a = [] as const; return told(() => s.news(...a), (w, x) => w.many(x, x => putNoticesNews(w, x))) } },
    { id: 0x255f8c67fda1763en, name: 'notices.Notices.remove', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.remove(...a), (w, x) => undefined) } },
    { id: 0x03e6591393905e29n, name: 'notices.Notices.remove_all', answer: (r, beside) => { const a = [] as const; return told(() => s.remove_all(...a), (w, x) => undefined) } },
    { id: 0x338834c25cd01126n, name: 'notices.Notices.plan', answer: (r, beside) => { const a = [takeNoticesNotice(r), takeNoticesWhen(r)] as const; return told(() => s.plan(...a), (w, x) => undefined) } },
    { id: 0xa3c4482456a0c9b9n, name: 'notices.Notices.planned', answer: (r, beside) => { const a = [] as const; return told(() => s.planned(...a), (w, x) => w.many(x, x => w.str(x))) } },
  ]
}

// location.Locator. What fails throws `Failed` with the value.
export interface LocationLocator {
  follow(meters: number): void | Promise<void>
  now(): LocationFound | Promise<LocationFound>
  end(): void | Promise<void>
}
export function answersLocationLocator(s: LocationLocator): Array<Answers> {
  return [
    { id: 0xf9e62bdbfe355b71n, name: 'location.Locator.follow', answer: (r, beside) => { const a = [r.f64()] as const; return told(() => s.follow(...a), (w, x) => undefined) } },
    { id: 0x2049a8684ebd6b2fn, name: 'location.Locator.now', answer: (r, beside) => { const a = [] as const; return told(() => s.now(...a), (w, x) => putLocationFound(w, x)) } },
    { id: 0x727b6867473752d9n, name: 'location.Locator.end', answer: (r, beside) => { const a = [] as const; return told(() => s.end(...a), (w, x) => undefined) } },
  ]
}

// formats.Formats. What fails throws `Failed` with the value.
export interface FormatsFormats {
  number(x: number, locale: string, d: FormatsDigits): string | Promise<string>
  number_in(text: string, locale: string): number | null | Promise<number | null>
  date(t: StdTimeTimestamp, locale: string, w_: FormatsWhen): string | Promise<string>
  from_now(count: bigint, unit: FormatsUnit, locale: string, words: boolean): string | Promise<string>
  list(items: Array<string>, locale: string): string | Promise<string>
  name_of(what: FormatsNamed, code: string, locale: string): string | null | Promise<string | null>
  compare(a: string, b: string, locale: string, o: FormatsOrder): bigint | Promise<bigint>
  words(text: string, locale: string): Array<string> | Promise<Array<string>>
  sentences(text: string, locale: string): Array<string> | Promise<Array<string>>
  languages(): Array<string> | Promise<Array<string>>
}
export function answersFormatsFormats(s: FormatsFormats): Array<Answers> {
  return [
    { id: 0x0d3f04f2bd569119n, name: 'formats.Formats.number', answer: (r, beside) => { const a = [r.f64(), r.str(), takeFormatsDigits(r)] as const; return told(() => s.number(...a), (w, x) => w.str(x)) } },
    { id: 0x1837f7545fdb95c0n, name: 'formats.Formats.number_in', answer: (r, beside) => { const a = [r.str(), r.str()] as const; return told(() => s.number_in(...a), (w, x) => w.maybe(x, x => w.f64(x))) } },
    { id: 0x968b97a81cfb4f04n, name: 'formats.Formats.date', answer: (r, beside) => { const a = [takeStdTimeTimestamp(r), r.str(), takeFormatsWhen(r)] as const; return told(() => s.date(...a), (w, x) => w.str(x)) } },
    { id: 0xff171b0741edd08en, name: 'formats.Formats.from_now', answer: (r, beside) => { const a = [r.i64(), takeFormatsUnit(r), r.str(), r.bool()] as const; return told(() => s.from_now(...a), (w, x) => w.str(x)) } },
    { id: 0xace6a1f66a63f0edn, name: 'formats.Formats.list', answer: (r, beside) => { const a = [r.many(() => r.str()), r.str()] as const; return told(() => s.list(...a), (w, x) => w.str(x)) } },
    { id: 0xfc8c8c150c745e15n, name: 'formats.Formats.name_of', answer: (r, beside) => { const a = [takeFormatsNamed(r), r.str(), r.str()] as const; return told(() => s.name_of(...a), (w, x) => w.maybe(x, x => w.str(x))) } },
    { id: 0xf07daad0882d96f2n, name: 'formats.Formats.compare', answer: (r, beside) => { const a = [r.str(), r.str(), r.str(), takeFormatsOrder(r)] as const; return told(() => s.compare(...a), (w, x) => w.i64(x)) } },
    { id: 0xcb4f373ff0736f70n, name: 'formats.Formats.words', answer: (r, beside) => { const a = [r.str(), r.str()] as const; return told(() => s.words(...a), (w, x) => w.many(x, x => w.str(x))) } },
    { id: 0x8bff16b01bc41d5dn, name: 'formats.Formats.sentences', answer: (r, beside) => { const a = [r.str(), r.str()] as const; return told(() => s.sentences(...a), (w, x) => w.many(x, x => w.str(x))) } },
    { id: 0xf598227cb2b881c6n, name: 'formats.Formats.languages', answer: (r, beside) => { const a = [] as const; return told(() => s.languages(...a), (w, x) => w.many(x, x => w.str(x))) } },
  ]
}

// sounds.Sounds. What fails throws `Failed` with the value.
export interface SoundsSounds {
  open(place: string, use_: SoundsUse): SoundsSound | Promise<SoundsSound>
  play(s_: SoundsSound): void | Promise<void>
  pause(s_: SoundsSound): void | Promise<void>
  go_to(s_: SoundsSound, seconds: number): void | Promise<void>
  set_level(s_: SoundsSound, level: number): void | Promise<void>
  now(s_: SoundsSound): SoundsNow | Promise<SoundsNow>
  close(s_: SoundsSound): void | Promise<void>
}
export function answersSoundsSounds(s: SoundsSounds): Array<Answers> {
  return [
    { id: 0x9a9c7c134085ab72n, name: 'sounds.Sounds.open', answer: (r, beside) => { const a = [r.str(), takeSoundsUse(r)] as const; return told(() => s.open(...a), (w, x) => putSoundsSound(w, x)) } },
    { id: 0x82920eda1f2c75bfn, name: 'sounds.Sounds.play', answer: (r, beside) => { const a = [takeSoundsSound(r)] as const; return told(() => s.play(...a), (w, x) => undefined) } },
    { id: 0xda7defc32cb02e25n, name: 'sounds.Sounds.pause', answer: (r, beside) => { const a = [takeSoundsSound(r)] as const; return told(() => s.pause(...a), (w, x) => undefined) } },
    { id: 0xba751c7fd405067dn, name: 'sounds.Sounds.go_to', answer: (r, beside) => { const a = [takeSoundsSound(r), r.f64()] as const; return told(() => s.go_to(...a), (w, x) => undefined) } },
    { id: 0x88f892a83861084an, name: 'sounds.Sounds.set_level', answer: (r, beside) => { const a = [takeSoundsSound(r), r.f64()] as const; return told(() => s.set_level(...a), (w, x) => undefined) } },
    { id: 0x34c0dc269da31191n, name: 'sounds.Sounds.now', answer: (r, beside) => { const a = [takeSoundsSound(r)] as const; return told(() => s.now(...a), (w, x) => putSoundsNow(w, x)) } },
    { id: 0x7e99cc44dd62fccfn, name: 'sounds.Sounds.close', answer: (r, beside) => { const a = [takeSoundsSound(r)] as const; return told(() => s.close(...a), (w, x) => undefined) } },
  ]
}

// sounds.Microphone. What fails throws `Failed` with the value.
export interface SoundsMicrophone {
  start(path: string): void | Promise<void>
  pause(): void | Promise<void>
  go_on(): void | Promise<void>
  stop(): number | Promise<number>
  end(): void | Promise<void>
  now(): SoundsTake | Promise<SoundsTake>
}
export function answersSoundsMicrophone(s: SoundsMicrophone): Array<Answers> {
  return [
    { id: 0x49d025aaefcaf678n, name: 'sounds.Microphone.start', answer: (r, beside) => { const a = [r.str()] as const; return told(() => s.start(...a), (w, x) => undefined) } },
    { id: 0xde2ae8549d4dc7f1n, name: 'sounds.Microphone.pause', answer: (r, beside) => { const a = [] as const; return told(() => s.pause(...a), (w, x) => undefined) } },
    { id: 0x5a4c739f76b60771n, name: 'sounds.Microphone.go_on', answer: (r, beside) => { const a = [] as const; return told(() => s.go_on(...a), (w, x) => undefined) } },
    { id: 0x7997d0840ba8945an, name: 'sounds.Microphone.stop', answer: (r, beside) => { const a = [] as const; return told(() => s.stop(...a), (w, x) => w.f64(x)) } },
    { id: 0x48f49e73565dcf36n, name: 'sounds.Microphone.end', answer: (r, beside) => { const a = [] as const; return told(() => s.end(...a), (w, x) => undefined) } },
    { id: 0xcf96d3d1cd756f68n, name: 'sounds.Microphone.now', answer: (r, beside) => { const a = [] as const; return told(() => s.now(...a), (w, x) => putSoundsTake(w, x)) } },
  ]
}

// spoken.Reader. What fails throws `Failed` with the value.
export interface SpokenReader {
  read(text: string, language: string, pace: number): void | Promise<void>
  end(): void | Promise<void>
  now(): SpokenAloud | Promise<SpokenAloud>
}
export function answersSpokenReader(s: SpokenReader): Array<Answers> {
  return [
    { id: 0xbd848ffff02c7f56n, name: 'spoken.Reader.read', answer: (r, beside) => { const a = [r.str(), r.str(), r.f64()] as const; return told(() => s.read(...a), (w, x) => undefined) } },
    { id: 0xe119a6672d08ca07n, name: 'spoken.Reader.end', answer: (r, beside) => { const a = [] as const; return told(() => s.end(...a), (w, x) => undefined) } },
    { id: 0xbe246e45ed145c78n, name: 'spoken.Reader.now', answer: (r, beside) => { const a = [] as const; return told(() => s.now(...a), (w, x) => putSpokenAloud(w, x)) } },
  ]
}

// spoken.Ear. What fails throws `Failed` with the value.
export interface SpokenEar {
  listen(language: string, alone: boolean): void | Promise<void>
  stop(): void | Promise<void>
  end(): void | Promise<void>
  hear(): Array<SpokenHeard> | Promise<Array<SpokenHeard>>
}
export function answersSpokenEar(s: SpokenEar): Array<Answers> {
  return [
    { id: 0x1d29a5d10f77d9ffn, name: 'spoken.Ear.listen', answer: (r, beside) => { const a = [r.str(), r.bool()] as const; return told(() => s.listen(...a), (w, x) => undefined) } },
    { id: 0x762d378b30598959n, name: 'spoken.Ear.stop', answer: (r, beside) => { const a = [] as const; return told(() => s.stop(...a), (w, x) => undefined) } },
    { id: 0x73e1f2a70e2f23den, name: 'spoken.Ear.end', answer: (r, beside) => { const a = [] as const; return told(() => s.end(...a), (w, x) => undefined) } },
    { id: 0x5cf3df321bc35d9an, name: 'spoken.Ear.hear', answer: (r, beside) => { const a = [] as const; return told(() => s.hear(...a), (w, x) => w.many(x, x => putSpokenHeard(w, x))) } },
  ]
}

// playing.Players. What fails throws `Failed` with the value.
export interface PlayingPlayers {
  listen(in_a_row: boolean): void | Promise<void>
  show(track: PlayingTrack, at: number, moving: boolean): void | Promise<void>
  wishes(): Array<PlayingWish> | Promise<Array<PlayingWish>>
  end(): void | Promise<void>
}
export function answersPlayingPlayers(s: PlayingPlayers): Array<Answers> {
  return [
    { id: 0xaf6169766b635786n, name: 'playing.Players.listen', answer: (r, beside) => { const a = [r.bool()] as const; return told(() => s.listen(...a), (w, x) => undefined) } },
    { id: 0x7450f6af15dc4ac3n, name: 'playing.Players.show', answer: (r, beside) => { const a = [takePlayingTrack(r), r.f64(), r.bool()] as const; return told(() => s.show(...a), (w, x) => undefined) } },
    { id: 0xf0ef860929cc006fn, name: 'playing.Players.wishes', answer: (r, beside) => { const a = [] as const; return told(() => s.wishes(...a), (w, x) => w.many(x, x => putPlayingWish(w, x))) } },
    { id: 0xf881de781f436956n, name: 'playing.Players.end', answer: (r, beside) => { const a = [] as const; return told(() => s.end(...a), (w, x) => undefined) } },
  ]
}

// pads.Pads. What fails throws `Failed` with the value.
export interface PadsPads {
  follow(): void | Promise<void>
  now(): Array<PadsPad> | Promise<Array<PadsPad>>
  shake(number: bigint, how: PadsShake): void | Promise<void>
  end(): void | Promise<void>
}
export function answersPadsPads(s: PadsPads): Array<Answers> {
  return [
    { id: 0x5e31c9985db29db8n, name: 'pads.Pads.follow', answer: (r, beside) => { const a = [] as const; return told(() => s.follow(...a), (w, x) => undefined) } },
    { id: 0x64aedee65486f66dn, name: 'pads.Pads.now', answer: (r, beside) => { const a = [] as const; return told(() => s.now(...a), (w, x) => w.many(x, x => putPadsPad(w, x))) } },
    { id: 0xf3aee33f9f920139n, name: 'pads.Pads.shake', answer: (r, beside) => { const a = [r.u64(), takePadsShake(r)] as const; return told(() => s.shake(...a), (w, x) => undefined, (w, x: TroubleTrouble) => putTroubleTrouble(w, x)) } },
    { id: 0x7e1fc8fd50f3dcf2n, name: 'pads.Pads.end', answer: (r, beside) => { const a = [] as const; return told(() => s.end(...a), (w, x) => undefined) } },
  ]
}
