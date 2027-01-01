// Back to where it begins when a number changes: `Ui.rewinds`, as the tab of a phone that is pressed once more does. By the rules of ui/engine/host/glide.blood.
import { jump } from './jumps.ts'
import { calm } from './moves.ts'
import type { Page } from './page.ts'
import { type Node, text } from './tree.ts'

/** So many screens before the goal the way begins at the latest: the rows between are not even made. */
const FAR = 3

export class Rewinds {
  readonly #page: Page
  #was = new Map<bigint, string>()
  /** Those on their way. */
  readonly #going = new Set<Element>()
  constructor(page: Page) {
    this.#page = page
    const { root } = page.dom, { ends: signal } = page.ground
    root.addEventListener('scroll', e => { if (e.target instanceof Element && e.target.scrollTop <= 0) this.#going.delete(e.target) }, { capture: true, passive: true, signal })
    // Who takes hold of it goes where they like. Chrome would go on under a wheel.
    for (const kind of ['wheel', 'pointerdown', 'keydown']) root.addEventListener(kind, e => { for (const x of this.#going) if (e.target instanceof Element && x.contains(e.target)) { this.#going.delete(x); jump(x, () => x.scrollTo({ top: x.scrollTop, behavior: 'instant' })) } }, { capture: true, passive: true, signal })
  }

  /** After every frame. `named` finds a node by its `Ui.id`. */
  look(tree: Node, named: (id: string) => bigint | undefined) {
    const now = new Map<bigint, string>(), turned: string[] = []
    const walk = (n: Node) => {
      const all = text(n.props.__rewinds)
      if (all) {
        const at = all.indexOf(' '), turns = all.slice(0, at), was = this.#was.get(n.uid)
        now.set(n.uid, turns)
        // Only the number counts: the name is another one when another place is shown.
        if (at > 0 && was !== undefined && was !== turns) turned.push(all.slice(at + 1))
      }
      n.kids.forEach(walk)
    }
    walk(tree)
    this.#was = now
    for (const e of this.#going) if (!e.isConnected) this.#going.delete(e)
    for (const name of turned) {
      const uid = named(name), within = uid === undefined ? undefined : this.#page.dom.at.get(uid), e = within && reelIn(within, within.clientWidth)
      if (!e || e.scrollTop <= 0) continue
      const near = FAR * e.clientHeight
      if (!calm() && e.scrollTop > near) jump(e, () => e.scrollTo({ top: near, behavior: 'instant' }))
      this.#go(e)
    }
  }
  /** The app scrolled `e`. A list does so to keep in place what it has measured, and in a browser that ends the way: it goes on. */
  went(e: Element, glides: boolean) {
    if (!this.#going.has(e)) return
    if (glides) this.#going.delete(e)
    // With the next frame: Firefox forgets a smooth way that begins right after a jump.
    else requestAnimationFrame(() => { if (this.#going.has(e)) this.#go(e) })
  }
  #go(e: Element) {
    this.#going.add(e)
    jump(e, () => e.scrollTo({ top: 0, behavior: calm() ? 'instant' : 'smooth' }))
    if (e.scrollTop <= 0) this.#going.delete(e)
  }
}

/** The first in `e` that scrolls up and down, and is what most of it consists of. */
function reelIn(e: Element, width: number): Element | undefined {
  for (const c of e.children) {
    if (!(c instanceof HTMLElement) || c.popover || !c.offsetWidth || c.offsetWidth < width / 2) continue
    if (c.matches('.scroll') && /auto|scroll/.test(getComputedStyle(c).overflowY)) return c
    const within = reelIn(c, width)
    if (within) return within
  }
}
