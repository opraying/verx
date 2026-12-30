// What the style sheet cannot do by itself: things that go stay until they are gone, and things that get another place glide there.
// How long and in what way is always what their classes say; the browser plays it. The rules are those of ui/engine/host/scene.blood.
import { focusIn, type Ground } from './ground.ts'
import type { Spec } from './element.ts'
import { anchorOf } from './moors.ts'
import { Shares, times } from './shares.ts'
import type { Style } from './style.ts'
import type { Node } from './tree.ts'
import { text } from './tree.ts'
import { eased, Glides, type Going, going, later, type Leg, moments, resumes, turned } from './ways.ts'

export type Box = { x: number, y: number, width: number, height: number }
type Way = { e: Element, was: Box, now: Box, pace: Pace, grows: boolean }
/** A box on its way to another size: its own animation, those that keep what is in it as it is to be, and where it goes. */
type Sizing = { plays: Animation, pins: Animation[], legs: Leg[], to: Box, pace: Pace, /** The class says so of place and size. */ styled: boolean }
/** A box that is to be as large as `now`, and what it lacks of that on the way. */
type Size = { e: HTMLElement, now: Box, pace: Pace, legs: Leg[], styled: boolean }
export type Pace = { duration: number, delay: number, easing: string }

const LEAVING = 'data-leaving'
/** For somebody who wants less motion these do not move; colors and what fades do. */
const PLACES = new Set(['left', 'top', 'right', 'bottom']), SIZES = new Set(['width', 'height'])
const WAYS = new Set(['transform', 'translate', 'scale', 'rotate', 'left', 'top', 'right', 'bottom', 'width', 'height'])
/** The same of what is painted: the places in a gradient and a mask, and what is cut off. */
const strays = (a: string) => WAYS.has(a) || a === 'clip-path' || /^--tw-(gradient|mask)-.*(position|angle)$/.test(a)
/** Popovers that say nothing about how they go. */
const FADE = 120
/** What only slides in or out fades for so long for somebody who wants less motion: `CALM_FADE` in ui/engine/host/marking.blood. */
const CALM_FADE = 200

/** The picture of something that flies: see shares.ts. */
export const FLIGHT = 'data-flight'

/** Such elements are no longer declared, or never were. */
export const isLeaving = (e: Element) => e.hasAttribute(LEAVING) || e.hasAttribute(FLIGHT)
const less = matchMedia('(prefers-reduced-motion: reduce)')
export const calm = () => less.matches

/** In its parent, without what a transform does to it: where it is going to be, not where it is on its way. */
function boxOf(e: Element): Box {
  if (e instanceof HTMLElement) return { x: e.offsetLeft, y: e.offsetTop, width: e.offsetWidth, height: e.offsetHeight }
  const r = e.getBoundingClientRect(), up = e.parentElement!, p = up.getBoundingClientRect()
  return { x: r.x - p.x - up.clientLeft + up.scrollLeft, y: r.y - p.y - up.clientTop + up.scrollTop, width: r.width, height: r.height }
}

/** Commas of a function are none of the list. */
const lists = new Map<string, string[]>()
/** An app says a few of these, and each of many elements. */
function list(css: string): string[] {
  let all = lists.get(css)
  if (!all) { if (lists.size > 500) lists.clear(); lists.set(css, all = css.split(/,\s*(?![^()]*\))/)) }
  return all
}
const ms = (css: string) => parseFloat(css) * (css.endsWith('ms') ? 1 : 1000)
/** How the class of an element moves one of these properties. */
export function paceOf(e: Element, what: string[]): Pace | null {
  const s = getComputedStyle(e), i = list(s.transitionProperty).findIndex(p => what.includes(p))
  if (i < 0) return null
  const [duration, delay, easing] = [list(s.transitionDuration), list(s.transitionDelay), list(s.transitionTimingFunction)]
  const pace = { duration: ms(duration[i % duration.length]!), delay: ms(delay[i % delay.length]!), easing: easing[i % easing.length]! }
  return pace.duration > 0 ? pace : null
}

