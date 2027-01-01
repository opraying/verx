// What can be pulled down past its start with a finger, as `Ui.pulls_down` says: for `Ui.scrolled`, which then hears of a place above the first, and of when it is let go.
// Browsers do not tell of that, or only some, and not when the finger goes up. A mouse or a trackpad pulls nothing here.
import { Axis, stand } from './hauls.ts'
import { calm } from './moves.ts'
import type { Page } from './page.ts'
import { scrollAround } from './unseen.ts'

const HANDLES_PULL = 2048
/** How far it gives at most, and how much of the way of the finger at first. */
const RAIL = { start: 0, low: 0, high: 0, give: 0.55, throws: false, stops: [] }

interface Pulled { uid: bigint, axis: Axis, moved: Map<Element, Animation>, frame: number, last: number }
const all = new Map<Element, Pulled>()
/** How far the top of `e` is pulled down now: so much is its place above 0. */
export const pulledBy = (e: Element): number => all.get(e)?.axis.value ?? 0

export class Pulls {
  readonly #page: Page
  readonly #hear = new WeakSet<Element>()
  constructor(page: Page) { this.#page = page }

  /** After every frame. */
  look(at: Map<bigint, Element>) {
    for (const [uid, e] of at) if (!this.#hear.has(e) && this.#pulls(uid)) { this.#hear.add(e); this.#listen(e as HTMLElement) }
    for (const [e, it] of all) if (this.#page.dom.at.get(it.uid) !== e) this.#end(e, it); else this.#show(e, it)
  }
  #pulls(uid: bigint) { return (Number(this.#page.nodes(uid)[0]?.props.events ?? 0) & HANDLES_PULL) !== 0 }

  #listen(e: HTMLElement) {
    let from: { id: number, x: number, y: number } | null = null, holds = false
    const of = (t: TouchEvent) => [...t.changedTouches].find(x => x.identifier === from?.id)
    e.addEventListener('touchstart', t => {
      if (t.touches.length > 1) { if (!holds) from = null; return }
      const { identifier: id, clientX: x, clientY: y } = t.changedTouches[0]!
      from = { id, x, y }
      holds = false
      // Caught on its way back.
      if (all.has(e)) { this.#grab(e); holds = true }
    }, { passive: true })
    // Only who says so with the first move keeps the browser from scrolling.
    e.addEventListener('touchmove', t => {
      const at = of(t)
      if (!from || !at) return
      const x = at.clientX - from.x, y = at.clientY - from.y
      if (!holds) {
        if (!x && !y) return
        const uid = this.#page.dom.specOf(e)?.uid
        if (y <= Math.abs(x) || !t.cancelable || t.defaultPrevented || !uid || !this.#pulls(uid) || !atTop(t.target as Element, e)) { from = null; return }
        all.set(e, { uid, axis: new Axis(RAIL), moved: new Map(), frame: 0, last: 0 })
        this.#grab(e)
        holds = true
      }
      if (t.cancelable) t.preventDefault()
      const it = all.get(e)
      if (!it) return
      it.axis.drag(y)
      if (it.axis.value < 0) it.axis.value = it.axis.target = 0
      this.#show(e, it)
      this.#tell(e, it)
    }, { passive: false })
    const up = (gone: boolean) => (t: TouchEvent) => {
      if (!from || !of(t)) return
      from = null
      const it = all.get(e)
      if (!holds || !it) return
      holds = false
      if (!gone) this.#page.tell(it.uid, { is: 'Custom', 0: 'let_go', 1: [{ is: 'Num', 0: e.scrollLeft }, { is: 'Num', 0: -it.axis.value }] })
      it.axis.drop(0)
      it.last = performance.now()
      this.#step(e, it)
    }
    e.addEventListener('touchend', up(false))
    e.addEventListener('touchcancel', up(true))
  }
  #grab(e: Element) { const it = all.get(e)!; cancelAnimationFrame(it.frame); it.frame = 0; it.axis.grab() }
  #step(e: Element, it: Pulled) {
    it.frame = 0
    if (this.#page.ground.ends.aborted || all.get(e) !== it) return
    const now = performance.now()
    it.axis.step(now - it.last, calm())
    it.last = now
    if (it.axis.goes) { this.#show(e, it); it.frame = requestAnimationFrame(() => this.#step(e, it)) } else this.#end(e, it)
    this.#tell(e, it)
  }
  #tell(e: Element, it: Pulled) {
    this.#page.hauls.moved()
    this.#page.tell(it.uid, { is: 'Scroll', 0: e.scrollLeft, 1: -it.axis.value })
  }
  /** All that is in it goes along, on top of what the class and others do with it. */
  #show(e: Element, it: Pulled) {
    const frame = { translate: `0 ${it.axis.value}px`, composite: 'add' as const }
    for (const c of e.children) { const was = it.moved.get(c); if (was) (was.effect as KeyframeEffect).setKeyframes([frame, frame]); else it.moved.set(c, stand(c, [frame, frame])) }
    for (const [c, a] of it.moved) if (c.parentElement !== e) { a.cancel(); it.moved.delete(c) }
  }
  #end(e: Element, it: Pulled) { cancelAnimationFrame(it.frame); for (const a of it.moved.values()) a.cancel(); all.delete(e) }
}

/** Whether nothing from where the finger is up to `e` has more above it. */
function atTop(t: Element, e: Element): boolean {
  for (let s: Element | null = t.matches('.scroll') ? t : scrollAround(t); s; s = scrollAround(s)) { if (s.scrollTop > 0) return false; if (s === e) return true }
  return e.scrollTop <= 0
}
