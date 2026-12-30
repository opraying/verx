// How far everything is scrolled, for each entry of the browser: whoever comes back to one, or loads it again, finds it as it was.
import type { Dom } from './dom.ts'
import { jump } from './jumps.ts'

/** By node: from the left and from the top. */
export type Tops = Record<string, [number, number]>

/** What comes later than this is no longer waited for, in milliseconds. */
const WAITS = 3000
/** A place in a page is not there before its text, which may come from far. */
const FINDS = 15000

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
      if (!(e.target instanceof Element) || !this.#note(e.target)) return
      clearTimeout(this.#timer)
      this.#timer = window.setTimeout(keep, 150)
    }, { capture: true, passive: true })
    addEventListener('pagehide', keep, { signal })
    // Who scrolls by hand by then wants to be elsewhere.
    for (const kind of ['wheel', 'pointerdown', 'keydown']) addEventListener(kind, () => { this.#wanted = this.#goal = null }, { capture: true, passive: true, signal })
  }

  #note(e: Element): boolean {
    const uid = this.#dom.spec(e)?.uid
    if (!uid || this.#dom.at.get(uid) !== e) return false
    const { scrollLeft: x, scrollTop: y } = e, name = uid.toString(36)
    if (x || y) this.#tops.set(name, [Math.round(x), Math.round(y)]); else this.#tops.delete(name)
    return true
  }

  /** The name of what is to be seen, and how long that is waited for. */
  #goal: { id: string, until: number } | null = null
  goal(id: string) { this.#goal = id ? { id, until: performance.now() + FINDS } : null }
  /** After each frame: once it is there, it is brought to the top. */
  arrive(find: (id: string) => Element | undefined) {
    const g = this.#goal, e = g && find(g.id)
    if (!g) return
    if (performance.now() > g.until) { this.#goal = null; return }
    if (!e?.isConnected) return
    this.#goal = null
    const around = e.closest('.scroll')
    // The browser tells of it with the next frame, and by then the page may be left.
    if (around instanceof HTMLElement) {
      // Chrome 116 goes there smoothly all the same if the style says so, and whatever comes in between ends that on the way.
      around.style.scrollBehavior = 'auto'
      jump(around, () => e.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' }))
      around.style.scrollBehavior = ''
      this.#note(around)
    } else e.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' })
  }

  get tops(): Tops { return Object.fromEntries(this.#tops) }
  /** All that is scrolled, at its beginning. */
  get starts(): Tops { return Object.fromEntries([...this.#tops.keys()].map(name => [name, [0, 0]])) }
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
        this.#note(e)
        if (Math.abs(e.scrollTop - y) > 1 || Math.abs(e.scrollLeft - x) > 1) continue
      }
      delete w.tops[name]
    }
    if (!Object.keys(w.tops).length || performance.now() > w.until) this.#wanted = null
  }
}

function uidOf(name: string): bigint { let n = 0n; for (const c of name) n = n * 36n + BigInt(parseInt(c, 36)); return n }
