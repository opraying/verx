// What lies beside a letter of a field, as `Ui.at_letter` says: suggestions after an "@". A browser does not say where the letters of a field are, so the same text is laid out once more,
// out of sight, and something empty is put where that letter is. The popover lies beside that, by CSS or by moors.ts.
import type { Spec } from './element.ts'
import { INKS, SAME, tellsCaret, unitsOf, type Field } from './inks.ts'
import { number } from './tree.ts'

interface Spot { spot: HTMLElement, field: Field, byte: number, key: string, x: number, y: number, high: number }

export class Letters {
  readonly #all = new Map<HTMLElement, Spot>()
  readonly #changed: () => void
  constructor(ends: AbortSignal, changed: () => void) {
    this.#changed = changed
    const again = () => { let any = false; for (const s of this.#all.values()) any = this.#put(s) || any; if (any) this.#changed() }
    addEventListener('resize', again, { signal: ends })
    // What scrolls says so only on the way down.
    document.addEventListener('scroll', e => { if ([...this.#all.values()].some(s => s.field === e.target)) again() }, { capture: true, passive: true, signal: ends })
  }

  /** After the document changed, and before the popovers are put beside anything. */
  look(at: Map<bigint, Element>, specs: (e: Element) => Spec | undefined) {
    const now = new Set<HTMLElement>()
    for (const e of at.values()) {
      const s = specs(e), field = s?.letterOf === undefined ? undefined : at.get(s.letterOf)
      if (!(e instanceof HTMLElement) || !s?.uid || !tellsCaret(field)) continue
      now.add(e)
      let it = this.#all.get(e)
      if (!it) {
        const spot = document.createElement('div')
        spot.className = 'inks'
        spot.setAttribute(INKS, '')
        spot.setAttribute('aria-hidden', 'true')
        this.#all.set(e, it = { spot, field, byte: 0, key: '', x: 0, y: 0, high: 0 })
      }
      // moors.ts finds by this name what the browser finds by the other.
      it.spot.dataset.letter = s.uid.toString(36)
      it.spot.style.setProperty('anchor-name', `--l${s.uid.toString(36)}`)
      it.field = field
      it.byte = number(s.node!.props.__at_letter)
      this.#put(it)
    }
    for (const [e, it] of this.#all) if (!now.has(e)) { it.spot.remove(); this.#all.delete(e) }
  }

  /** Whether it is somewhere else now. */
  #put(it: Spot): boolean {
    const { spot, field } = it
    if (!field.isConnected) return false
    if (spot.parentNode !== field.parentNode) field.after(spot)
    const looks = getComputedStyle(field), key = [it.byte, field.clientWidth, looks.font, looks.lineHeight, field.value].join('\n')
    if (it.key !== key) { it.key = key; Object.assign(it, placeOf(field, looks, it.byte)) }
    // Scrolled out of sight, it is at the edge.
    const top = Math.max(0, Math.min(it.y - field.scrollTop, field.offsetHeight)), end = Math.max(top, Math.min(it.y + it.high - field.scrollTop, field.offsetHeight)), x = Math.max(0, Math.min(it.x - field.scrollLeft, field.offsetWidth))
    const next = { left: `${field.offsetLeft + x}px`, top: `${field.offsetTop + top}px`, width: '1px', height: `${end - top}px` }, was = spot.style
    if (was.left === next.left && was.top === next.top && was.height === next.height) return false
    Object.assign(was, next)
    return true
  }
}

/** Where the letter that begins at this byte is in the field, before that is scrolled. */
function placeOf(field: Field, looks: CSSStyleDeclaration, byte: number): { x: number, y: number, high: number } {
  const twin = document.createElement('div'), letter = document.createElement('span'), at = unitsOf(field.value)(byte), rest = field.value.slice(at), first = String.fromCodePoint(rest.codePointAt(0) ?? 0x200b)
  twin.setAttribute(INKS, '')
  twin.className = 'inks'
  for (const name of SAME) twin.style.setProperty(name, looks.getPropertyValue(name))
  Object.assign(twin.style, { visibility: 'hidden', left: '0', top: '0', height: 'auto', boxSizing: 'border-box', width: `${field.offsetWidth - bar(field, looks)}px` })
  const one = field instanceof HTMLInputElement
  // One line, however long, and a field has it in the middle of its height.
  if (one) twin.style.whiteSpace = 'pre'
  letter.textContent = first === '\n' ? '\u200b' : first
  // The rest of the word too: it is what breaks the line.
  twin.append(field.value.slice(0, at), letter, first === '\n' ? rest : rest.slice(first.length))
  field.after(twin)
  const box = twin.getBoundingClientRect(), r = letter.getClientRects()[0] ?? box, k = box.width / twin.offsetWidth || 1, line = parseFloat(looks.lineHeight) || r.height / k
  const x = ((looks.direction === 'rtl' ? r.right : r.left) - box.left) / k, middle = (r.top + r.height / 2 - box.top) / k
  twin.remove()
  return { x, y: (one ? field.offsetHeight / 2 : middle) - line / 2, high: line }
}
/** A bar that takes room away from the lines. */
const bar = (e: HTMLElement, looks: CSSStyleDeclaration) => Math.max(0, e.offsetWidth - e.clientWidth - parseFloat(looks.borderLeftWidth) - parseFloat(looks.borderRightWidth))
