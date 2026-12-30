// `unseen:`, how something looks until it has been in sight for the first time: ui/engine/host/unseen.blood, by the same rules.
// Only here is anything made to look so. What a server wrote is there to be read, also where this never runs.
import type { Dom } from './dom.ts'
import type { Ground } from './ground.ts'
import { calm, comeInTurn } from './moves.ts'
import { boxIn } from './shares.ts'
import { text } from './tree.ts'

export const UNSEEN = 'data-unseen'
/** So far into the window it is seen. */
const COMES_IN = 0.875

/** What scrolls around `e`, in the same popover. */
export function scrollAround(e: Element): HTMLElement | null { const s = e.parentElement?.closest<HTMLElement>('.scroll, [popover]'); return s?.classList.contains('scroll') ? s : null }

/** What scrolls a list that does not do so itself up and down, and how far down in that it begins. */
export function pageOf(e: Element): [HTMLElement, number] | null {
  if (e.classList.contains('scroll')) return null
  let s = scrollAround(e)
  // A shelf that only goes sideways is passed over.
  while (s && (!/auto|scroll/.test(getComputedStyle(s).overflowY) || s.scrollWidth > s.clientWidth && s.scrollHeight <= s.clientHeight)) s = scrollAround(s)
  return s && [s, boxIn(e, s).y]
}

/** Whether it came in sight of all that scrolls around it, or was scrolled past. By where it lies, and not where its class moves it while it waits. */
function inSight(e: Element, comesIn: number): boolean {
  if (!e.checkVisibility()) return false
  for (let s = scrollAround(e); s;) {
    const up = scrollAround(s), part = up ? 1 : comesIn, { x, y, width, height } = boxIn(e, s), top = y - s.scrollTop, left = x - s.scrollLeft
    if (s.scrollHeight > s.clientHeight && top >= s.clientHeight * part && top + height > s.clientHeight) return false
    if (s.scrollWidth > s.clientWidth && left >= s.clientWidth * part && left + width > s.clientWidth) return false
    s = up
  }
  return true
}

/** For `Ui.comes_near`, as `Scene.is_near` has it: in sight of what it scrolls in, or within half of that beside it. What does not scroll always is. */
export function isNear(e: Element): boolean {
  if (!e.checkVisibility()) return false
  const s = scrollAround(e)
  if (!s) return true
  const { x, y, width, height } = boxIn(e, s), top = y - s.scrollTop, left = x - s.scrollLeft, w = s.clientWidth, h = s.clientHeight
  return w > 0 && h > 0 && top <= h * 1.5 && top + height >= h * -0.5 && left <= w * 1.5 && left + width >= w * -0.5
}

const uidOf = (e: Element) => e.getAttribute('data-u') ?? ''
/** The outermost list that `e` is in a row of. */
function listAround(e: Element): Element | null {
  let list: Element | null = null
  for (let row = e.closest('.scroll > [aria-posinset]'); row; row = list!.closest('.scroll > [aria-posinset]')) list = row.parentElement
  return list
}

export class Unseen {
  readonly #dom: Dom
  readonly #waits = new Set<Element>()
  /** What makes a page longer moves what comes after it, and nobody scrolls. */
  readonly #sizes = new ResizeObserver(() => this.look())

  /** What was seen in the rows of a list. A row that is scrolled away is gone, and comes back as another element. */
  readonly #met = new WeakMap<Element, Set<string>>()

  constructor(dom: Dom, { ends }: Ground) {
    this.#dom = dom
    dom.root.addEventListener('scroll', () => this.look(), { capture: true, passive: true, signal: ends })
    dom.root.addEventListener('focusin', e => this.#see([...this.#waits].filter(w => w.contains(e.target as Element))), { signal: ends })
    // On paper there is all of it.
    addEventListener('beforeprint', () => this.#see([...this.#waits]), { signal: ends })
    ends.addEventListener('abort', () => this.#sizes.disconnect())
  }

  /** What came just now waits from here on. What a server wrote and is in sight already does not: it would go and come back. */
  take() {
    if (!this.#dom.fresh.length || calm()) return
    const all = this.#dom.fresh.map(([e]) => e).filter(e => (!this.#dom.taken || !inSight(e, 1)) && !this.#met.get(listAround(e)!)?.has(uidOf(e)))
    for (const e of all) { e.setAttribute(UNSEEN, ''); this.#waits.add(e) }
    for (const s of new Set(all.map(scrollAround))) if (s) for (const x of [s, ...s.children]) this.#sizes.observe(x)
  }
  /** Shows what is in sight by now. */
  look() {
    if (!this.#waits.size) return
    // All is read first, which also has the browser know how they look until then: it plays nothing from a look that it never saw.
    for (const e of this.#waits) if (!e.isConnected) this.#waits.delete(e)
    this.#see([...this.#waits].filter(e => calm() || inSight(e, COMES_IN)))
  }
  #see(all: Element[]) {
    if (!all.length) return
    for (const e of all) {
      e.removeAttribute(UNSEEN)
      this.#waits.delete(e)
      const list = listAround(e), met = list && (this.#met.get(list) ?? new Set())
      if (met) this.#met.set(list, met.add(uidOf(e)))
    }
    if (!this.#waits.size) this.#sizes.disconnect()
    for (const box of new Set(all.map(e => e.parentElement))) {
      const how = box && text(this.#dom.specOf(box)?.node?.props.__in_turn)
      if (how && !calm()) comeInTurn(how, [...box.children].filter(e => all.includes(e)))
    }
  }
}
