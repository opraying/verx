// Colors in a text area while somebody writes in it, as `Ui.stretches` declares them. A browser cannot color a part of a field, so the same letters lie over it line by line, in their colors,
// and those of the field are clear. The caret, the selection, Undo and input methods stay those of the browser.
//
// Only what leaves every letter at its place is shown: colors, and lines under or through it. Another size, weight or ground is not. Where the letters would not lie on those of the field after
// all, and while an input method is in the middle of a word, the field is as it would be without this.
import { focusIn } from './ground.ts'
import type { Spec } from './element.ts'
import type { Place } from './style.ts'
import { text } from './tree.ts'
import type { UiHostSelected } from './wire.gen.ts'

/** Which part of a line has which class, in the units that a browser counts. */
export interface Line { text: string, looks: [from: number, to: number, look: string][] }

const PLAIN = /^[\x00-\x7f]*$/
/** The app counts bytes, and a browser units of UTF-16. */
export function unitsOf(text: string): (bytes: number) => number {
  if (PLAIN.test(text)) return n => Math.min(n, text.length)
  const at: number[] = []
  for (let i = 0; i < text.length;) { const c = text.codePointAt(i)!; for (let n = c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; n > 0; n--) at.push(i); i += c > 0xffff ? 2 : 1 }
  return n => at[n] ?? text.length
}
export function bytesTo(text: string, units: number): number { const head = text.slice(0, units); return PLAIN.test(head) ? head.length : new TextEncoder().encode(head).length }

/** What `write_stretches` or `write_looks` and `write_line` of ui/engine/host/stretches.blood wrote about this text. */
export function readInks(source: string, written: string): Line[] {
  const lines = source.split('\n'), rows = written.split('\n')
  if (written.startsWith('=')) {
    const looks = rows[0]!.slice(1).split('\t')
    return lines.map((line, i) => {
      const n = (rows[i + 1] ?? '').split(' ').map(Number), at = unitsOf(line), parts: Line['looks'] = []
      for (let k = 1; k + 2 < n.length; k += 3) if (looks[n[k + 2]!]) parts.push([at(n[k]!), at(n[k]! + n[k + 1]!), looks[n[k + 2]!]!])
      return { text: line, looks: parts }
    })
  }
  const all = rows.flatMap(row => { const [, from, long, look] = /^(\d+) (\d+) (.*)$/.exec(row) ?? []; return look ? [[Number(from), Number(from) + Number(long), look] as const] : [] })
  let start = 0
  return lines.map(line => {
    const end = start + bytesTo(line, line.length), at = unitsOf(line), parts: Line['looks'] = []
    // Of two that cover the same letters the last one counts.
    for (const [from, to, look] of all) if (from < end && to > start) {
      const a = at(Math.max(from - start, 0)), b = at(Math.min(to, end) - start)
      for (const p of parts.splice(0)) { if (p[0] < a) parts.push([p[0], Math.min(p[1], a), p[2]]); if (p[1] > b) parts.push([Math.max(p[0], b), p[1], p[2]]) }
      if (b > a) parts.push([a, b, look])
    }
    start = end + 1
    return { text: line, looks: parts.sort((x, y) => x[0] - y[0]) }
  })
}

/** Somebody typed: the letters keep their colors until the app has said how it is now. */
export function carried(lines: Line[], now: string): Line[] {
  const next = now.split('\n')
  let head = 0, tail = 0
  while (head < lines.length && head < next.length && lines[head]!.text === next[head]) head++
  while (tail < lines.length - head && tail < next.length - head && lines.at(-1 - tail)!.text === next.at(-1 - tail)) tail++
  return next.map((line, i) => {
    if (i < head) return lines[i]!
    if (i >= next.length - tail) return lines[i - next.length + lines.length]!
    const was = i < lines.length - tail ? lines[i]! : null
    if (!was) return { text: line, looks: [] }
    let a = 0, b = 0
    while (a < was.text.length && a < line.length && was.text[a] === line[a]) a++
    while (b < was.text.length - a && b < line.length - a && was.text.at(-1 - b) === line.at(-1 - b)) b++
    const by = line.length - was.text.length, end = was.text.length - b
    return { text: line, looks: was.looks.flatMap(([from, to, look]) => [[from, Math.min(to, a), look], [Math.max(from, end) + by, to + by, look]].filter(p => (p[0] as number) < (p[1] as number)) as Line['looks']) }
  })
}

