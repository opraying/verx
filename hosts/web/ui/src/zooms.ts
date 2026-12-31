// Two fingers that come together, go apart or turn, and a wheel with Command held down, by the rules of ui/engine/host/pointing.blood. A browser would make the whole page larger with them:
// an app of ours is a window, and what can be made larger in it says so. In somebody else's page that page keeps them, but for what is ours.
import type { Page } from './page.ts'
import { around, over } from './drags.ts'
import { isField } from './layers.ts'

const ZOOM = 256
/** Without a word from the wheel for so long, the fingers are up. */
const LIFTED = 120
/** So far a finger goes before its way can be told. */
const TELLS = 3
type Phase = 'start' | 'move' | 'end' | 'cancel'
type Source = 'pinch' | 'wheel'
/** Safari tells of the fingers on a trackpad so, and of those on the glass besides. */
interface Gesture extends UIEvent { scale: number, rotation: number, clientX: number, clientY: number }
interface Pair { x: number, y: number, far: number, angle: number }

const pairOf = ([a, b]: TouchList): Pair => ({ x: (a!.clientX + b!.clientX) / 2, y: (a!.clientY + b!.clientY) / 2, far: Math.max(1, Math.hypot(b!.clientX - a!.clientX, b!.clientY - a!.clientY)), angle: Math.atan2(b!.clientY - a!.clientY, b!.clientX - a!.clientX) * 180 / Math.PI })
/** The short way round. */
const turned = (by: number) => ((by + 540) % 360 + 360) % 360 - 180

export class Zooms {
  readonly #page: Page
  /** What they began on has them to the end. */
  #who: { uid: bigint, source: Source, x: number, y: number } | null = null
  #timer = 0
  #pair: Pair | null = null
  #last = { scale: 1, rotation: 0 }
  /** Where one finger came down whose way is not known yet. */
  #one: { x: number, y: number, target: Element } | null = null
  /** What the fingers came down on. */
  readonly #on = new Set<EventTarget>()
  /** It is on what does not scroll: the browser gets none of its way. */
  #kept = false

