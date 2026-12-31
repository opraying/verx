// The menus of the platform: of `Ui.menu` below its button, and of `Ui.context_menu` where the pointer is. A browser has none that a page could fill, so this is one of ours, with the colors of
// the app. The page underneath hears nothing of it but what was chosen.
import { focusIn } from './ground.ts'
import type { Page } from './page.ts'
import { items, type Node, text } from './tree.ts'

/** The marks of ui/engine/host/protocol.blood. */
const LINE = '---', OPENS = '__menu', ENDS = '__end', MARKS = { off: '__disabled:', on: '__on:', keys: '__keys:', destroys: '__destroys:' } as const
export interface Entry { id: string, label: string, off: boolean, on: boolean, destroys: boolean, keys: string, inner: Entry[] | null }

/** Entries as they are written, one after the other; between `OPENS` and `ENDS` are those of a menu in the menu. Null is a line. */
export function entries(all: [string, string][]): (Entry | null)[] {
  let at = 0
  const read = (): (Entry | null)[] => {
    const out: (Entry | null)[] = []
    while (at < all.length) {
      let [id, label] = all[at++]!
      if (id === ENDS) break
      if (id === LINE) { out.push(null); continue }
      const e: Entry = { id, label, off: false, on: false, destroys: false, keys: '', inner: null }
      if (id === OPENS) { e.inner = read().filter(x => x !== null); out.push(e); continue }
      for (let more = true; more;) {
        more = false
        for (const [what, mark] of Object.entries(MARKS) as [keyof typeof MARKS, string][]) {
          if (!id.startsWith(mark)) continue
          id = id.slice(mark.length)
          more = true
          if (what === 'keys') { const end = id.indexOf('\n'); e.keys = id.slice(0, end); id = id.slice(end + 1) } else e[what] = true
        }
      }
      e.id = id
      out.push(e)
    }
    return out
  }
  return read()
}