/** The attribute of what lies over a field. The document is not compared with it. */
export const INKS = 'data-inks'
export const SAME = ['box-sizing', 'width', 'height', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'font-variant', 'font-feature-settings', 'font-variation-settings', 'font-kerning', 'font-optical-sizing', 'line-height', 'letter-spacing', 'word-spacing', 'text-indent', 'text-align', 'text-transform', 'text-rendering', 'direction', 'unicode-bidi', 'tab-size', 'white-space', 'overflow-wrap', 'word-break', 'line-break', 'hyphens', 'color', 'opacity']

interface Shown { layer: HTMLElement, said: string, value: string, place: string, lines: Line[], drawn: string[], of: (look: string) => string, sizes: ResizeObserver }

export class Inks {
  readonly #all = new Map<HTMLTextAreaElement, Shown>()
  readonly #composing: () => Element | null
  constructor(composing: () => Element | null) { this.#composing = composing }

  /** After every frame. */
  look(at: Map<bigint, Element>, specs: (e: Element) => Spec | undefined, worn: (at: Place, look: string) => string) {
    const now = new Set<HTMLTextAreaElement>()
    for (const e of at.values()) {
      if (!(e instanceof HTMLTextAreaElement)) continue
      const s = specs(e), said = text(s?.node?.props.stretches)
      if (!s?.place || !said) continue
      now.add(e)
      const value = text(s.node!.props.value), place = JSON.stringify(s.place), had = this.#all.get(e)
      const it = had ?? this.#begin(e)
      if (it.said !== said || it.value !== value) { it.lines = readInks(value, said); it.said = said; it.value = value }
      it.place = place
      it.of = look => worn(s.place!, look)
      this.#draw(e, it)
    }
    for (const [e, it] of this.#all) if (!now.has(e)) { it.sizes.disconnect(); it.layer.remove(); delete e.dataset.inked; this.#all.delete(e) }
  }
  /** Another text is in the field, of which the app may not know yet, or an input method begins or ends. */
  typed(e: EventTarget | null) { const it = e instanceof HTMLTextAreaElement ? this.#all.get(e) : undefined; if (it) this.#draw(e as HTMLTextAreaElement, it) }

  #begin(e: HTMLTextAreaElement): Shown {
    const layer = document.createElement('div')
    layer.className = 'inks'
    layer.setAttribute(INKS, '')
    layer.setAttribute('aria-hidden', 'true')
    const it: Shown = { layer, said: '', value: '', place: '', lines: [], drawn: [], of: look => look, sizes: new ResizeObserver(() => this.#fit(e, it)) }
    e.addEventListener('scroll', () => this.#follow(e, it), { passive: true })
    it.sizes.observe(e)
    this.#all.set(e, it)
    return it
  }
  #draw(e: HTMLTextAreaElement, it: Shown) {
    if (this.#composing() === e) { it.layer.remove(); delete e.dataset.inked; return }
    if (e.nextElementSibling !== it.layer) e.after(it.layer)
    const lines = e.value === it.value ? it.lines : carried(it.lines, e.value), names = new Map<string, string>()
    const name = (look: string) => { let n = names.get(look); if (n === undefined) names.set(look, n = it.of(look)); return n }
    const next = lines.map(l => `${l.text}\n${l.looks.map(([a, b, look]) => `${a} ${b} ${name(look)}`).join('\n')}`), was = it.drawn
    // Only the lines that are others are made anew: of a long text that is one for each letter typed.
    let head = 0, tail = 0
    while (head < was.length && head < next.length && was[head] === next[head]) head++
    while (tail < was.length - head && tail < next.length - head && was.at(-1 - tail) === next.at(-1 - tail)) tail++
    for (let n = was.length - head - tail; n > 0; n--) it.layer.children[head]!.remove()
    const fresh = document.createDocumentFragment()
    for (const l of lines.slice(head, lines.length - tail)) fresh.append(drawn(l, name))
    it.layer.insertBefore(fresh, it.layer.children[head] ?? null)
    it.drawn = next
    this.#fit(e, it)
  }
  /** Lies where the field does, with all that its letters go by. */
  #fit(e: HTMLTextAreaElement, it: Shown) {
    if (!it.layer.isConnected) return
    it.layer.hidden = false
    const looks = getComputedStyle(e), to = it.layer.style, set = (name: string, value: string) => { if (to.getPropertyValue(name) !== value) to.setProperty(name, value) }
    for (const name of SAME) set(name, looks.getPropertyValue(name))
    set('left', `${e.offsetLeft}px`)
    set('top', `${e.offsetTop}px`)
    // A bar that takes room away does so on the side where the lines end.
    const bar = e.offsetWidth - e.clientWidth - parseFloat(looks.borderLeftWidth) - parseFloat(looks.borderRightWidth), side = looks.direction === 'rtl' ? 'padding-left' : 'padding-right'
    if (bar >= 1) set(side, `${parseFloat(looks.getPropertyValue(side)) + Math.round(bar)}px`)
    if (Math.abs(it.layer.scrollHeight - e.scrollHeight) <= 1) e.dataset.inked = ''; else delete e.dataset.inked
    it.layer.hidden = !('inked' in e.dataset)
    this.#follow(e, it)
  }
  #follow(e: HTMLTextAreaElement, it: Shown) { it.layer.scrollTop = e.scrollTop; it.layer.scrollLeft = e.scrollLeft }
}

function drawn(l: Line, name: (look: string) => string): HTMLElement {
  const line = document.createElement('div')
  let at = 0
  for (const [from, to, look] of l.looks) {
    if (from > at) line.append(l.text.slice(at, from))
    const part = document.createElement('span')
    part.className = name(look)
    part.textContent = l.text.slice(from, to)
    line.append(part)
    at = to
  }
  // The end makes an empty line as high as the others.
  line.append(`${l.text.slice(at)}\n`)
  return line
}

export type Field = HTMLInputElement | HTMLTextAreaElement
/** One that says where its caret is: a browser does not say it of a number, a date or an address of mail. */
export const tellsCaret = (e: unknown): e is Field => e instanceof HTMLTextAreaElement || e instanceof HTMLInputElement && e.selectionStart !== null

/** What is selected in the text areas somebody has been in, in bytes of what they show. */
export class Selections {
  readonly #been = new Map<Field, bigint>()
  readonly #root: HTMLElement
  #told = ''
  constructor(root: HTMLElement) { this.#root = root }
  enter(e: Element, uid: bigint) { if (tellsCaret(e)) this.#been.set(e, uid) }
  now(id: (uid: bigint) => string | undefined): UiHostSelected[] {
    const out: UiHostSelected[] = []
    for (const [e, uid] of this.#been) {
      if (!e.isConnected) { this.#been.delete(e); continue }
      out.push({ uid, named: hash(id(uid) ?? ''), from: BigInt(bytesTo(e.value, e.selectionStart ?? 0)), to: BigInt(bytesTo(e.value, e.selectionEnd ?? 0)) })
    }
    this.#told = JSON.stringify(out, (_, v) => typeof v === 'bigint' ? String(v) : v)
    return out
  }
  /** The field in which it is another one than the app was told, and where it is now. */
  moved(id: (uid: bigint) => string | undefined): { uid: bigint, from: number, to: number } | null {
    const before = this.#told, e = focusIn(this.#root), uid = e && tellsCaret(e) ? this.#been.get(e) : undefined
    if (uid === undefined) return null
    const all = this.now(id), its = all.find(s => s.uid === uid)
    return its && before !== this.#told ? { uid, from: Number(its.from), to: Number(its.to) } : null
  }
}
/** `ui_host.name_hash`. */
function hash(id: string): bigint {
  if (!id) return 0n
  let h = 0xcbf29ce484222325n
  for (const b of new TextEncoder().encode(id)) h = BigInt.asUintN(64, (h ^ BigInt(b)) * 0x100000001b3n)
  return h
}
