// Where a browser cannot place one thing by another (CSS anchor positioning as it is now: Safari before 26.2, Chrome before 144, Firefox before 147), this does: popovers beside what they belong to, and
// marks on what is chosen. It reads what element.ts wrote into the style for the browsers that can, so nothing else knows of it.
import type { Spec } from './element.ts'

/** Asked with a word that element.ts writes and that got this name late: Chrome 129 to 143 and Safari 26.0 know the property, call this `span-x-self-end`, and drop a style with a word they do not know, so that the popover lay in
 *  the corner of the window. Those also leave what is beside something partly below the window. Also asked for by tests, which take it away. */
export const placesItself = () => CSS.supports('position-area', 'bottom span-self-x-end')
/** The name of what a popover or a mark lies by, as it was written: a browser that does not know the property says nothing of it. */
export const anchorOf = (s: Spec | undefined) => /(?:^|;)position-anchor:([^;]*)/.exec(s?.attrs.style ?? '')?.[1] ?? ''

const px = (n: number) => `${Math.round(n * 100) / 100}px`
const put = (e: HTMLElement, all: Record<string, string>) => { for (const k in all) if (e.style.getPropertyValue(k) !== all[k]) e.style.setProperty(k, all[k]!) }
/** Half a pixel is lost in `offsetWidth`, and what a transform does is in the other. */
const exact = (whole: number, seen: number) => Math.abs(whole - seen) < 1 ? seen : whole

export class Moors {
  readonly #root: HTMLElement
  readonly #ends: AbortSignal
  #popovers: Array<{ e: HTMLElement, s: Spec }> = []
  #marks: Array<{ e: HTMLElement, s: Spec }> = []
  #frame = 0
  #sizes: ResizeObserver | null = null