const SIGNS: Record<string, string> = { ctrl: '⌃', alt: '⌥', shift: '⇧', cmd: '⌘' }, WORDS: Record<string, string> = { cmd: 'Ctrl', ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift' }
function keysOf(chord: string): string {
  const all = chord.split('+').filter(Boolean), last = all.at(-1) ?? '', key = last.length === 1 ? last.toUpperCase() : last[0]?.toUpperCase() + last.slice(1), held = all.slice(0, -1).map(k => k.toLowerCase())
  return /Mac|iPhone|iPad/.test(navigator.userAgent) ? Object.keys(SIGNS).filter(k => held.includes(k)).map(k => SIGNS[k]).join('') + key : [...held.map(k => WORDS[k] ?? k), key].join('+')
}

export class Menus {
  readonly #page: Page
  /** Those that are open, each in the one before it. */
  #open: { e: HTMLElement, by: HTMLElement | null }[] = []
  #chose: (id: string) => void = () => {}
  #back: Element | null = null
  readonly #rows = new WeakMap<Element, Entry>()
  /** Where the pointer was. */
  #seen: [number, number] | null = null
  /** Whose button closes it, instead of opening it again. */
  #of: Element | null = null

  constructor(page: Page) {
    this.#page = page
    const { root } = page.dom, { ends: signal } = page.ground
    document.addEventListener('pointermove', e => { if (!this.#open.length) this.#seen = [e.screenX, e.screenY] }, { capture: true, passive: true, signal })
    document.addEventListener('pointerdown', e => {
      if (!this.#open.length || e.composedPath().includes(this.#open[0]!.e)) return
      const again = this.#of !== null && e.composedPath().includes(this.#of)
      this.close()
      // The press that takes a menu away does nothing else.
      e.stopPropagation()
      e.preventDefault()
      const eat = (c: Event) => { c.stopPropagation(); c.preventDefault() }
      if (again || e.pointerType !== 'mouse' || e.button === 0) { addEventListener('click', eat, { capture: true, once: true }); addEventListener('pointerup', () => setTimeout(() => removeEventListener('click', eat, true)), { capture: true, once: true }) }
    }, { capture: true, signal })
    for (const name of ['blur', 'resize']) addEventListener(name, () => this.close(), { signal })
    root.addEventListener('wheel', () => this.close(), { passive: true })
  }
  get open(): boolean { return this.#open.length > 0 }

  /** The menu that a button of `Ui.menu` stands for. */
  button(n: Node): boolean {
    const e = this.#page.dom.at.get(n.uid), all = entries(items(n.props.items))
    if (!e || !all.length || n.props.disabled) return false
    // It marks what the button says, unless the app says it.
    const chosen = text(n.props.selected) || all.find(x => x && !x.inner && x.label && x.label === text(n.props.title))?.id
    for (const x of all) if (x && !x.inner && x.id === chosen && chosen) x.on = true
    const r = e.getBoundingClientRect(), rtl = getComputedStyle(e).direction === 'rtl'
    this.#show(all, rtl ? r.right : r.left, r.bottom + 4, r.top - 4, rtl, id => this.#page.tell(n.uid, { is: 'ChangeStr', 0: id }))
    this.#of = e
    e.setAttribute('aria-expanded', 'true')
    return true
  }
  /** The one of a node, at a point of the window. */
  at(n: Node, x: number, y: number): boolean {
    const all = entries(items(n.props.context_items))
    if (!all.length) return false
    this.#show(all, x, y, y, false, id => this.#page.tell(n.uid, { is: 'Custom', 0: 'context', 1: [{ is: 'Str', 0: id }] }))
    return true
  }
  /** That for what is selected, at a point of the window. */
  offer(all: (Entry | null)[], x: number, y: number, chose: (id: string) => void) {
    this.#show(all, x, y, y, false, chose)
    // What is selected has to stay so while its menu is used.
    this.#open[0]!.e.addEventListener('mousedown', e => e.preventDefault())
  }
  close() {
    if (!this.#open.length) return
    const had = this.#open[0]!.e.contains(focusIn(this.#open[0]!.e))
    for (const { e } of this.#open.reverse()) e.remove()
    this.#open = []
    this.#of?.removeAttribute('aria-expanded')
    this.#of = null
    if (had && this.#back instanceof HTMLElement && this.#back.isConnected) this.#back.focus({ preventScroll: true })
    this.#back = null
  }

  #show(all: (Entry | null)[], x: number, y: number, above: number, ends: boolean, chose: (id: string) => void) {
    this.close()
    this.#chose = chose
    this.#back = focusIn(this.#page.dom.root)
    this.#put(this.#made(all), null, x, y, above, ends)
  }
  /** At `x` and below `y`, or above `above` where there is more room; `ends` there instead of beginning. */
  #put(e: HTMLElement, by: HTMLElement | null, x: number, y: number, above: number, ends: boolean, other = x) {
    if (by) by.after(e); else (this.#page.ground.whole ? document.body : this.#page.ground.top).append(e)
    this.#open.push({ e, by })
    e.showPopover()
    const w = e.offsetWidth, h = e.offsetHeight, room = 8
    let left = ends ? x - w : x
    if (left + w > innerWidth - room) left = by ? other - w : innerWidth - room - w
    if (left < room) left = ends && by ? other : room
    const top = y + h <= innerHeight - room ? y : !by && above - h >= room ? above - h : Math.max(room, innerHeight - room - h)
    e.style.left = left + 'px'
    e.style.top = top + 'px'
    e.focus({ preventScroll: true })
  }
  #made(all: (Entry | null)[]): HTMLElement {
    const menu = document.createElement('div')
    menu.className = 'platform-menu'
    menu.role = 'menu'
    menu.popover = 'manual'
    menu.tabIndex = -1
    menu.dir = this.#page.ground.top.dir
    const marked = all.some(x => x?.on)
    for (const x of all) {
      const row = document.createElement('div')
      menu.append(row)
      if (!x) { row.role = 'separator'; continue }
      row.role = x.on ? 'menuitemcheckbox' : 'menuitem'
      row.tabIndex = -1
      if (x.on) row.ariaChecked = 'true'
      if (x.off) row.ariaDisabled = 'true'
      if (x.destroys) row.dataset.destroys = ''
      if (x.inner) { row.ariaHasPopup = 'menu'; row.ariaExpanded = 'false' }
      const part = (cls: string, words: string) => { const s = document.createElement('span'); s.className = cls; s.textContent = words; row.append(s); if (cls !== 'says') s.ariaHidden = 'true' }
      if (marked) part('mark', x.on ? '✓' : '')
      part('says', x.label)
      if (x.keys) part('keys', keysOf(x.keys))
      if (x.inner) part('more', '›')
      // A menu that comes up under a pointer that rests is not pointed at.
      row.addEventListener('pointermove', e => { const was = this.#seen; this.#seen = [e.screenX, e.screenY]; if (e.pointerType !== 'touch' && was && (was[0] !== e.screenX || was[1] !== e.screenY) && focusIn(menu) !== row) this.#to(row, x) })
      row.addEventListener('click', () => this.#take(row, x))
      this.#rows.set(row, x)
    }
    menu.addEventListener('contextmenu', e => e.preventDefault())
    menu.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch' && this.#open.at(-1)?.e === menu) menu.focus({ preventScroll: true }) })
    menu.addEventListener('keydown', e => { e.stopPropagation(); if (this.#key(menu, e)) e.preventDefault() })
    return menu
  }

  /** The row has the light: menus of its neighbors close, its own opens. */
  #to(row: HTMLElement, x: Entry, opens = true) {
    const menu = row.parentElement!, i = this.#open.findIndex(o => o.e === menu)
    if (this.#open[i + 1]?.by === row) return
    for (const o of this.#open.splice(i + 1).reverse()) { o.by!.ariaExpanded = 'false'; o.e.remove() }
    row.focus({ preventScroll: true })
    row.scrollIntoView({ block: 'nearest' })
    if (x.inner && opens && !x.off) this.#inner(row, x)
  }
  #inner(row: HTMLElement, x: Entry) {
    const r = row.getBoundingClientRect(), rtl = getComputedStyle(row).direction === 'rtl', made = this.#made(x.inner!)
    row.ariaExpanded = 'true'
    this.#put(made, row, rtl ? r.left : r.right, r.top - 4, r.top, rtl, rtl ? r.right : r.left)
    row.focus({ preventScroll: true })
  }
  #take(row: HTMLElement, x: Entry) {
    if (x.off) return
    if (x.inner) { this.#to(row, x); return }
    const chose = this.#chose
    this.close()
    chose(x.id)
  }
  #typed = ['', 0] as [string, number]
  #key(menu: HTMLElement, e: KeyboardEvent): boolean {
    const rows = [...menu.querySelectorAll<HTMLElement>(':scope > [role^=menuitem]:not([aria-disabled])')], at = focusIn(menu), i = rows.indexOf(at as HTMLElement), n = rows.length
    const go = (to: number) => { const r = rows[(to + n) % n]; if (r) this.#to(r, this.#rows.get(r)!, false); return true }
    const rtl = getComputedStyle(menu).direction === 'rtl', on = rtl ? 'ArrowLeft' : 'ArrowRight', back = rtl ? 'ArrowRight' : 'ArrowLeft', x = at ? this.#rows.get(at) : undefined
    switch (e.key) {
      case 'ArrowDown': return go(i + 1)
      case 'ArrowUp': return go(i < 0 ? n - 1 : i - 1)
      case 'Home': return go(0)
      case 'End': return go(n - 1)
      case 'Tab': case 'Escape': this.close(); return true
      case 'Enter': case ' ': if (x && !x.inner) { this.#take(at as HTMLElement, x); return true }
      // falls through: what has a menu opens it
      case on: if (x?.inner && !x.off) { this.#inner(at as HTMLElement, x); this.#open.at(-1)!.e.querySelector<HTMLElement>('[role^=menuitem]:not([aria-disabled])')?.focus() } return true
      case back: { const o = this.#open.at(-1)!; if (o.by) { this.#open.pop(); o.e.remove(); o.by.ariaExpanded = 'false'; o.by.focus() } return true }
    }
    if (e.key.length !== 1 || e.metaKey || e.ctrlKey) return true
    // Letters in quick succession are a word.
    const now = performance.now(), word = (now - this.#typed[1] < 700 ? this.#typed[0] : '') + e.key.toLowerCase(), from = word.length > 1 ? i : i + 1
    this.#typed = [word, now]
    const found = rows.map((_, k) => (Math.max(0, from) + k) % n).find(k => this.#rows.get(rows[k]!)!.label.toLowerCase().startsWith(word))
    return found === undefined || go(found)
  }
}