  constructor(page: Page) {
    this.#page = page
    const { root, whole, ends: signal } = page.ground, hard = { passive: false, signal }
    root.addEventListener('wheel', e => this.#wheel(e), hard)
    root.addEventListener('touchstart', e => this.#touch(e), hard)
    root.addEventListener('touchmove', e => this.#move(e), hard)
    for (const kind of ['touchend', 'touchcancel'] as const) root.addEventListener(kind, e => this.#lift(e), { signal })
    for (const kind of ['gesturestart', 'gesturechange', 'gestureend']) root.addEventListener(kind, e => this.#gesture(e as Gesture), hard)
    // What is dragged takes from this what it needs. It says nothing of pinching, so that is not the browser's.
    if (whole) root.style.touchAction = 'pan-x pan-y'
  }

  #begin(source: Source, x: number, y: number, target: Element | null): boolean {
    this.#end('end')
    const s = target && this.#page.dom.spec(target)
    if (!s) return false
    const uid = this.#page.nodes(s.uid!).find(n => Number(n.props.events ?? 0) & ZOOM && !n.props.disabled)?.uid
    if (uid === undefined) return false
    this.#page.drags.cancel()
    this.#who = { uid, source, x, y }
    this.#say('start', 0, 0)
    return true
  }
  #go(x: number, y: number, delta: number, turn = 0) {
    if (!this.#who) return
    this.#who.x = x
    this.#who.y = y
    this.#say('move', delta, turn)
  }
  #end(phase: Phase) {
    clearTimeout(this.#timer)
    if (!this.#who) return
    this.#say(phase, 0, 0)
    this.#who = null
  }
  /** `ZoomGesture.encode` of ui/engine/base. */
  #say(phase: Phase, delta: number, turn: number) {
    const { uid, source, x, y } = this.#who!, at = this.#page.within(uid, x, y)
    if (!at) return
    const all: (string | number)[] = [phase, source, delta, Math.max(0.05, 1 + delta), ...at]
    if (turn && this.#page.way(uid)[0]!.hears & 32768) all.push(turn)
    this.#page.tell(uid, { is: 'Custom', 0: 'zoom', 1: [{ is: 'Str', 0: all.map(v => typeof v === 'number' ? plain(v) : v).join() }] })
  }

  /** Two fingers on a trackpad are a wheel with Control in most browsers. */
  #wheel(e: WheelEvent) {
    const on = this.#who !== null && !this.#pair
    if (!e.ctrlKey && !e.metaKey && !on) return
    const source = e.ctrlKey ? 'pinch' : 'wheel', far = e.deltaY * (e.deltaMode === 1 ? 16 : 1)
    if (!on && !this.#begin(source, e.clientX, e.clientY, e.target as Element)) { if (e.ctrlKey && this.#page.ground.whole) e.preventDefault(); return }
    e.preventDefault()
    const by = this.#who!.source === 'pinch' ? Math.exp(-far / 100) - 1 : -far * 0.005
    if (by) this.#go(e.clientX, e.clientY, Math.min(0.5, Math.max(-0.5, by)))
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => this.#end('end'), LIFTED)
  }

  #gesture(e: Gesture) {
    // The fingers on the glass are told of by themselves.
    const touched = this.#pair !== null
    if (e.type === 'gesturestart') {
      this.#last = { scale: 1, rotation: 0 }
      if (!touched && this.#begin('pinch', e.clientX, e.clientY, e.target as Element) || this.#page.ground.whole) e.preventDefault()
      return
    }
    if (this.#who || this.#page.ground.whole) e.preventDefault()
    if (touched) return
    if (e.type === 'gestureend') { this.#end('end'); return }
    this.#go(e.clientX, e.clientY, e.scale / this.#last.scale - 1, e.rotation - this.#last.rotation)
    this.#last = { scale: e.scale, rotation: e.rotation }
  }

  #touch(e: TouchEvent) {
    const t = e.touches[0]!
    for (const one of e.changedTouches) this.#stay(one.target)
    this.#kept = false
    this.#one = e.touches.length === 1 && e.target instanceof Element ? { x: t.clientX, y: t.clientY, target: e.target } : null
    if (e.touches.length !== 2) { if (this.#pair) this.#stop('end'); return }
    const p = pairOf(e.touches)
    if (!this.#begin('pinch', p.x, p.y, this.#page.under(p.x, p.y))) return
    this.#pair = p
    if (e.cancelable) e.preventDefault()
  }
  /** A finger belongs to what it came down on until it is lifted. If that is drawn anew meanwhile, as the lines of a chart that gets larger, only the old one hears of it, and nothing above. */
  #stay(at: EventTarget) {
    if (this.#on.has(at)) return
    this.#on.add(at)
    const off = new AbortController()
    const hear = (e: Event) => {
      const t = e as TouchEvent, moves = e.type === 'touchmove'
      if (!(at as Node).isConnected) {
        if (moves) { this.#move(t); if (this.#page.drags.on && e.cancelable) e.preventDefault() } else this.#lift(t)
      }
      if (!moves) { off.abort(); this.#on.delete(at) }
    }
    for (const kind of ['touchmove', 'touchend', 'touchcancel']) at.addEventListener(kind, hear, { passive: false, signal: off.signal })
  }
  #move(e: TouchEvent) {
    const was = this.#pair
    if (was && e.touches.length === 2) {
      if (e.cancelable) e.preventDefault()
      const p = this.#pair = pairOf(e.touches)
      this.#go(p.x, p.y, p.far / was.far - 1, turned(p.angle - was.angle))
    } else if (this.#one && this.#page.ground.whole) this.#keep(e, this.#one)
    if (this.#kept && e.cancelable) e.preventDefault()
  }
  #lift(e: TouchEvent) {
    this.#one = null
    if (this.#pair) this.#stop(e.type === 'touchcancel' ? 'cancel' : 'end')
  }
  #stop(phase: Phase) { this.#pair = null; this.#end(phase) }

  /** A finger on what does not scroll would move the whole page about, as Safari does while its keyboard is there. */
  #keep(e: TouchEvent, one: { x: number, y: number, target: Element }) {
    const t = e.touches[0]!, dx = Math.abs(t.clientX - one.x), dy = Math.abs(t.clientY - one.y)
    if (Math.max(dx, dy) < TELLS || !e.cancelable) return
    this.#one = null
    // The caret is moved in the field one writes in, and who made the page larger by other means has to get about.
    if (one.target instanceof HTMLInputElement && one.target.type === 'range' || isField(one.target) && one.target.matches(':focus') || (visualViewport?.scale ?? 1) > 1.01) return
    for (const at of around(one.target, this.#page.dom.root)) if (over(at, dx > dy)) return
    this.#kept = true
  }
}

/** As an app reads numbers: without an exponent. */
const plain = (n: number) => String(Number(n.toFixed(6)))
