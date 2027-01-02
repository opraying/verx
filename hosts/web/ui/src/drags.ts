// Dragging, by the rules of ui/engine/host/drag.blood: who is dragged, from when on, and what scrolls along. What a browser would do with the same movement, as to select text,
// to carry a picture away or to scroll the page, it does not do meanwhile.
import { Carries } from './carries.ts'
import { Beyond } from './handing.ts'
import type { Page } from './page.ts'
import { held, NOBODY, penOf } from './held.ts'
import { jump } from './jumps.ts'
import type { Spec } from './element.ts'
import { type Node, number } from './tree.ts'
import type { UiCorePanGesture } from './wire.gen.ts'

export type Phase = 'Start' | 'Move' | 'End' | 'Cancel'
type Axis = 'Any' | 'Horizontal' | 'Vertical'
const AXES = ['Any', 'Horizontal', 'Vertical'] as const
/** `Grip.packed`. */
export interface Grip { axis: Axis, threshold: number, scrolls: boolean, rests: boolean, along: Axis, mouse: boolean }
const MOUSE = 2 ** 30
export function gripOf(n: Node | undefined): Grip | null {
  if (n?.props.drag === undefined) return null
  const p = number(n.props.drag)
  return { axis: AXES[p % 4] ?? 'Any', scrolls: (p >> 2) % 2 === 1, rests: (p >> 3) % 2 === 1, along: AXES[(p >> 4) % 4] ?? 'Any', threshold: Math.floor(p % MOUSE / 64) / 8, mouse: p >= MOUSE }
}
export const wayOf = (g: Grip): Axis => g.axis === 'Any' ? g.along : g.axis
/** For the style sheet, which says what is left to the browser of a finger on it. ui/html/element.blood has the same. */
export const dragged = (g: Grip): string => g.mouse ? 'mouse' : g.rests ? 'rests' : { Any: 'xy', Horizontal: 'x', Vertical: 'y' }[wayOf(g)]

/** As the recognizer of ui/engine/base has them, in milliseconds. */
const SPEED = 60, STILL = 100
/** So far a finger goes before its way tells whether it drags or scrolls, and so long it rests on what waits for that. */
const TELLS = 6, RESTS = 400
/** How near to an edge it begins to scroll, and how fast at the edge, in points a millisecond. */
const EDGE = 32, EDGE_SPEED = 0.7
/** Without a word from the wheel for so long, the fingers are up. */
const LIFTED = 90
/** In `active_touches`, to tell a swipe from a drag. */
const FINGERS = 2