  constructor(root: HTMLElement, ends: AbortSignal) { this.#root = root; this.#ends = ends }

  /** After the document changed, and before anybody asks where something is. */
  look(at: Map<bigint, Element>, specs: (e: Element) => Spec | undefined) {
    if (placesItself()) return
    this.#popovers = []
    this.#marks = []
    for (const e of at.values()) {
      if (!(e instanceof HTMLElement) || !e.isConnected) continue
      const s = specs(e)
      if (!s || !anchorOf(s)) continue
      if (s.node?.kind === 'popover') this.#popovers.push({ e, s }); else this.#marks.push({ e, s })
    }
    if (!this.#sizes && this.#popovers.length + this.#marks.length) {
      const again = () => this.#soon()
      // What scrolls may be anywhere, and says so only on the way down. In a page of somebody else it does not say it outside of our part.
      for (const on of [window, this.#root.getRootNode()]) on.addEventListener('scroll', again, { capture: true, passive: true, signal: this.#ends })
      addEventListener('resize', again, { signal: this.#ends })
      this.#sizes = new ResizeObserver(again)
      this.#ends.addEventListener('abort', () => { this.#sizes?.disconnect(); cancelAnimationFrame(this.#frame) })
    }
    this.#sizes?.disconnect()
    for (const { e, s } of [...this.#popovers, ...this.#marks]) { this.#sizes!.observe(e); const to = this.#to(s); if (to) this.#sizes!.observe(to) }
    this.#place()
  }
  /** What one of them lies beside is somewhere else. */
  again() { if (this.#popovers.length) this.#soon() }
  #soon() { cancelAnimationFrame(this.#frame); this.#frame = requestAnimationFrame(() => this.#place()) }
  #place() {
    for (const { e, s } of this.#marks) if (e.isConnected) this.#mark(e, s)
    // One may lie by something in another: the outer ones come first, as in the document.
    for (const { e, s } of this.#popovers) if (e.isConnected && !e.hasAttribute('data-leaving')) this.#popover(e, s)
  }
  #to(s: Spec): HTMLElement | null { const name = anchorOf(s); return this.#root.querySelector<HTMLElement>(`[${name.startsWith('--l') ? 'data-letter' : 'data-u'}="${name.slice(3)}"]`) }

  /** As `position-area` and `flip-block` or `flip-inline` have it: the other side only where it does not fit on the one asked for. */
  #popover(e: HTMLElement, s: Spec) {
    const style = s.attrs.style!, area = /position-area:(\w+) ([\w-]+)/.exec(style), to = this.#to(s)
    if (!area || !to) return
    const a = to.getBoundingClientRect(), wide = document.documentElement.clientWidth, high = document.documentElement.clientHeight, gap = parseFloat(/margin-\w+:(-?[\d.]+)px/.exec(style)?.[1] ?? '0')
    const down = area[1] === 'top' || area[1] === 'bottom', ends = getComputedStyle(e).direction === 'rtl' ? 'right' : 'left'
    // Along the side it begins where the other does, ends there, or has its middle there.
    const along = area[2] === 'center' ? 'middle' : area[2] === 'span-self-x-end' ? ends : area[2] === 'span-self-x-start' ? (ends === 'left' ? 'right' : 'left') : area[2] === 'span-bottom' ? 'left' : 'right'
    /** How much room there is for its width: a text in it breaks its lines by that. */
    const room = (side: string): [number, number] => {
      if (!down) return side === 'left' ? [0, a.left - gap] : [a.right + gap, wide]
      if (along === 'left') return [a.left, wide]
      if (along === 'right') return [0, a.right]
      const half = Math.min(a.left + a.width / 2, wide - a.left - a.width / 2)
      return [a.left + a.width / 2 - half, a.left + a.width / 2 + half]
    }
    const size = (side: string) => {
      const [from, till] = room(side)
      put(e, { 'position-area': 'none', 'position-try-fallbacks': 'none', left: px(from), right: px(wide - till), top: '0px', bottom: 'auto', width: 'fit-content', height: 'fit-content', margin: '0px' })
      const r = e.getBoundingClientRect()
      return { from, width: exact(e.offsetWidth, r.width), height: exact(e.offsetHeight, r.height) }
    }
    const other = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }[area[1]!]!, space = (side: string) => ({ top: a.top, bottom: high - a.bottom, left: a.left, right: wide - a.right })[side]! - gap
    const sides = [area[1]!, other]
    let side = sides[0]!, it = size(side)
    if ((down ? it.height : it.width) > space(side)) { const two = size(sides[1]!); if ((down ? two.height : two.width) <= space(sides[1]!)) { side = sides[1]!; it = two } else it = size(side) }
    const lies = (start: number, long: number, own: number, all: number) => Math.max(0, Math.min(along === 'left' ? start : along === 'right' ? start + long - own : start + (long - own) / 2, all - own))
    const x = down ? lies(a.left, a.width, it.width, wide) : side === 'left' ? a.left - gap - it.width : a.right + gap
    const y = down ? side === 'top' ? a.top - gap - it.height : a.bottom + gap : lies(a.top, a.height, it.height, high)
    // By its margins, so that it keeps the width it has in that room.
    put(e, { 'margin-left': px(x - it.from), 'margin-right': px(it.from - x), top: px(Math.max(0, Math.min(y, high - it.height))) })
  }

  /** As `anchor()` and `anchor-size()` have it: in the box that it is placed in, however the other moves just now. */
  #mark(e: HTMLElement, s: Spec) {
    const style = s.attrs.style!, to = this.#to(s), within = e.offsetParent
    if (!to || !within) return
    let x = 0, y = 0, up: Element | null = to
    while (up instanceof HTMLElement && up !== within) {
      x += up.offsetLeft
      y += up.offsetTop
      const next: Element | null = up.offsetParent
      if (next && next !== within) { x += next.clientLeft - next.scrollLeft; y += next.clientTop - next.scrollTop }
      up = next
    }
    if (up !== within) { const a = to.getBoundingClientRect(), b = within.getBoundingClientRect(); x = a.x - b.x - within.clientLeft + within.scrollLeft; y = a.y - b.y - within.clientTop + within.scrollTop }
    const by = (side: string) => { const m = new RegExp(`(?:^|;)${side}:(?:calc\\()?anchor\\(${side}\\)(?: \\+ (-?[\\d.]+)px)?`).exec(style); return m && Number(m[1] ?? 0) }
    const r = to.getBoundingClientRect(), left = by('left'), top = by('top')
    if (left !== null) put(e, { left: px(x + left), right: 'auto', width: px(exact(to.offsetWidth, r.width)) })
    if (top !== null) put(e, { top: px(y + top), bottom: 'auto', height: px(exact(to.offsetHeight, r.height)) })
  }
}
