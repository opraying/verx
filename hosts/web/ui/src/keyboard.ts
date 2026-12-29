// The keyboard on the screen, as hosts/apple/ui_uikit/keyboard.blood has it: the window stays as large as it was, more of it is covered at the bottom, and the field that is written in is brought above that.
// Browsers lay it over the page, and Safari moves the page about under it.
import type { Page } from './page.ts'
import { focusIn } from './ground.ts'
import { isField } from './layers.ts'

/** A field with the focus stays this far from the edge of what it scrolls in. */
const AIR = 16
/** Less than this is a bar of the browser. */
const LEAST = 60

export class Keyboard {
  readonly #page: Page
  /** How much of the window it covers; 0 without one. */
  high = 0
  /** The box that has room below its content for as long, and the field it is for. */
  #lifted: { e: Element, room: Animation } | null = null
  #shown: Element | null = null

  constructor(page: Page) {
    this.#page = page
    const seen = visualViewport, { whole, root, ends: signal } = page.ground
    if (!whole || !seen) return
    for (const kind of ['resize', 'scroll']) seen.addEventListener(kind, () => this.#fit(seen), { signal })
    root.addEventListener('focusin', () => { if (this.high) requestAnimationFrame(() => this.#keep()) })
  }

  #fit(seen: VisualViewport) {
    const root = this.#page.dom.root, less = innerHeight - seen.height, high = seen.scale < 1.01 && less > LEAST ? less : 0
    // Wherever the page was moved to, the app is where one looks.
    root.style.top = high && seen.offsetTop > 0 ? seen.offsetTop + 'px' : ''
    if (high === this.high) return
    this.high = high
    if (high) root.style.setProperty('--safe-bottom', high + 'px'); else root.style.removeProperty('--safe-bottom')
    this.#shown = null
    this.#page.poke()
    this.#keep()
  }

  /** Once for a field and a keyboard: afterwards the user may scroll it away. */
  #keep() {
    const root = this.#page.dom.root, field = focusIn(root)
    if (this.high && field && field === this.#shown) return
    this.#lifted?.room.cancel()
    this.#lifted = null
    this.#shown = this.high ? field : null
    const pane = this.high && field && isField(field) ? field.parentElement?.closest('.scroll') : null
    if (!field || !pane || !root.contains(pane)) return
    const free = root.getBoundingClientRect().bottom - this.high, p = pane.getBoundingClientRect(), over = p.bottom - free
    // The room is there also when the field is seen: one can scroll to all that comes after it.
    if (over > 0) this.#lifted = { e: pane, room: pane.animate({ paddingBottom: `${(parseFloat(getComputedStyle(pane).paddingBottom) || 0) + over}px` }, { duration: 0, fill: 'both' }) }
    const f = field.getBoundingClientRect(), top = p.top + AIR, below = f.bottom - (Math.min(p.bottom, free) - AIR)
    // Of one that has no room its beginning is seen.
    const by = f.top < top ? f.top - top : below > 0 ? Math.min(below, f.top - top) : 0
    if (by) pane.scrollBy({ top: by, behavior: 'smooth' })
  }
}