/** Where the pointer was, and how fast it goes over the last moments: one step says little about a throw. */
class Track {
  #trail: [number, number, number][]
  v: [number, number] = [0, 0]
  constructor(x: number, y: number, t: number) { this.#trail = [[x, y, t]] }
  go(x: number, y: number, t: number) {
    const all = this.#trail
    if (t <= all.at(-1)![2]) return
    all.push([x, y, t])
    while (all.length > 2 && t - all[1]![2] >= SPEED) all.shift()
    const [x0, y0, t0] = all[0]!
    this.v = [(x - x0) / (t - t0), (y - y0) / (t - t0)]
  }
  rest(t: number) { if (t - this.#trail.at(-1)![2] > STILL) this.v = [0, 0] }
}

/** `free`: it is not around what is dragged, which may have come over it from anywhere. */
interface Belt { view: Element, from: number, across: boolean, free?: boolean }
interface Pan {
  uid: bigint, id: number, grip: Grip, touch: boolean
  /** Where it went down, and the corner of the node then. */
  x: number, y: number, left: number, top: number
  at: [number, number], track: Track, on: boolean, belts: Belt[]
  /** It goes to another node, and is not moved itself. */
  carried: boolean
  /** What becomes of the rest, if it says how far it goes. */
  beyond: Beyond | null
  /** When it went down. */
  since: number
  /** A finger is on it and did not rest yet, or may be about to scroll what is around. */
  waits: number, asks: boolean
  /** It rested, and whether it went away since. */
  lifted: boolean, went: boolean
  /** What scrolls the same way between the finger and it. As long as one of these can go on, the finger is its. */
  within: Element[]
  cursor: string, frame: number, then: number
}
interface Swipe { uid: bigint | null, box: [number, number], at: [number, number], track: Track, timer: number, last: number, fades: number, done: boolean, rolls: boolean }

const ROOM = 1
export const over = (e: Element, across: boolean) => {
  if (across ? e.scrollWidth <= e.clientWidth + ROOM : e.scrollHeight <= e.clientHeight + ROOM) return false
  const s = getComputedStyle(e)
  return /auto|scroll/.test(across ? s.overflowX : s.overflowY)
}
/** Whether `e`, which scrolls, can follow a finger that goes by `way`. */
export const goesOn = (e: Element, across: boolean, way: number) => {
  // From right to left it counts down from 0.
  const at = across && getComputedStyle(e).direction === 'rtl' ? e.scrollLeft + e.scrollWidth - e.clientWidth : across ? e.scrollLeft : e.scrollTop
  return way > 0 ? at > ROOM : (across ? e.scrollWidth - e.clientWidth : e.scrollHeight - e.clientHeight) - at > ROOM
}
/** Around `e`, itself first, as far as the finger in it may scroll. */
export function* around(e: Element | null, root: Element) { for (; e && e !== root; e = e.parentElement) { yield e; if (e instanceof HTMLElement && e.popover) return } }

export class Drags {
  readonly #page: Page
  #pan: Pan | null = null
  #swipe: Swipe | null = null
  readonly carries: Carries
  /** The pointer went down on something that is drawn. */
  #drawn = false
  /** What is dragged, until it has heard that it is no more: a list keeps the row in the hand, however far away it scrolls. */
  grip: bigint | null = null
  /** The keys and the pen at what is told next. */
  #held = NOBODY

  constructor(page: Page) {
    this.#page = page
    this.carries = new Carries(page)
    const root = page.dom.root, { ends: signal } = page.ground
    // Whoever drags does not select. What is drawn is no text to begin with either, though a browser begins with the nearest one.
    root.addEventListener('selectstart', e => { if (this.#pan || this.#drawn) e.preventDefault() })
    // A picture or a link would be carried off by the browser, and the pointer would be heard no more.
    root.addEventListener('dragstart', e => { if (this.#pan) e.preventDefault() })
    // Once a finger drags, nothing scrolls under it. The browser asks before it begins to, and never again after that.
    root.addEventListener('touchmove', e => { if ((this.#pan?.on || this.#pan?.lifted) && e.cancelable) e.preventDefault() }, { passive: false, signal })
    root.addEventListener('contextmenu', e => { if (this.#pan?.touch && (this.#pan.on || this.#pan.lifted || this.#pan.waits)) { e.preventDefault(); e.stopImmediatePropagation() } }, true)
    root.addEventListener('wheel', e => { if (!e.defaultPrevented) this.#wheel(e) }, { passive: false, signal })
  }

  get on(): boolean { return this.#pan?.on === true }
  /** Whether the pointer is down on something that may be dragged. */
  get armed(): boolean { return this.#pan !== null }

  down(e: PointerEvent): void {
    const { dom } = this.#page
    // Another finger: what the first one had in the hand goes back, as in the systems.
    if (!this.cancel()) this.#drop()
    this.carries.put(false)
    if (!e.isPrimary) return
    this.#held = { ...held(e, e.detail), pen: penOf(e) }
    if (e.button !== 0 || !(e.target instanceof Element)) return
    const touch = e.pointerType === 'touch'
    this.#drawn = e.target.closest('svg.canvas, canvas') !== null
    // A text that says so is selected, wherever it is. Only what is selected already goes along with what the app drags.
    if (!touch && getComputedStyle(e.target).userSelect === 'text' && !this.#page.isChosen(e.clientX, e.clientY)) return
    const across: Element[] = [], down: Element[] = []
    for (const at of around(e.target, dom.root)) {
      const own = dom.specOf(at), grip = own?.uid && dom.at.get(own.uid) === at ? gripOf(own.node) : null
      if (!grip || grip.mouse && touch) { if (touch) { if (over(at, true)) across.push(at); if (over(at, false)) down.push(at) } continue }
      // What scrolls between the finger and what it would drag comes first. Of what goes any way nobody can tell which of the two is meant.
      if (!grip.rests && grip.axis === 'Any' && across.length + down.length) return
      const within = grip.rests ? [] : grip.axis === 'Horizontal' ? across : down
      if (own!.node!.props.disabled) return
      const box = at.getBoundingClientRect(), way = wayOf(grip), belts: Belt[] = []
      const outer = [...around(at.parentElement, dom.root)]
      if (grip.scrolls) for (const side of [false, true]) {
        const view = side && grip.axis === 'Vertical' ? undefined : outer.find(v => over(v, side))
        if (view) belts.push({ view, across: side, from: side ? view.scrollLeft : view.scrollTop })
      }
      const p: Pan = this.#pan = {
        uid: own!.uid!, id: e.pointerId, grip, touch, x: e.clientX, y: e.clientY, left: box.left, top: box.top, at: [e.clientX, e.clientY], track: new Track(e.clientX, e.clientY, e.timeStamp), on: false, belts, carried: false,
        since: e.timeStamp, waits: 0, within, asks: within.length > 0 || touch && !grip.rests && way !== 'Any' && outer.some(v => v.classList.contains('scroll') && /auto|scroll/.test(way === 'Horizontal' ? getComputedStyle(v).overflowY : getComputedStyle(v).overflowX)),
        lifted: false, went: false, beyond: null, cursor: getComputedStyle(e.target).cursor, frame: 0, then: 0,
      }
      if (touch && grip.rests) p.waits = setTimeout(() => this.#lift(p), RESTS)
      else if (!p.asks && grip.threshold <= 0 && grip.axis === 'Any') this.#start(p)
      return
    }
  }

  /** Whether it is about something that is dragged, and about nothing else. */
  move(e: PointerEvent): boolean {
    const p = this.#pan
    if (!p || p.id !== e.pointerId) return false
    this.#held = { ...held(e), pen: penOf(e) }
    const dx = e.clientX - p.x, dy = e.clientY - p.y, far = Math.max(Math.abs(dx), Math.abs(dy))
    if (p.waits) {
      // The moment it went away, and not the one of the last of all that came at once.
      const went = [...e.getCoalescedEvents?.() ?? [], e].find(x => Math.max(Math.abs(x.clientX - p.x), Math.abs(x.clientY - p.y)) >= TELLS)
      if (!went) return false
      if (!this.#rested(p, went)) { this.#drop(); return false }
    }
    if (p.asks) {
      if (far < TELLS) return false
      // It goes the other way: that scrolls, and this was never touched.
      if ((wayOf(p.grip) === 'Horizontal') !== (Math.abs(dx) >= Math.abs(dy))) { this.#drop(); return false }
      // What is under the finger has somewhere to go that way. At its end the finger drags what is around it, as a sheet is pulled down by its content.
      const flat = wayOf(p.grip) === 'Horizontal'
      if (p.within.some(v => goesOn(v, flat, flat ? dx : dy))) { this.#drop(); return false }
      p.asks = false
      if (p.grip.threshold <= 0 && p.grip.axis === 'Any') this.#start(p)
    }
    if (p.lifted && far >= TELLS) p.went = true
    p.track.go(e.clientX, e.clientY, e.timeStamp)
    if (!p.on) {
      const { axis, threshold } = p.lifted ? { axis: 'Any', threshold: 0 } as const : p.grip, [x, y] = [Math.abs(dx), Math.abs(dy)]
      if (!(axis === 'Any' ? Math.hypot(dx, dy) >= threshold : axis === 'Horizontal' ? x >= threshold && x > y : y >= threshold && y > x)) return true
      this.#start(p, [e.clientX, e.clientY])
      if (this.#pan !== p) return true
    }
    // A pen goes on between two frames, and a line that is drawn has all of it.
    const all = this.#held.pen && !p.carried ? e.getCoalescedEvents?.() ?? [] : []
    for (const one of all.length > 1 ? all : [e]) {
      p.at = [one.clientX, one.clientY]
      this.#held = { ...held(e), pen: penOf(one) }
      this.#tell(p, 'Move')
      if (this.#pan !== p) return true
    }
    this.#roll(p)
    return true
  }

  /** Whether something was dragged: then it is no press. */
  up(e: PointerEvent, cancelled: boolean): boolean {
    const p = this.#pan
    if (!p || p.id !== e.pointerId) return false
    this.#held = { ...held(e), pen: penOf(e) }
    if (p.waits && !cancelled) this.#rested(p, e)
    if (p.asks && !cancelled) { p.asks = false; if (p.grip.threshold <= 0 && p.grip.axis === 'Any') this.#start(p) }
    const did = p.on, back = p.lifted && !p.went
    if (did) {
      p.track.rest(e.timeStamp)
      if (!cancelled) p.at = [e.clientX, e.clientY]
      if (cancelled || back) p.track.v = [0, 0]
      this.#end(p, cancelled || back ? 'Cancel' : 'End')
    } else this.#drop()
    // Lifted, and put down where it was: that is how one asks for the menu with a finger.
    if (back && !cancelled) this.#page.menu(p.uid, p.x, p.y)
    return did
  }

  /** Takes back a drag that is going on. */
  cancel(): boolean {
    const p = this.#pan
    if (!p?.on) return false
    p.track.v = [0, 0]
    this.#end(p, 'Cancel')
    return true
  }

  /** What was dragged is there no more. */
  lost() { const p = this.#pan; if (p?.on) { this.#letGo(); this.grip = null } }

  #drop() {
    const p = this.#pan
    this.#pan = null
    if (!p) return
    clearTimeout(p.waits)
    cancelAnimationFrame(p.frame)
  }
  #letGo() {
    this.#drop()
    const root = this.#page.dom.root
    root.style.removeProperty('cursor')
    root.toggleAttribute('data-drags', false)
  }
  #end(p: Pan, phase: Phase) {
    this.#letGo()
    this.#tell(p, phase)
    this.grip = null
    this.#page.poke()
  }
  /** Whether the finger had rested by `e`. On a page that is busy what it did next may be heard before the clock. */
  #rested(p: Pan, e: Event): boolean {
    if (e.timeStamp - p.since < RESTS) return false
    this.#lift(p)
    return this.#pan === p
  }
  #lift(p: Pan) {
    if (this.#pan !== p) return
    clearTimeout(p.waits)
    p.waits = 0
    p.lifted = true
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(8)
    this.#start(p)
  }
  /** `at`: how far it went until it was one, which an app hears with the start, to tell its way. */
  #start(p: Pan, at: [number, number] = [p.x, p.y]) {
    p.on = true
    this.grip = p.uid
    const root = this.#page.dom.root
    try { root.setPointerCapture(p.id) } catch { /* It is up already. */ }
    // The pointer is the page's from here on, so its look is too.
    if (p.cursor !== 'auto') root.style.cursor = p.cursor
    root.toggleAttribute('data-drags', true)
    p.at = at
    p.beyond = Beyond.of(this.#page, this.#page.dom.at.get(p.uid))
    this.#tell(p, 'Start')
  }

  /** What the views around it were scrolled counts as movement. */
  #tell(p: Pan, phase: Phase) {
    if (phase === 'Start') p.carried = this.carries.start(p.uid, p.at, [p.x - p.left, p.y - p.top])
    else if (p.carried) { if (phase === 'Move') { this.carries.move(p.at); this.#under(p) } else this.carries.end(p.at, phase === 'End') }
    if (p.carried) return
    let [bx, by] = [0, 0]
    for (const b of p.belts) if (b.view.isConnected) { if (b.across) bx = b.view.scrollLeft - b.from; else by = b.view.scrollTop - b.from }
    const x0 = p.x - p.left, y0 = p.y - p.top, dx = p.at[0] - p.x + bx, dy = p.at[1] - p.y + by
    const all = { x0, y0, move_x: x0 + dx, move_y: y0 + dy, dx, dy, vx: p.track.v[0], vy: p.track.v[1], active_touches: phase === 'End' || phase === 'Cancel' ? 0 : 1 }
    this.#say(p.uid, phase, p.beyond ? p.beyond.take(phase, all, (uid, phase, g) => this.#say(uid, phase, g)) : all)
  }
  #say(uid: bigint, phase: Phase, g: UiCorePanGesture) {
    const { hauls } = this.#page
    if (hauls.drag(uid, phase, g)) return
    this.#page.tell(uid, { is: 'Pan', 0: phase, 1: g }, this.#held)
  }

  /** Near its edge what is under the pointer scrolls, and not what is around the place it came from. */
  #under(p: Pan) {
    const own = [...around(this.#page.dom.at.get(p.uid) ?? null, this.#page.dom.root)]
    p.belts = [false, true].flatMap(across => {
      const view = this.carries.view(across), was = p.belts.find(b => b.across === across)
      return !view ? [] : was?.view === view ? [was] : [{ view, across, from: 0, free: !own.includes(view) }]
    })
  }

  /** Points a millisecond that the view goes on now, negative towards its start. Only the way the drag went, and as far as there is something. */
  #speed(p: Pan, b: Belt): number {
    const f = b.view.getBoundingClientRect(), i = b.across ? 0 : 1, at = p.at[i], began = b.across ? p.x : p.y
    const from = b.across ? f.left : f.top, room = b.across ? f.width : f.height, edge = Math.min(EDGE, room / 4), now = b.across ? b.view.scrollLeft : b.view.scrollTop
    const most = b.across ? b.view.scrollWidth - b.view.clientWidth : b.view.scrollHeight - b.view.clientHeight, above = from + edge - at, below = at - (from + room - edge)
    if (above > 0 && (b.free || at < began) && now > 0) return -Math.min(above / edge, 2) * EDGE_SPEED
    if (below > 0 && (b.free || at > began) && now < most) return Math.min(below / edge, 2) * EDGE_SPEED
    return 0
  }
  #roll(p: Pan) {
    if (p.frame || !p.belts.some(b => this.#speed(p, b))) return
    p.then = performance.now()
    const step = () => {
      p.frame = 0
      if (this.#pan !== p || !p.on) return
      const now = performance.now(), ms = Math.min(now - p.then, 100)
      let went = false
      p.then = now
      for (const b of p.belts) {
        const by = b.view.isConnected ? this.#speed(p, b) * ms : 0
        if (by) { jump(b.view, () => b.view.scrollBy({ [b.across ? 'left' : 'top']: by, behavior: 'instant' })); went = true }
      }
      if (went) { this.#tell(p, 'Move'); if (this.#pan === p) p.frame = requestAnimationFrame(step) }
    }
    p.frame = requestAnimationFrame(step)
  }

  // -- Two fingers -------------------------------------------------------------------

  /** A browser says how far, and neither when the fingers are down nor when they are up. */
  #wheel(e: WheelEvent) {
    const now = e.timeStamp
    let s = this.#swipe
    if (!s) {
      if (e.ctrlKey || !e.deltaX && !e.deltaY) return
      const to = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? this.#takes(e) : null
      const box = to && this.#page.dom.at.get(to.uid!)?.getBoundingClientRect()
      s = this.#swipe = { uid: to?.uid ?? null, box: box ? [e.clientX - box.left, e.clientY - box.top] : [0, 0], at: [0, 0], track: new Track(0, 0, now - 1), timer: 0, last: 0, fades: 0, done: false, rolls: number(to?.node?.props.swipe) === 3 }
      if (s.uid !== null) this.#swiped(s, 'Start')
    }
    clearTimeout(s.timer)
    s.timer = setTimeout(() => this.#rest(), LIFTED)
    if (s.uid === null) return
    e.preventDefault()
    if (s.done) return
    // What runs on after the fingers are up is less with every step, and is not theirs.
    const size = Math.abs(e.deltaX) * (e.deltaMode === 1 ? 16 : 1)
    s.fades = size < s.last ? s.fades + 1 : size > s.last ? 0 : s.fades
    s.last = size
    s.at = [s.at[0] - Math.sign(e.deltaX) * size, s.at[1]]
    s.track.go(...s.at, now)
    this.#swiped(s, 'Move')
    if (!s.rolls && s.fades >= 6) { s.done = true; this.#swiped(s, 'End') }
  }
  #rest() {
    const s = this.#swipe
    this.#swipe = null
    if (s && s.uid !== null && !s.done) this.#swiped(s, 'End')
  }
  #swiped(s: Swipe, phase: Phase) {
    const [x0, y0] = s.box, [dx, dy] = s.at
    this.#held = NOBODY
    this.#say(s.uid!, phase, { x0, y0, move_x: x0 + dx, move_y: y0 + dy, dx, dy, vx: s.track.v[0], vy: s.track.v[1], active_touches: FINGERS })
  }
  /** The innermost one that takes swipes, if nothing before it scrolls that way. To go between pages is the browser's own. */
  #takes(e: WheelEvent): Spec | null {
    for (const at of around(e.target as Element, this.#page.dom.root)) {
      if (over(at, true)) return null
      const s = this.#page.dom.specOf(at), how = number(s?.node?.props.swipe)
      if ((how === 1 || how === 3) && !s!.node!.props.disabled && this.#page.dom.at.get(s!.uid!) === at && this.#page.hauls.room(s!.uid!, -e.deltaX)) return s!
    }
    return null
  }
}