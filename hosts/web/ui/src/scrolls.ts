// How far everything is scrolled, for each entry of the browser: whoever comes back to one, or loads it again, finds it as it was.
import type { Dom } from './dom.ts'
import { jump } from './jumps.ts'

/** By node: from the left and from the top. */
export type Tops = Record<string, [number, number]>

/** What comes later than this is no longer waited for, in milliseconds. */
const WAITS = 3000

export class Scrolls {
  readonly #dom: Dom
  #tops = new Map<string, [number, number]>()
  #timer = 0
  /** What is not as far as it was, for what is in it is not there yet. */
  #wanted: { tops: Tops, until: number, not: Set<Element> } | null = null

  /** `keep` writes them into the entry. */
  constructor(dom: Dom, signal: AbortSignal, keep: () => void) {
    this.#dom = dom
    dom.root.addEventListener('scroll', e => {
      const uid = dom.spec(e.target)?.uid
      if (!uid || !(e.target instanceof Element) || dom.at.get(uid) !== e.target) return
      const { scrollLeft: x, scrollTop: y } = e.target, name = uid.toString(36)
      if (x || y) this.#tops.set(name, [Math.round(x), Math.round(y)]); else this.#tops.delete(name)
      clearTimeout(this.#timer)
      this.#timer = window.setTimeout(keep, 150)
    }, { capture: true, passive: true })
    addEventListener('pagehide', keep, { signal })
    // Who scrolls by hand by then wants to be elsewhere.
    for (const kind of ['wheel', 'pointerdown', 'keydown']) addEventListener(kind, () => { this.#wanted = this.#goal = null }, { capture: true, passive: true, signal })
  }

  /** The name of what is to be seen, and how long that is waited for. */
  #goal: { id: string, until: number } | null = null
  goal(id: string) { this.#goal = id ? { id, until: performance.now() + WAITS } : null }
  /** After each frame: once it is there, it is brought to the top. */
  arrive(find: (id: string) => Element | undefined) {
    const g = this.#goal, e = g && find(g.id)
    if (!g) return
    if (performance.now() > g.until) { this.#goal = null; return }
    if (!e?.isConnected) return
    this.#goal = null
    const around = e.closest('.scroll')
    if (around) jump(around, () => e.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' }))
    else e.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' })
  }

  get tops(): Tops { return Object.fromEntries(this.#tops) }
  /** Another entry begins: what is still there is as far as it was. */
  leave() { clearTimeout(this.#timer); for (const name of this.#tops.keys()) if (!this.#dom.at.has(uidOf(name))) this.#tops.delete(name) }
  /** What there is now, before the page becomes that of another entry. */
  here(): Set<Element> { return new Set(this.#dom.at.values()) }
  /** What is not at its beginning. */
  moved(): Set<Element> { return new Set([...this.#dom.root.querySelectorAll('.scroll')].filter(e => e.scrollTop || e.scrollLeft)) }
  /** To where it was, but for what is `not` new. */
  back(tops: Tops | undefined, not = new Set<Element>()) {
    clearTimeout(this.#timer)
    this.#wanted = tops ? { tops: { ...tops }, until: performance.now() + WAITS, not } : null
    this.leave()
    this.shown()
  }
  /** After each frame. */
  shown() {
    const w = this.#wanted
    if (!w) return
    for (const [name, [x, y]] of Object.entries(w.tops)) {
      const e = this.#dom.at.get(uidOf(name))
      if (!e) continue
      // One that stays at its end sees to itself.
      if (!w.not.has(e) && !this.#dom.specOf(e)?.node?.props.__tail) {
        jump(e, () => e.scrollTo({ left: x, top: y, behavior: 'instant' }))
        if (Math.abs(e.scrollTop - y) > 1 || Math.abs(e.scrollLeft - x) > 1) continue
      }
      delete w.tops[name]
    }
    if (!Object.keys(w.tops).length || performance.now() > w.until) this.#wanted = null
  }
}

function uidOf(name: string): bigint { let n = 0n; for (const c of name) n = n * 36n + BigInt(parseInt(c, 36)); return n }