const placePace = (e: Element) => paceOf(e, ['left', 'top'])
/** As the design lets things settle that `e` is in. */
export function settle(e: Element): Pace {
  const s = getComputedStyle(e)
  return { duration: parseFloat(s.getPropertyValue('--moves-settle')) || 200, delay: 0, easing: s.getPropertyValue('--moves-settle-ease').trim() || 'ease-out' }
}

/** The last of them does not wait longer than this for its turn. */
const LONGEST_TURN = 500
type Turns = { pace: 'step' | 'after' | 'together', gap: number, begins: string, leaves: string | null }
/** What a box says of turns: ui/engine/host/turns.blood writes it, and says what it means. Null for what is not known here: then nobody waits. */
function readTurns(how: string): Turns | null {
  if (how === 'together' || how === 'together leaves') return { pace: 'together', gap: 0, begins: 'first', leaves: how === 'together' ? null : 'first' }
  const [, after, gap, begins, leaves] = /^(after )?(-?\d[\d.e+-]*) (first|last|middle)(?: (first|last|middle))?$/.exec(how) ?? []
  if (!begins || !Number.isFinite(Number(gap))) return null
  return { pace: after ? 'after' : 'step', gap: Number(gap), begins, leaves: leaves ?? null }
}

/** How long each waits, in their order. `long` is how long they take. */
function waitsOf({ pace, gap }: Turns, begins: string, long: number[]): number[] {
  if (pace === 'together') { const most = Math.max(0, ...long); return long.map(l => most - l) }
  const last = long.length - 1
  const ranks = long.map((_, i) => begins === 'last' ? last - i : begins === 'middle' ? Math.floor(Math.abs(i - last / 2)) : i)
  if (pace === 'step') { const each = Math.min(Math.max(gap, 0), LONGEST_TURN / Math.max(1, ...ranks)); return ranks.map(r => r * each) }
  // Those of one rank go together, and the next ones wait for the longest of them. However much they overlap, none begins before the one it comes after.
  const longest: number[] = []
  ranks.forEach((r, i) => { longest[r] = Math.max(longest[r] ?? 0, long[i]!) })
  let at = 0
  const starts = longest.map(l => { const start = at; at = Math.max(at, at + l + gap); return start })
  return ranks.map(r => starts[r]!)
}

/** What the browser has begun of what the classes say, each with the delay of its own. */
const playing = (e: Element) => e.getAnimations().filter(a => a instanceof CSSTransition)
function takeTurns(turns: Turns, begins: string, all: Animation[][]) {
  const some = all.filter(plays => plays.length)
  const waits = waitsOf(turns, begins, some.map(plays => Math.max(...plays.map(a => Number(a.effect?.getComputedTiming().endTime ?? 0)))))
  // One that is under way began with the page that the server wrote, before the app was there. Held back now it would go out of sight and come once more.
  some.forEach((plays, i) => { if (waits[i]) for (const a of plays) if (!(Number(a.currentTime) > 0)) a.effect?.updateTiming({ delay: (a.effect.getTiming().delay ?? 0) + waits[i]! }) })
}

/** These are seen just now, side by side in `box`: they come in their turn, if that says so. */
export function comeInTurn(how: string, who: Element[]) { const turns = readTurns(how); if (turns) takeTurns(turns, turns.begins, who.map(playing)) }

