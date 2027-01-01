// What is selected across texts in a box with `select-text`, copied as in a window of ours (ui/engine/host/across.blood): texts beside each other with a space between them, cells
// with a tab, those that stand apart with an empty line. The browser selects, and what it selects elsewhere it copies by itself.
// A list has only the rows in sight. Those at the ends of what is selected stay, and what is in the others is asked of the app when it is copied (ui/engine/host/across_rows.blood).
import type { Page } from './page.ts'
import { items, type Node as Declared, text } from './tree.ts'
import { isField } from './layers.ts'
import { reads } from './languages.ts'
import { entries } from './menus.ts'

/** So much of a line between two texts leaves an empty line between them. */
const APART = 0.3
/** So long nothing changes until the user has selected what they wanted, in milliseconds. */
const SETTLES = 100
const CELL = '[role=cell],[role=gridcell],[role=columnheader],[role=rowheader],td,th'
const OUTSIDE = /^(https?:\/\/|mailto:|tel:)/i
const MARKS = [['c', 'code'], ['s', 's'], ['u', 'u'], ['i', 'em'], ['b', 'strong']] as const

interface Row { list: bigint, cell: bigint }
/** Words that look the same. `gap` is what stands before them, if anything does. */
/** `x` is how far in it stands from where a line begins, if that is known. */
interface Part { gap: string, words: string, marks: string, to: string, cell: boolean, x?: number }
interface Piece extends Part { of: bigint, at: Element, row: Row | null }

/** `HANDLES_TEXT_SELECTED` of ui/engine/host. */
const HANDLES_TEXT_SELECTED = 131072

/** The entry that is always there. No app has one that is called so. */
const COPIES = 'blood:copy'
/** No browser says what it calls that. */
const COPY: Record<string, string> = { en: 'Copy', zh: '复制', ja: 'コピー', ko: '복사', de: 'Kopieren', fr: 'Copier', es: 'Copiar', pt: 'Copiar', it: 'Copia', nl: 'Kopiëren', ru: 'Копировать', uk: 'Копіювати', pl: 'Kopiuj', tr: 'Kopyala', ar: 'نسخ', he: 'העתקה' }
function copyWord(): string {
  for (const l of reads()) { if (/^zh-(hant|tw|hk|mo)/i.test(l)) return '複製'; const w = COPY[l.split('-')[0]!.toLowerCase()]; if (w) return w }
  return COPY.en!
}

