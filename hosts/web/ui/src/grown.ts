// Text areas that are as high as their text, from so many lines to so many: `Ui.grows`. By the attribute `rows`, so that the padding, and a `max-h-` of the class, count as they always do.
// `field-sizing` is not in every browser we are for, and has no number of lines.
import type { Spec } from './element.ts'
import { INKS, SAME } from './inks.ts'
import { number } from './tree.ts'

interface Field { least: number, most: number, key: string, now: number }

export class Grown {
  readonly #all = new Map<HTMLTextAreaElement, Field>()
  /** A field that gets narrower has more lines, and one that was hidden has its first. */
  readonly #sizes = new ResizeObserver(all => { for (const { target } of all) this.typed(target) })
  constructor(ends: AbortSignal) {
    ends.addEventListener('abort', () => this.#sizes.disconnect())
    document.fonts.addEventListener('loadingdone', () => { for (const [e, it] of this.#all) { it.key = ''; this.#fit(e, it) } }, { signal: ends })
  }

  /** After every frame. */
  look(at: Map<bigint, Element>, specs: (e: Element) => Spec | undefined) {
    const now = new Set<Element>()
    for (const e of at.values()) {
      if (!(e instanceof HTMLTextAreaElement)) continue
      const p = specs(e)?.node?.props, most = p?.__most_rows === undefined ? -1 : number(p.__most_rows)
      if (!p || most < 0) continue
      now.add(e)
      const least = number(p.__rows) || 3, had = this.#all.get(e)
      if (had) Object.assign(had, { least, most: most || Infinity })
      else { this.#all.set(e, { least, most: most || Infinity, key: '', now: least }); this.#sizes.observe(e) }
      this.#fit(e, this.#all.get(e)!)
    }
    for (const [e, it] of this.#all) if (!now.has(e)) { this.#sizes.unobserve(e); this.#all.delete(e); if (e.isConnected) e.rows = it.least }
  }
  /** Another text is in the field, of which the app may not know yet. */
  typed(e: EventTarget | null) { const it = e instanceof HTMLTextAreaElement ? this.#all.get(e) : undefined; if (it) this.#fit(e as HTMLTextAreaElement, it) }

  #fit(e: HTMLTextAreaElement, it: Field) {
    if (!e.offsetWidth) return
    const looks = getComputedStyle(e), key = [it.least, it.most, e.offsetWidth, looks.font, looks.lineHeight, looks.letterSpacing, looks.padding, e.value].join('\n')
    if (it.key !== key) { it.key = key; it.now = Math.max(it.least, Math.min(it.most, lines(e, looks))) }
    // A frame may have written the first number again.
    if (e.rows !== it.now) e.rows = it.now
  }
}

/** How many lines the text takes. Laid out beside the field: one that is made small to be measured lets what is around it jump. */
function lines(e: HTMLTextAreaElement, looks: CSSStyleDeclaration): number {
  if (!e.value) return 1
  const twin = document.createElement('div')
  twin.setAttribute(INKS, '')
  twin.className = 'inks'
  for (const name of SAME) twin.style.setProperty(name, looks.getPropertyValue(name))
  Object.assign(twin.style, { visibility: 'hidden', left: '0', top: '0', height: 'auto', minHeight: '0', maxHeight: 'none', boxSizing: 'border-box', width: `${e.offsetWidth}px` })
  const high = (text: string) => { twin.textContent = text; return twin.offsetHeight }
  e.after(twin)
  const one = high('x'), line = high('x\nx') - one, all = high(e.value.endsWith('\n') ? `${e.value}x` : e.value)
  twin.remove()
  return line > 0 ? 1 + Math.round((all - one) / line) : 1
}