export class Moves {
  readonly #shares: Shares
  #resized = false
  /** All that was there before, for somebody who wants less motion. */
  #had: Set<bigint> | null = null
  readonly #boxes = new Map<Element, Box>()
  /** What the marks lay on. */
  readonly #anchors = new Map<Element, string>()
  /** What goes now, and what in it plays. */
  #going: { e: HTMLElement, who: HTMLElement[], fades: boolean, into: string }[] = []
  /** Everything moves together, as a node asked for. */
  #all: Pace | null = null
  /** The boxes that are on their way to another size. */
  readonly #sizes = new Map<Element, Sizing>()
  readonly #states = new Map<bigint, string>()
  /** Boxes that say in what order things come and go in them, who appears there, and all that was in them. */
  #turns: { turns: Turns, who: bigint[], were: Element[] }[] = []
  /** Pages that appear and come out of a box, by the name of that. */
  #opens: { uid: bigint, name: string }[] = []
  /** What boxes lead to. */
  readonly #gates = new Map<string, bigint>()
  #width = 0
  #height = 0
  readonly #root: HTMLElement
  /** The last thing the user did was a key. */
  readonly #keyed: () => boolean
  readonly #style: Style
  /** What was in the hand. */
  readonly #held = new Set<Element>()
  readonly #glides = new Glides()
  readonly #tree: Ground['tree']
  /** What the style sheet moved as the page changed. */
  #went: Going[] = []
  /** What is on its way out, by node, and whether it goes back into a box. */
  readonly #left = new Map<bigint, { e: HTMLElement, into: boolean, up: bigint | undefined, id: string }>()
  /** What each node is in, now and in the frame before. */
  #ups = new Map<bigint, bigint>()
  #were = new Map<bigint, bigint>()
  /** Something that was in a node is gone. */
  readonly #gone: (up: bigint | undefined, id: string) => void

  constructor({ root, tree }: Ground, keyed: () => boolean, style: Style, gone: (up: bigint | undefined, id: string) => void) {
    this.#gone = gone
    this.#style = style
    this.#tree = tree
    this.#shares = new Shares(root, style)
    this.#root = root
    this.#keyed = keyed
    // The browser starts these by itself. They are at their end at once.
    tree.addEventListener('transitionrun', e => {
      if ((e as TransitionEvent).propertyName === 'translate' && e.target instanceof Element) this.#glides.yields(e.target)
      // Of what goes, `#calmly` sees to it.
      if (!calm() || !(e.target instanceof Element) || e.target.hasAttribute(LEAVING) || !strays((e as TransitionEvent).propertyName)) return
      for (const a of e.target.getAnimations()) if (a instanceof CSSTransition && a.transitionProperty === (e as TransitionEvent).propertyName) a.finish()
    })
  }