const nth = (n: Declared | undefined): [at: number, of: number] => { const w = text(n?.props.__place).split(' '); return w.length === 2 ? [Number(w[0]), Number(w[1])] : [0, 0] }
const escaped = (words: string) => words.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '<br>').replace(/ {2}/g, ' &nbsp;')
const cased = (words: string, how: string) => how === 'uppercase' ? words.toUpperCase() : how === 'lowercase' ? words.toLowerCase() : how === 'capitalize' ? words.replace(/(^|[^\p{L}\p{N}'’])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) : words

/** What an event says is selected. */
const toldOf = (words: string, from: bigint, to: bigint, at: number[]) => [...[words, String(from), String(to)].map(s => ({ is: 'Str' as const, 0: s })), ...at.map(n => ({ is: 'Num' as const, 0: n }))]

/** Whether a text can be selected where it is: the first around it that says something of that. */
function readable(e: Element | null, within: Element): boolean {
  for (; e && e !== within; e = e.parentElement) {
    const s = getComputedStyle(e), how = s.userSelect || s.webkitUserSelect
    if (how === 'none') return false
    if (how === 'text') return true
  }
  return true
}

/** How the words of a text look, as `copied_marks` says it, and where they lead. */
function looks(e: Element, within: Element): [marks: string, to: string] {
  const s = getComputedStyle(e), link = e.closest('a[href],[data-link]'), to = link && within.contains(link) ? link.getAttribute('data-link') ?? link.getAttribute('href')! : '', out = OUTSIDE.test(to) ? to : ''
  // What is drawn under or through a text is not handed down to what is in it.
  let lines = ''
  for (let at: Element | null = e; at; at = at.parentElement) { lines += getComputedStyle(at).textDecorationLine; if (at === within) break }
  return [(Number(s.fontWeight) >= 600 ? 'b' : '') + (/italic|oblique/.test(s.fontStyle) ? 'i' : '') + (lines.includes('underline') && !link ? 'u' : '') + (lines.includes('line-through') ? 's' : '') + (/mono/i.test(s.fontFamily) ? 'c' : ''), out]
}
/** The same of classes, for a row that is not there. None if it is not seen or cannot be selected. */
function looksOf(classes: string): { marks: string, how: string } | null {
  let bold = false, slanted = false, under = false, through = false, code = false, how = '', on = true
  for (const c of classes.split(' ')) {
    if (c === 'hidden' || c === 'invisible') return null
    if (c === 'select-none') on = false
    else if (c === 'select-text') on = true
    else if (/^font-(semibold|bold|extrabold|black)$/.test(c)) bold = true
    else if (/^font-(thin|extralight|light|normal|medium)$/.test(c)) bold = false
    else if (c === 'italic' || c === 'not-italic') slanted = c === 'italic'
    else if (c === 'underline') under = true
    else if (c === 'line-through') through = true
    else if (c === 'no-underline') under = through = false
    else if (/^font-(mono|sans|serif)$/.test(c)) code = c === 'font-mono'
    else if (c === 'uppercase' || c === 'lowercase' || c === 'capitalize' || c === 'normal-case') how = c
  }
  return on ? { marks: (bold ? 'b' : '') + (slanted ? 'i' : '') + (under ? 'u' : '') + (through ? 's' : '') + (code ? 'c' : ''), how } : null
}

/** What is between two texts. */
function between(a: Element, b: Element): string {
  const one = a.getBoundingClientRect(), two = b.getBoundingClientRect(), cells = !!a.closest(CELL) && !!b.closest(CELL)
  if (Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top) > Math.min(one.height, two.height) / 2) return cells ? '\t' : ' '
  const s = getComputedStyle(b), line = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.5
  return !cells && two.top - one.bottom > line * APART ? '\n\n' : '\n'
}

/** What stands before an entry of a list, as `is_entry_sign` of ui/engine/host/copied.blood says it. */
const SIGN = /^([•◦▪‣☐☑]|\d{1,4}\.)$/
/** Entries that stand in by no more than this are in the same list. */
const SAME_LIST = 2

/** As HTML. Lines with cells are a table, and those that begin with the sign of an entry a list. */
function asHtml(parts: Part[]): string {
  const lines: Part[][] = [[]], apart = [false]
  for (const p of parts) { if (p.gap.startsWith('\n')) { lines.push([]); apart.push(p.gap.length > 1) } lines.at(-1)!.push(p) }
  const shown = (p: Part) => { let out = escaped(p.words); for (const [mark, tag] of MARKS) if (p.marks.includes(mark)) out = `<${tag}>${out}</${tag}>`; return p.to ? `<a href="${escaped(p.to)}">${out}</a>` : out }
  let out = '', open = ''
  const lists: { x: number, tag: string }[] = [], end = () => { out += `</li></${lists.pop()!.tag}>` }
  const close = (next: string) => { while (lists.length) end(); if (open) out += `</${open}>`; if (next) out += `<${next}>`; open = next }
  lines.forEach((line, i) => {
    if (line.some(p => p.cell || p.gap === '\t')) {
      if (open !== 'table') close('table')
      const cells = ['']
      for (const p of line) { if (p.gap === '\t') cells.push(''); cells[cells.length - 1] += (p.gap === ' ' ? ' ' : '') + shown(p) }
      out += `<tr>${cells.map(c => `<td>${c}</td>`).join('')}</tr>`
      return
    }
    const sign = line[0]!
    if (SIGN.test(sign.words) && line[1]?.gap === ' ') {
      if (open) close('')
      const x = sign.x ?? lists.at(-1)?.x ?? 0, tag = sign.words.endsWith('.') ? 'ol' : 'ul'
      while (lists.length && lists.at(-1)!.x > x + SAME_LIST) end()
      const same = lists.length > 0 && lists.at(-1)!.x >= x - SAME_LIST
      if (same && lists.at(-1)!.tag === tag) out += '</li><li>'
      else {
        if (same) end()
        out += `<${tag}${tag === 'ol' && sign.words !== '1.' ? ` start="${parseInt(sign.words)}"` : ''}><li>`
        lists.push({ x, tag })
      }
      // No list has boxes of its own.
      if (/[☐☑]/.test(sign.words)) out += sign.words + ' '
      line.slice(1).forEach((p, k) => { out += (k && p.gap === ' ' ? ' ' : '') + shown(p) })
      return
    }
    if (open !== 'p' || apart[i] || lists.length) close('p'); else out += '<br>'
    for (const p of line) out += (p.gap === ' ' ? ' ' : '') + shown(p)
  })
  close('')
  return out
}

function put(to: DataTransfer, parts: Part[]) {
  to.setData('text/plain', parts.map(p => p.gap + p.words).join(''))
  to.setData('text/html', asHtml(parts))
}

export class Chosen {
  readonly #page: Page
  /** The rows that each list keeps. */
  #held = new Map<bigint, [from: bigint, to: bigint]>()
  #down = false
  #wait: ReturnType<typeof setTimeout> | undefined
  #asked = 0
  /** A list did not say what is in the rows that are gone. */
  #lacks = false
  /** What a box was told last that is selected in it (ui/engine/host/across_told.blood). */
  #told: { area: bigint, text: string, place: string } | null = null
  /** What the lists said for that, and of which rows. */
  #said: { of: string, fills: Map<bigint, Part[]> } = { of: '', fills: new Map() }
  #telling = false
  #again: ReturnType<typeof setTimeout> | undefined

  constructor(page: Page) {
    this.#page = page
    const { root, tree, ends: signal } = page.ground
    for (const on of new Set<EventTarget>([document, tree])) on.addEventListener('selectionchange', () => this.#changed(), { signal })
    root.addEventListener('pointerdown', () => { this.#down = true }, true)
    for (const name of ['pointerup', 'pointercancel']) addEventListener(name, () => { this.#down = false; this.#changed() }, { capture: true, signal })
    root.addEventListener('copy', e => this.#copy(e))
    // After `Drags`, which keeps the pointer for what the app drags.
    root.addEventListener('dragstart', e => this.#carry(e))
    signal.addEventListener('abort', () => { clearTimeout(this.#wait); clearTimeout(this.#again) })
  }

  /** After each frame: what is selected and was told may be gone, or read otherwise. */
  look() {
    if (this.#told && !this.#telling) this.#again ??= setTimeout(() => { this.#again = undefined; if (!this.#down) this.#tellApp() }, SETTLES)
  }

  #selection(): Selection | null {
    const tree = this.#page.ground.tree as { getSelection?: () => Selection | null }, s = tree.getSelection?.() ?? document.getSelection()
    return s && s.rangeCount && !s.isCollapsed && this.#page.dom.root.contains(s.anchorNode) && this.#page.dom.root.contains(s.focusNode) ? s : null
  }
  #uid(n: Node): bigint | undefined { return this.#page.dom.spec(n)?.uid }

  /** The outermost list around a node, up to `area`, and its row in it. */
  #row(uid: bigint | undefined, area: bigint | undefined): Row | null {
    let out: Row | null = null
    const all = uid === undefined ? [] : this.#page.nodes(uid)
    for (let i = 0; i < all.length; i++) {
      if (i && this.#page.isList(all[i]!.uid) && nth(all[i - 1])[0]) out = { list: all[i]!.uid, cell: all[i - 1]!.uid }
      if (all[i]!.uid === area) break
    }
    return out
  }
  /** The box with `select-text` that all of it is in. */
  #area(s: Selection): bigint | undefined {
    let all: Declared[] | undefined
    for (let i = 0; i < s.rangeCount; i++) {
      const uid = this.#uid(s.getRangeAt(i).commonAncestorContainer), own = uid === undefined ? [] : this.#page.nodes(uid)
      all = all ? all.filter(n => own.includes(n)) : own
    }
    return all?.findLast(n => text(n.props.class).split(' ').includes('select-text'))?.uid
  }

  #changed() {
    clearTimeout(this.#wait)
    const s = this.#selection()
    if (!s && !this.#held.size && !this.#told) return
    // Before it is scrolled away: afterwards there is no beginning any more.
    if (s && this.#down) { const at = this.#row(this.#uid(s.anchorNode!), this.#area(s)); if (at && !this.#held.get(at.list)?.includes(at.cell)) this.#hold(new Map([[at.list, [at.cell, at.cell]]])) }
    else this.#wait = setTimeout(() => { this.#settle(); this.#tellApp() }, SETTLES)
  }
  #settle() {
    clearTimeout(this.#wait)
    const s = this.#selection(), now = new Map<bigint, [bigint, bigint]>()
    if (s) {
      const area = this.#area(s), last = s.getRangeAt(s.rangeCount - 1), first = s.getRangeAt(0)
      const from = this.#row(this.#uid(first.startContainer), area), to = this.#row(this.#uid(last.endContainer), area)
      if (from) now.set(from.list, [from.cell, 0n])
      if (to) now.set(to.list, [now.get(to.list)?.[0] ?? 0n, to.cell])
    }
    this.#hold(now)
  }
  #hold(now: Map<bigint, [bigint, bigint]>) {
    const was = this.#held
    this.#held = now
    for (const list of was.keys()) if (!now.has(list)) this.#tell(list, 0n, 0n)
    for (const [list, [from, to]] of now) { const old = was.get(list); if (!old || old[0] !== from || old[1] !== to) this.#tell(list, from, to) }
  }
  #tell(list: bigint, from: bigint, to: bigint, number = 0, skip = 0) {
    if (this.#page.nodes(list).length) this.#page.tell(list, { is: 'Custom', 0: 'chosen_rows', 1: [from, to, number, skip].map(n => ({ is: 'Str', 0: String(n) })) })
  }

  #copy(e: ClipboardEvent) {
    if (e.defaultPrevented || !e.clipboardData || isField(e.target)) return
    const parts = this.#parts()
    if (!parts) return
    put(e.clipboardData, parts)
    e.preventDefault()
  }
  /**
   * What is selected is dragged away, with what a copy has. The browser takes it now or never, and the app answers at once. If a list does not, nothing is dragged: whoever gets the words
   * could not see that some are missing.
   */
  #carry(e: DragEvent) {
    // A link or a picture that is dragged by itself is an element, and what is selected a text.
    if (e.defaultPrevented || !e.dataTransfer || !(e.target instanceof Text)) return
    const parts = this.#parts()
    if (!parts) return
    if (this.#lacks) { e.preventDefault(); return }
    e.dataTransfer.clearData()
    put(e.dataTransfer, parts)
    // Nothing is taken out of a text that is only read.
    e.dataTransfer.effectAllowed = 'copy'
  }

  /** What is selected in a box with `select-text`, with the rows that are gone. */
  #parts(): Part[] | null {
    let s = this.#selection()
    const area = s && this.#area(s)
    if (!s || area === undefined || area === null) return null
    this.#settle()
    const fills = this.#fills(area), within = this.#page.dom.at.get(area)
    s = this.#selection()
    if (!within || !s) return null
    const parts = this.#filled(this.#pieces(s, within, area), fills)
    return parts.length ? parts : null
  }
  /** Whether a point of the window is on words that are selected in a box with `select-text`. */
  on(x: number, y: number): boolean {
    const s = this.#selection(), area = s ? this.#area(s) : undefined, within = area === undefined ? undefined : this.#page.dom.at.get(area)
    return !!s && !!within && this.#lines(s, within).some(b => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom)
  }

  /** What the app says is in the rows that are gone, by their list. */
  #fills(area: bigint): Map<bigint, Part[]> {
    const fills = new Map<bigint, Part[]>()
    this.#lacks = false
    for (const list of this.#lists(area)) { const all = this.#ask(list); if (all) fills.set(list, all) }
    return fills
  }

  /** The box around several texts. A text that is selected alone is the browser's. */
  #box(area: bigint | undefined): Declared | undefined { const n = area === undefined ? undefined : this.#page.nodes(area)[0]; return n?.kids.length ? n : undefined }
  /** Whether it wants to know. */
  #hears(area: bigint): boolean { return (Number(this.#box(area)?.props.events ?? 0) & HANDLES_TEXT_SELECTED) !== 0 }

  /**
   * Opens the menu for what is selected, if the app adds something to that: at a point that has to be on it, or by a key below it. A page cannot
   * add to the menu of the browser, so this one is instead of it, with Copy and then what the app has.
   */
  menu(at: [x: number, y: number] | null): boolean {
    const s = this.#selection(), area = s ? this.#area(s) : undefined, all = entries(items(this.#box(area)?.props.__selection_items)), within = area === undefined ? undefined : this.#page.dom.at.get(area)
    if (!s || !within || !all.length) return false
    const lines = this.#lines(s, within)
    if (at && !lines.some(b => at[0] >= b.left && at[0] <= b.right && at[1] >= b.top && at[1] <= b.bottom)) return false
    const last = lines.at(-1), frame = within.getBoundingClientRect(), first = lines[0]
    // It may be scrolled away.
    const [x, y] = at ?? [Math.min(Math.max(first ? first.left + Math.min((first.right - first.left) / 2, 24) : frame.left, frame.left), frame.right), Math.min(Math.max(last?.bottom ?? frame.bottom, frame.top), frame.bottom)]
    this.#page.menus.offer([{ id: COPIES, label: copyWord(), off: false, on: false, destroys: false, keys: '', inner: null }, null, ...all], x, y, id => {
      // As the browser copies, which asks `#copy` what that is.
      if (id === COPIES) document.execCommand('copy'); else this.#act(area!, id)
    })
    return true
  }
  /** An entry of the app was chosen. It hears it with what is selected, as a copy has it. */
  #act(area: bigint, id: string) {
    this.#settle()
    this.#said = { of: '', fills: new Map() }
    this.#tellApp()
    const now = this.#now(false)
    // It may be gone since the menu opened.
    if (now && now.area === area) this.#page.tell(area, { is: 'Custom', 0: 'selection_act', 1: [{ is: 'Str', 0: id }, ...toldOf(now.text, now.from, now.to, now.at)] })
  }
  /** Tells the box around what is selected, if it asked, and the one that has nothing selected any more. */
  #tellApp() {
    // An answer of a list is a frame too.
    if (this.#telling) return
    this.#telling = true
    try {
      const now = this.#now(), was = this.#told
      if (now && was && now.area === was.area && now.text === was.text && now.place === was.place) return
      if (was && was.area !== now?.area) {
        // A box that is away hears it when it is there again.
        if (!now && !this.#page.nodes(was.area).length) return
        this.#told = null
        if (this.#page.nodes(was.area).length && this.#hears(was.area)) this.#tellBox(was.area, '', 0n, 0n, [0, 0, 0, 0])
      }
      if (!now) return
      this.#told = now
      this.#tellBox(now.area, now.text, now.from, now.to, now.at)
    } finally { this.#telling = false }
  }
  #now(asked = true) {
    let s = this.#selection()
    const area = s ? this.#area(s) : undefined
    if (!s || area === undefined || !(asked ? this.#hears(area) : this.#box(area))) return null
    const of = this.#lists(area).map(l => [l, ...this.#held.get(l) ?? [], nth(this.#page.nodes(l)[0]?.kids.find(k => nth(k)[0]))[1]].join(' ')).join()
    if (of !== this.#said.of) this.#said = { of, fills: this.#fills(area) }
    const within = this.#page.dom.at.get(area)
    s = this.#selection()
    if (!s || !within) return null
    const text = this.#filled(this.#pieces(s, within, area), this.#said.fills).map(p => p.gap + p.words).join('')
    if (!text) return null
    const first = s.getRangeAt(0), last = s.getRangeAt(s.rangeCount - 1), [one, two] = [this.#uid(first.startContainer), this.#uid(last.endContainer)]
    return { area, text, place: [one, first.startOffset, two, last.endOffset].join(), from: this.#row(one, area)?.cell ?? 0n, to: this.#row(two, area)?.cell ?? 0n, at: this.#around(s, within) }
  }
  #tellBox(area: bigint, words: string, from: bigint, to: bigint, at: number[]) {
    this.#page.tell(area, { is: 'Custom', 0: 'text_selected', 1: toldOf(words, from, to, at) })
  }
  /** Where the selected lines are in the window. Of what a scroll in the box holds only that counts which is seen. */
  #lines(s: Selection, within: Element): { left: number, top: number, right: number, bottom: number }[] {
    const clips = new Map<Element, number[]>(), clip = (e: Element): number[] => {
      if (e === within) return [-Infinity, -Infinity, Infinity, Infinity]
      const known = clips.get(e)
      if (known) return known
      const up = e.parentElement ? clip(e.parentElement) : [-Infinity, -Infinity, Infinity, Infinity], b = /auto|scroll/.test(getComputedStyle(e).overflow) ? e.getBoundingClientRect() : null
      const out = b ? [Math.max(up[0]!, b.left), Math.max(up[1]!, b.top), Math.min(up[2]!, b.right), Math.min(up[3]!, b.bottom)] : up
      clips.set(e, out)
      return out
    }
    const out = []
    for (let i = 0; i < s.rangeCount; i++) {
      const r = s.getRangeAt(i), part = document.createRange()
      for (const t of this.#texts(r.commonAncestorContainer, within)) {
        if (!r.intersectsNode(t)) continue
        part.setStart(t, t === r.startContainer ? r.startOffset : 0)
        part.setEnd(t, t === r.endContainer ? r.endOffset : t.length)
        const [x, y, far, low] = clip(t.parentElement!) as [number, number, number, number]
        for (const c of part.getClientRects()) {
          const b = { left: Math.max(c.left, x), top: Math.max(c.top, y), right: Math.min(c.right, far), bottom: Math.min(c.bottom, low) }
          if (b.left < b.right && b.top < b.bottom) out.push(b)
        }
      }
    }
    return out
  }
  /** Around them in what the box holds: x, y, width and height. */
  #around(s: Selection, within: Element): number[] {
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const b of this.#lines(s, within)) { left = Math.min(left, b.left); top = Math.min(top, b.top); right = Math.max(right, b.right); bottom = Math.max(bottom, b.bottom) }
    if (left > right) return [0, 0, 0, 0]
    const own = within.getBoundingClientRect()
    return [left - own.left + within.scrollLeft, top - own.top + within.scrollTop, right - left, bottom - top]
  }

  /** The lists that something selected goes over: those at its ends, and those all of which is selected. */
  #lists(area: bigint): bigint[] {
    const s = this.#selection(), out = new Set(this.#held.keys()), look = (n: Declared) => {
      if (this.#page.isList(n.uid)) { const e = this.#page.dom.at.get(n.uid); if (e && s?.containsNode(e, true)) out.add(n.uid); return }
      for (const k of n.kids) look(k)
    }
    const node = this.#page.nodes(area)[0]
    if (node) look(node)
    return [...out]
  }

  /** What the app says is in the rows of a list between those that are kept. Null if they are all there, or it does not say. */
  #ask(list: bigint): Part[] | null {
    const rows = () => (this.#page.nodes(list)[0]?.kids ?? []).filter(k => nth(k)[0]), [from, to] = this.#held.get(list) ?? [0n, 0n], all = rows()
    const at = (uid: bigint) => nth(all.find(k => k.uid === uid))[0], low = from ? at(from) + 1 : 1, high = to ? at(to) - 1 : nth(all[0])[1]
    if (high < low || all.filter(k => nth(k)[0] >= low && nth(k)[0] <= high).length === high - low + 1) return null
    const gap = this.#rowGap(all), number = ++this.#asked, out: Part[] = []
    for (let skip = 0; ;) {
      this.#tell(list, from, to, number, skip)
      const said = items(this.#page.nodes(list)[0]?.props.__chosen_words), [which, next] = (said[0]?.[0] ?? '').split(' ').map(Number)
      if (which !== number || next === undefined || next && next <= skip) { this.#lacks = true; this.#tell(list, from, to); return null }
      const looks: ReturnType<typeof looksOf>[] = []
      let due: string | null = null
      for (const [id, words] of said.slice(1)) {
        if (id === '#') { looks.push(looksOf(words)); continue }
        const space = id.indexOf(' '), sign = id[0]!, look = looks[Number(id.slice(1, space))], leads = id.slice(space + 1)
        // What a text that is left out had before it is for the next one.
        if (sign !== '-' && due !== gap) due = { r: gap, t: '\t', s: ' ', p: '\n\n' }[sign] ?? '\n'
        if (!look) continue
        out.push({ gap: due ?? '', words: cased(words, look.how), marks: OUTSIDE.test(leads) ? look.marks.replace('u', '') : look.marks, to: OUTSIDE.test(leads) ? leads : '', cell: due === '\t' })
        due = null
      }
      if (!next) break
      skip = next
    }
    this.#tell(list, from, to)
    return out
  }
  /** What is between two rows, by two that are there. */
  #rowGap(rows: Declared[]): string {
    const { at } = this.#page.dom, texts = (n: Declared): Element[] => { const e = at.get(n.uid); return e ? this.#texts(e, e).map(t => t.parentElement!) : [] }
    for (let i = 1; i < rows.length; i++) {
      if (nth(rows[i])[0] !== nth(rows[i - 1])[0] + 1) continue
      const a = texts(rows[i - 1]!).at(-1), b = texts(rows[i]!)[0]
      if (a && b) return between(this.#whole(a), this.#whole(b))
    }
    return '\n'
  }

  #texts(on: Node, within: Element): Text[] {
    const walk = document.createTreeWalker(on, NodeFilter.SHOW_TEXT), out: Text[] = []
    for (let n: Node | null = on instanceof Text ? on : walk.nextNode(); n; n = on instanceof Text ? null : walk.nextNode()) {
      const e = n.parentElement
      if (e && (n as Text).data && !e.closest('.inks') && this.#uid(n) !== undefined && readable(e, within) && e.checkVisibility({ visibilityProperty: true })) out.push(n as Text)
    }
    return out
  }
  /** The element of the whole text that a part of it is in. */
  #whole(e: Element): Element { const uid = this.#uid(e); return uid !== undefined && this.#page.dom.at.get(uid) || e }

  /** The words that the browser has selected, in the order they are written. */
  #pieces(s: Selection, within: Element, area: bigint): Piece[] {
    const out: Piece[] = []
    for (let i = 0; i < s.rangeCount; i++) {
      const r = s.getRangeAt(i)
      for (const t of this.#texts(r.commonAncestorContainer, within)) {
        if (!r.intersectsNode(t)) continue
        const e = t.parentElement!, style = getComputedStyle(e), of = this.#uid(t)!
        let words = t.data.slice(t === r.startContainer ? r.startOffset : 0, t === r.endContainer ? r.endOffset : undefined)
        if (/^(normal|nowrap)/.test(style.whiteSpace)) words = words.replace(/\s+/g, ' ')
        if (!words) continue
        const at = this.#whole(e), last = out.at(-1), [marks, to] = looks(e, within)
        out.push({ of, at, row: this.#row(of, area), gap: !last || last.of === of ? '' : between(last.at, at), words: cased(words, style.textTransform), marks, to, cell: !!e.closest(CELL), x: ((r, rtl) => rtl ? -r.right : r.left)(at.getBoundingClientRect(), style.direction === 'rtl') })
      }
    }
    return out
  }

  /** With what the app said of the rows of a list in place of those that are there. */
  #filled(pieces: Piece[], fills: Map<bigint, Part[]>): Part[] {
    if (!fills.size) return pieces
    const out: Part[] = [], put = new Set<bigint>()
    let last: Piece | null = null
    const fill = (list: bigint) => {
      if (put.has(list)) return
      put.add(list)
      const all = fills.get(list)!, gap = out.length ? this.#held.get(list)?.[0] ? all[0]?.gap ?? '' : '\n' : ''
      all.forEach((p, i) => out.push(i ? p : { ...p, gap }))
      if (all.length) last = null
    }
    let due: bigint | null = null
    for (const p of pieces) {
      const list = p.row && fills.has(p.row.list) ? p.row.list : null, [from, to] = list === null ? [0n, 0n] : this.#held.get(list) ?? [0n, 0n]
      if (due !== null && list !== due) { fill(due); due = null }
      if (list !== null && p.row!.cell !== from) { fill(list); due = null; if (p.row!.cell !== to) continue }
      else if (list !== null) due = list
      const before = last as Piece | null
      out.push({ ...p, gap: !out.length ? '' : before ? before.of === p.of ? '' : between(before.at, p.at) : list !== null ? this.#gapIn(list) : '\n' })
      last = p
    }
    if (due !== null) fill(due)
    return out
  }
  #gapIn(list: bigint): string { return this.#rowGap((this.#page.nodes(list)[0]?.kids ?? []).filter(k => nth(k)[0])) }
}