  /** Before the document changes: where everything is that may move or go. */
  before(tree: Node, at: Map<bigint, Element>, specs: (e: Element) => Spec | undefined) {
    this.#boxes.clear()
    this.#anchors.clear()
    this.#held.clear()
    this.#all = null
    this.#turns = []
    this.#opens = []
    this.#gates.clear()
    this.#had = calm() ? new Set(at.keys()) : null
    const here = new Set<bigint>()
    this.#were = this.#ups
    this.#ups = new Map()
    const walk = (n: Node, up?: bigint) => {
      here.add(n.uid)
      if (n.uid && up) this.#ups.set(n.uid, up)
      if (n.props.__zoom_to) this.#gates.set(text(n.props.__zoom_to), n.uid)
      if (n.props.__zoom_from && !at.has(n.uid)) this.#opens.push({ uid: n.uid, name: text(n.props.__zoom_from) })
      const said = n.props.animate_layout
      if (said !== undefined) {
        const [, time, state] = /^([^:]*):([^]*)$/.exec(text(said)) ?? ['', '', '']
        const was = this.#states.get(n.uid)
        if (was !== undefined && was !== state) this.#all = time ? { duration: Number(time), delay: 0, easing: 'ease-out' } : settle(at.get(n.uid) ?? this.#root)
        this.#states.set(n.uid, state!)
      }
      const turns = n.props.__in_turn === undefined || calm() ? null : readTurns(text(n.props.__in_turn))
      if (turns) this.#turns.push({ turns, who: n.kids.map(k => k.uid).filter(uid => !at.has(uid)), were: turns.leaves ? [...at.get(n.uid)?.children ?? []] : [] })
      for (const k of n.kids) walk(k, n.uid || up)
    }
    walk(tree)
    for (const uid of this.#states.keys()) if (!here.has(uid)) this.#states.delete(uid)
    // The window has another size: all is where it belongs at once.
    const { clientWidth, clientHeight } = this.#root
    const resized = clientWidth !== this.#width || clientHeight !== this.#height
    this.#width = clientWidth
    this.#height = clientHeight
    if (resized || calm()) this.#all = null
    this.#resized = resized
    this.#went = resized || calm() ? [] : going(this.#tree)
    this.#shares.before()
    for (const [uid, e] of at) {
      const s = specs(e)
      if (!resized && !calm() && text(s?.node?.props.carried).startsWith('at ')) this.#held.add(e)
      if (!here.has(uid) && (s?.leaves || s?.over || s?.node?.kind === 'popover') || this.#all || this.#held.has(e) || s?.glides && !resized && !calm()) {
        this.#boxes.set(e, boxOf(e))
        if (e instanceof HTMLElement && s?.node?.props.marks !== undefined && e.style.visibility !== 'hidden') this.#anchors.set(e, anchorOf(s))
      }
    }
  }
  /** Whether an element that is declared no longer stays for its way out. It is out of the layout, and nobody reaches it. */
  leave(e: Element, s: Spec | undefined): boolean {
    const box = this.#boxes.get(e)
    if (!s || !box || !(e instanceof HTMLElement)) return false
    const popover = s.node?.kind === 'popover', who: HTMLElement[] = []
    // What covers something else is taken away by its outermost node, while the look is that of a panel in it.
    const panels = (all: Spec[], within: Element) => {
      for (const k of all) {
        if (!k.uid || k.node?.kind === 'popover') continue
        const x = within.querySelector<HTMLElement>(`:scope > [data-u="${k.uid.toString(36)}"]`)
        if (!x) continue
        if (k.leaves) who.push(x); else panels(k.kids, x)
      }
    }
    if (s.leaves) who.push(e)
    if (popover || s.over) panels(s.kids, e)
    if (!who.length && !popover) return false
    const focus = focusIn(this.#root)
    e.setAttribute(LEAVING, '')
    if (focus instanceof HTMLElement && e.contains(focus)) focus.blur()
    e.inert = true
    if (popover || !['absolute', 'fixed'].includes(getComputedStyle(e).position)) {
      for (const [k, v] of Object.entries({ position: popover ? 'fixed' : 'absolute', 'position-area': 'none', 'position-try-fallbacks': 'none', inset: 'auto', left: box.x + 'px', top: box.y + 'px', width: box.width + 'px', height: box.height + 'px', margin: '0', 'box-sizing': 'border-box' })) e.style.setProperty(k, v)
    }
    for (const x of who) x.setAttribute(LEAVING, '')
    this.#left.set(s.uid!, { e, into: !!s.node?.props.__zoom_from, up: this.#were.get(s.uid!), id: text(s.node?.props.id) })
    this.#going.push({ e, who, fades: popover && !who.length, into: text(s.node?.props.__zoom_from) })
    return true
  }

  /** The document is as it is to be: from here the browser plays. */
  after(at: Map<bigint, Element>, specs: (e: Element) => Spec | undefined, taken: boolean) {
    const back = this.#resume(at)
    if (this.#went.length) turned(this.#went)
    // What a server wrote has begun without us, and nothing of it comes just now.
    if (!taken) for (const { turns, who, were } of this.#turns) {
      takeTurns(turns, turns.begins, who.flatMap(uid => at.get(uid) ?? []).map(playing))
      // Those that go are still among what was there, in its order.
      if (turns.leaves) takeTurns(turns, turns.leaves, were.flatMap(e => this.#going.find(g => g.e === e) ?? []).map(g => g.who.flatMap(playing)))
    }
    if (this.#had) for (const [uid, e] of at) if (!this.#had.has(uid)) this.#calmly(e, false)
    this.#glide(at, specs, this.#shares.after(at, specs, this.#resized))
    for (const { uid, name } of this.#opens) { const e = at.get(uid); if (e instanceof HTMLElement) this.#zoom(e, name, at, false, back.get(uid)); back.get(uid)?.remove() }
    const going = this.#going
    this.#going = []
    for (const { e, who, fades, into } of going) {
      const zooms = into ? this.#zoom(e, into, at, true) : null
      const plays: Animation[] = fades ? [e.animate({ opacity: 0 }, { duration: FADE, easing: 'ease-out', fill: 'forwards' })] : who.flatMap(x => this.#had ? this.#calmly(x, true) : playing(x))
      if (zooms) plays.push(zooms)
      // One that has nothing to play is gone at once.
      const gone = () => { e.remove(); for (const [uid, l] of this.#left) if (l.e === e) { this.#left.delete(uid); this.#gone(l.up, l.id) } }
      if (!plays.length) gone()
      else void Promise.allSettled(plays.map(a => a.finished)).then(gone)
    }
  }

  /** What comes again before it was gone goes on from where it is seen. Those that come out of a box do so in `#zoom`: they are given back. */
  #resume(at: Map<bigint, Element>): Map<bigint, HTMLElement> {
    const back = new Map<bigint, HTMLElement>()
    for (const [uid, { e, into }] of this.#left) {
      const now = at.get(uid)
      // One that goes only now makes room for another thing in its place.
      if (!(now instanceof HTMLElement) || now === e || this.#going.some(g => g.e === e)) continue
      this.#left.delete(uid)
      if (into) { back.set(uid, e); continue }
      resumes(e, now, this.#went)
      e.remove()
    }
    return back
  }

  /** One that comes is where it belongs, and one that goes stays where it was. If only that would have shown it, it fades. What plays then. */
  #calmly(e: Element, goes: boolean): Animation[] {
    const all = playing(e), ways = all.filter(a => strays((a as CSSTransition).transitionProperty)), rest = all.filter(a => !ways.includes(a))
    if (!ways.length) return rest
    for (const a of ways) if (goes) { a.pause(); a.currentTime = 0 } else a.finish()
    if (rest.some(a => (a as CSSTransition).transitionProperty === 'opacity')) return rest
    return [...rest, e.animate(goes ? { opacity: 0 } : { opacity: ['0', getComputedStyle(e).opacity] }, { duration: CALM_FADE, easing: 'ease-out', fill: goes ? 'forwards' : 'none' })]
  }

  /** A page comes out of the box that leads to it, and goes back into it: as wide as that, with its corners. The rest is as its class says, and all of it where that box cannot be seen: ui/engine/host/zoom.blood. */
  #zoom(e: HTMLElement, name: string, at: Map<bigint, Element>, back: boolean, was?: HTMLElement): Animation | null {
    const gate = at.get(this.#gates.get(name) ?? -1n), up = e.parentElement
    if (!gate?.isConnected || !up || e.contains(gate) || calm() || this.#resized) return null
    const box = gate.getBoundingClientRect(), around = up.getBoundingClientRect(), pace = paceOf(e, ['transform', 'translate', 'scale', 'all'])
    if (!pace || !box.width || !e.offsetWidth || box.bottom <= around.y || box.y >= around.bottom || box.right <= around.x || box.x >= around.right) return null
    for (const a of e.getAnimations()) if (a instanceof CSSTransition && ['transform', 'translate', 'scale', 'border-radius'].some(p => a.transitionProperty.startsWith(p) || a.transitionProperty.endsWith('-radius'))) a.cancel()
    const part = box.width / e.offsetWidth, small: Keyframe = { transformOrigin: '0 0', scale: String(part), translate: `${box.x - around.x - e.offsetLeft}px ${box.y - around.y - e.offsetTop}px`, borderRadius: times(getComputedStyle(gate).borderRadius, 1 / part) }
    // It was still on its way back into the box.
    if (was) { const s = getComputedStyle(was); Object.assign(small, { scale: s.scale, translate: s.translate, borderRadius: s.borderRadius }) }
    if (!back) return e.animate([small, { transformOrigin: '0 0', scale: '1', translate: '0px 0px' }], { ...pace, fill: 'backwards' })
    // From where it is seen now, which may be on its way here.
    e.style.transformOrigin = '0 0'
    return e.animate([small], { ...pace, fill: 'forwards' })
  }

  #glide(at: Map<bigint, Element>, specs: (e: Element) => Spec | undefined, flown: Set<Element>) {
    const all = this.#all, moved: Way[] = [], paused = new Map<Element, Sizing>()
    // Boxes on their way have the size of the moment: without it for as long as it takes to look where all is going to be.
    for (const [e, s] of this.#sizes) { const t = Number(s.plays.currentTime ?? 0); paused.set(e, { ...s, legs: s.legs.map(l => later(l, t)).filter(l => l.ms > 0) }); for (const a of [s.plays, ...s.pins]) a.cancel() }
    this.#sizes.clear()
    // What is let go glides home from the hand, and not as the style sheet has it, which knows no speed.
    for (const e of this.#held) for (const a of e.getAnimations()) if (a instanceof CSSTransition && WAYS.has(a.transitionProperty)) a.cancel()
    // What the style sheet would send elsewhere and make larger at once is laid out in each frame, and forgets how fast it was when it is turned round.
    const both = this.#resized || calm() ? [] : [...this.#boxes.keys()].filter(e => this.#sized(e, paused.get(e)?.styled ?? false))
    // First everything is read and then everything is started, so the page is laid out only once more, for where things begin.
    const come: { e: Element, now: Box }[] = [], placed: Element[] = []
    for (const e of at.values()) {
      const was = this.#boxes.get(e), s = specs(e), hand = text(s?.node?.props.carried)
      // In the hand it is where that is, at once.
      if (hand.startsWith('at ')) { this.#glides.stop(e); continue }
      if (flown.has(e) || !e.isConnected || s?.node?.kind === 'popover') continue
      if (!was) { if (all) come.push({ e, now: boxOf(e) }); continue }
      const now = boxOf(e)
      if (this.#held.has(e)) {
        const [how, vx, vy] = hand.split(' '), fast: [number, number] = how === 'flung' ? [Number(vx) * 1000, Number(vy) * 1000] : [0, 0]
        const goes = this.#style.thrown(s!.place!, text(s!.node!.props.class), [was.x - now.x, was.y - now.y], fast)
        if (goes) this.#glides.thrown(e, goes.way, goes.ms)
        const pace = placePace(e)
        if (pace) moved.push({ e, was: { ...was, x: now.x, y: now.y }, now, pace, grows: true })
        continue
      }
      const { position } = getComputedStyle(e), loose = position === 'absolute' || position === 'fixed'
      if (s?.node?.props.marks !== undefined) {
        // Browsers do not play it when a box lies on something else. One the arrows sent is there at once, as nobody waits for it.
        const pace = placePace(e), from = this.#anchors.get(e)
        if (pace && from && from !== anchorOf(s) && !this.#keyed()) moved.push({ e, was, now, pace, grows: true })
        continue
      }
      // A place that is written down moves by the style sheet, if that is not to be had better.
      const how = both.includes(e) ? placePace(e) : null
      if (how) { moved.push({ e, was, now, pace: how, grows: true }); continue }
      if (loose && s?.glides && !this.#resized && !calm()) placed.push(e)
      if (loose && (s?.glides || !all)) continue
      const pace = all ?? placePace(e)
      if (pace) moved.push({ e, was, now, pace, grows: all !== null && !loose && e instanceof HTMLElement && s?.text === undefined && !s?.cut && !s?.node?.props.runs })
    }
    this.#place(placed)
    // A box that goes where it went goes on. So does one that gets another size meanwhile without a word of moving: what it still lacks is added to that, as the systems do.
    // And one that is sent elsewhere has both to go: then it stays with what is around it, which glides so too.
    const goes = new Map(moved.map(m => [m.e, m])), sizes: Size[] = [], leg = (was: Box, now: Box, pace: Pace) => eased(was.width - now.width, was.height - now.height, pace)
    const other = (a: Box, b: Box) => Math.abs(a.width - b.width) >= 1 || Math.abs(a.height - b.height) >= 1
    for (const [e, on] of paused) {
      if (!e.isConnected) continue
      const way = goes.get(e), now = way?.now ?? boxOf(e), turns = way?.grows && other(on.to, now)
      sizes.push({ e: e as HTMLElement, now, pace: turns ? way.pace : on.pace, legs: turns ? [...on.legs, leg(on.to, now, way.pace)] : on.legs, styled: on.styled })
    }
    const on = new Set<Element>(sizes.map(s => s.e))
    for (const { e, was, now, pace, grows } of moved) if (grows && !on.has(e) && other(was, now)) sizes.push({ e: e as HTMLElement, now, pace, legs: [leg(was, now, pace)], styled: both.includes(e) })
    this.#grow(sizes)

    // A box that is not as large yet has what is in its middle or at its end elsewhere. So everything goes from where it was seen to where it is in the page as that begins.
    const begins = sizes.length ? new Map([...moved, ...come].map(m => [m.e, boxOf(m.e)])) : null
    const pace = all ?? sizes[0]?.pace
    if (begins && pace) for (const { e, now } of come) { const at = begins.get(e)!; this.#shift(e, now.x - at.x, now.y - at.y, pace) }
    const shifts = new Map<Element, [number, number]>()
    for (const { e, was, now, pace } of moved) {
      const at = begins?.get(e) ?? now
      // Added to what it is doing already, so that one that is sent elsewhere on its way does not jump.
      this.#shift(e, was.x - at.x, was.y - at.y, pace)
      if (Math.abs(was.x - now.x) >= 1 || Math.abs(was.y - now.y) >= 1) shifts.set(e, [was.x - now.x, was.y - now.y])
    }
    // What is on its way out stays where it was seen, though what it lies in moves.
    if (all) for (const { e } of this.#going) {
      const d = shifts.get(e.parentElement!)
      if (!d || e.style.position !== 'absolute') continue
      e.style.left = parseFloat(e.style.left) + d[0] + 'px'
      e.style.top = parseFloat(e.style.top) + d[1] + 'px'
      this.#glides.go(e, -d[0], -d[1], all)
    }
  }
  /** The places are whole points here, so one of them may be no more than that. */
  #shift(e: Element, dx: number, dy: number, pace: Pace) { if (Math.abs(dx) > 1 || Math.abs(dy) > 1) this.#glides.go(e, dx, dy, pace) }
  /** Whether the style sheet has just begun to change place and size of `e`, which nobody else moves. Then it does so no longer. */
  #sized(e: Element, already: boolean): boolean {
    const goes = e.getAnimations().filter((a): a is CSSTransition => a instanceof CSSTransition && (PLACES.has(a.transitionProperty) || SIZES.has(a.transitionProperty)))
    // While we play its size the browser begins nothing of that.
    if (already) { for (const a of goes) a.cancel(); return true }
    if (!goes.some(a => SIZES.has(a.transitionProperty)) || !goes.some(a => PLACES.has(a.transitionProperty)) || !['absolute', 'fixed'].includes(getComputedStyle(e).position) || !this.#glides.alone(e)) return false
    for (const a of goes) a.cancel()
    return true
  }
  /** What the style sheet would move by `left` and `top`, laying out the page in each frame, glides there as everything else does. */
  #place(all: Element[]) {
    // One that gets another size besides is laid out in each frame anyway.
    const some = all.flatMap(e => { const goes = e.getAnimations().filter(a => a instanceof CSSTransition), ways = goes.some(a => SIZES.has(a.transitionProperty)) || !this.#glides.alone(e) ? [] : goes.filter(a => PLACES.has(a.transitionProperty)), pace = ways.length ? placePace(e) : null; return pace ? [{ e, ways, pace }] : [] })
    const was = some.map(({ e }) => e.getBoundingClientRect())
    for (const { ways } of some) for (const a of ways) a.cancel()
    const now = some.map(({ e }) => e.getBoundingClientRect())
    some.forEach(({ e, pace }, i) => this.#glides.go(e, was[i]!.x - now[i]!.x, was[i]!.y - now[i]!.y, pace))
  }

  /** Boxes grow or shrink as in the systems: only the box is seen to. What is around it is where it belongs, for its margin makes up for its size, and what is in it is laid out as it is to be from the
   *  beginning: a word that has room in the end is not broken on the way there. */
  #grow(all: Size[]) {
    const growing = new Set<Element>(all.map(a => a.e))
    // Read first: with the first animation the page is another one.
    const read = all.map(({ e, now, pace, legs, styled }) => {
      const s = getComputedStyle(e), flows = s.position !== 'absolute' && s.position !== 'fixed', border = s.boxSizing === 'border-box'
      // One that has begun nothing yet is played as its pace says it. What is on several ways at once is drawn.
      const ms = Math.max(0, ...legs.map(l => l.ms)), times = legs.length === 1 && legs[0]!.pace ? [0, ms] : moments(ms)
      const way = times.map((t, i): { by: [number, number], [side: string]: string | [number, number] } => { let [w, h] = [0, 0]; if (i + 1 < times.length) for (const l of legs) if (t < l.ms) { const [x, y] = l.at(t); w += x; h += y } return { by: [w, h] } })
      for (const [i, [side, end]] of ([['width', 'marginRight'], ['height', 'marginBottom']] as const).entries()) {
        const min = side === 'height' ? 'minHeight' : 'minWidth', max = side === 'height' ? 'maxHeight' : 'maxWidth', margin = parseFloat(s[end]) || 0
        // With the parts of a pixel, or its last word would have no room.
        const size = border && parseFloat(s[side]) || now[side]
        // The side that stays is held too: what is around it may be smaller for as long.
        const goes = way.some(k => Math.abs(k.by[i]!) >= 1)
        for (const k of way) {
          const by = goes ? Math.max(-size, k.by[i]!) : 0
          k[side] = k[min] = k[max] = size + by + 'px'
          if (flows && goes) k[end] = margin - by + 'px'
        }
      }
      const same: Keyframe = { boxSizing: 'border-box' }
      if (s.display.includes('grid')) for (const k of ['gridTemplateColumns', 'gridTemplateRows'] as const) if (s[k] !== 'none') same[k] = s[k]
      const kids: [Element, Keyframe][] = []
      const lines = new Set<number>()
      let ends = 0
      for (const k of e.children) {
        const c = getComputedStyle(k)
        if (c.position === 'absolute' || c.position === 'fixed' || c.display === 'none' || c.display === 'contents') continue
        if (k instanceof HTMLElement) { lines.add(k.offsetTop); ends = Math.max(ends, k.offsetTop + k.offsetHeight + (parseFloat(c.marginBottom) || 0)) }
        if (growing.has(k) || !c.width.endsWith('px') || !c.height.endsWith('px')) continue
        kids.push([k, { width: c.width, minWidth: c.width, maxWidth: c.width, height: c.height, minHeight: c.height, maxHeight: c.height }])
      }
      if (s.flexWrap === 'wrap') {
        if (lines.size === 1) same.flexWrap = 'nowrap'
        // Its lines fill it in the end, so what it is higher by on the way is not shared out among them.
        else if (e.clientHeight - parseFloat(s.paddingBottom) - ends < 1.5) same.alignContent = 'flex-start'
      }
      return { e, now, pace, legs, styled, ms, way: way.map(({ by, ...k }) => ({ ...k as Keyframe, ...same })), kids }
    })
    for (const { e, now, pace, legs, styled, ms, way, kids } of read) {
      const timing = way.length === 2 && legs[0]?.pace ? { ...legs[0].pace, fill: 'backwards' as const } : { duration: ms }
      const plays = e.animate(way, timing), pins = kids.map(([k, as]) => k.animate([as, as], timing))
      this.#sizes.set(e, { plays, pins, legs, to: now, pace, styled })
      plays.onfinish = () => { if (this.#sizes.get(e)?.plays === plays) this.#sizes.delete(e) }
    }
  }
}
