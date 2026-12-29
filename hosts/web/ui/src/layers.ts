// Popovers, dialogs and the focus, by the rules of ui/engine/host/focus.blood and popover.blood: a popover leaves the focus where it is, a dialog takes it, and what closes gives it back.
import { focusIn } from './ground.ts'
import type { Page } from './page.ts'
import type { Node } from './tree.ts'

const KEY = 2
const FIELDS = 'input:not(:disabled),textarea:not(:disabled),select:not(:disabled)'
const STOPS = `${FIELDS},button:not(:disabled),a[href],[tabindex="0"]`
export const isField = (e: unknown): e is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement => e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement || e instanceof HTMLSelectElement

/** As on a Mac: what is in a field is selected when the focus comes by itself. */
function enter(e: HTMLElement | SVGElement) {
  if (e === focusIn(e)) return
  e.focus({ preventScroll: true })
  if (e instanceof HTMLInputElement) e.select()
  else if (e instanceof HTMLTextAreaElement) e.setSelectionRange(e.value.length, e.value.length)
}

export class Layers {
  readonly #page: Page
  /** Those that are open, the one opened last at the end. */
  #popovers: Node[] = []
  #dialogs: Node[] = []
  /** What had the focus when one of them opened. */
  readonly #returns = new Map<bigint, bigint | null>()
  #lately: bigint | null = null
  #ringed = new Set<HTMLElement>()
  /** Where the arrows were last, in each group. */
  readonly #walked = new Map<bigint, bigint>()
  /** The last thing the user did was a key. */
  keyed = false

  constructor(page: Page) { this.#page = page }
  get #active(): Element | null { return focusIn(this.#page.dom.root) }

  get focused(): bigint | null { return this.#page.dom.spec(this.#active)?.uid ?? null }
  #way(uid: bigint): bigint[] { return this.#page.way(uid).map(h => h.uid) }

  /** The document shows `tree` now; `had` is what had the focus before. */
  look(tree: Node, had: bigint | null, asked: HTMLElement | undefined) {
    const popovers = new Map<bigint, Node>(), dialogs = new Map<bigint, Node>(), groups: Node[] = []
    const walk = (n: Node, group: boolean) => {
      if (n.kind === 'popover') { popovers.set(n.uid, n); group = false }
      if (n.props.__modal === true) dialogs.set(n.uid, n)
      if (n.props.walks && !group) { groups.push(n); group = true }
      for (const k of n.kids) walk(k, group)
    }
    walk(tree, false)
    const order = (was: Node[], now: Map<bigint, Node>) => [...was.filter(n => now.has(n.uid)).map(n => now.get(n.uid)!), ...[...now.values()].filter(n => !was.some(w => w.uid === n.uid))]
    const fresh = [...dialogs.values()].filter(n => !this.#dialogs.some(d => d.uid === n.uid))
    this.#popovers = order(this.#popovers, popovers)
    this.#dialogs = order(this.#dialogs, dialogs)
    for (const n of [...popovers.keys(), ...dialogs.keys()]) if (!this.#returns.has(n)) this.#returns.set(n, had)
    // Of several that close at once the outermost counts.
    let back: bigint | null = null
    for (const [n, before] of [...this.#returns].reverse()) if (!popovers.has(n) && !dialogs.has(n)) { back = before ?? back; this.#returns.delete(n) }
    this.#rove(groups)

    const top = this.#dialogs.at(-1), within = top && this.#page.dom.at.get(top.uid)
    if (asked && (!within || within.contains(asked))) { enter(asked); return }
    if (fresh.length && within) {
      if (within.contains(this.#active)) return
      const touch = matchMedia('(pointer: coarse)').matches
      const first = touch ? null : within.querySelector<HTMLElement>(FIELDS) ?? (this.keyed ? within.querySelector<HTMLElement>(STOPS) : null)
      if (first) enter(first)
      else { const f = this.#active; if (f instanceof HTMLElement) f.blur() }
      return
    }
    if (back !== null && this.focused === null) {
      const e = this.#page.dom.at.get(back)
      if (e && (!within || within.contains(e))) e.focus({ preventScroll: true })
    }
  }

  /** Several controls that are one stop for Tab: what has the focus, had it last, is chosen, or the first. */
  #rove(groups: Node[]) {
    const now = new Set<HTMLElement>()
    for (const g of groups) {
      const ring = this.#ring(g.uid)
      const uids = ring.map(e => this.#page.dom.spec(e)?.uid)
      const last = this.#walked.get(g.uid)
      let at = ring.indexOf(this.#active as HTMLElement)
      if (at < 0 && last !== undefined) at = uids.indexOf(last)
      if (at < 0) at = ring.findIndex(e => e.hasAttribute('data-checked') && e.role !== 'checkbox' && e.role !== 'switch')
      ring.forEach((e, i) => { if (i !== Math.max(0, at)) now.add(e) })
    }
    for (const e of this.#ringed) if (e.isConnected && !now.has(e)) { const own = this.#page.dom.spec(e)?.attrs.tabindex; if (own === undefined) e.removeAttribute('tabindex'); else e.setAttribute('tabindex', own) }
    for (const e of now) if (e.getAttribute('tabindex') !== '-1') e.setAttribute('tabindex', '-1')
    this.#ringed = now
  }
  #ring(group: bigint): HTMLElement[] {
    const e = this.#page.dom.at.get(group), surface = e?.closest('[popover]') ?? null
    if (!e) return []
    // Those this made no stop of Tab are still stops for the arrows.
    return [...e.querySelectorAll<HTMLElement>(`${STOPS},[tabindex="-1"]`)].filter(x => (x.closest('[popover]') ?? null) === surface && !x.closest('[data-leaving]') && (this.#ringed.has(x) ? Number(this.#page.dom.spec(x)?.attrs.tabindex ?? 0) >= 0 : x.tabIndex >= 0) && x.checkVisibility())
  }
  walk(e: KeyboardEvent): boolean {
    const f = this.#active
    if (!(f instanceof HTMLElement) || isField(f) || e.metaKey || e.ctrlKey || e.altKey) return false
    const uid = this.focused
    if (uid === null) return false
    let group: Node | undefined
    for (const h of this.#page.nodes(uid).slice(1)) { if (h.props.walks) group = h; if (h.kind === 'popover') break }
    if (!group) return false
    const ring = this.#ring(group.uid), i = ring.indexOf(f), n = ring.length
    if (i < 0) return false
    const way = group.props.walks, on = getComputedStyle(f).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight'
    let to: number
    if (e.key === 'Home') to = 0
    else if (e.key === 'End') to = n - 1
    else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && way !== 'y') to = (i + (e.key === on ? 1 : n - 1)) % n
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && way !== 'x') to = (i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n
    else return false
    ring[to]!.focus()
    return true
  }

  /** The focus went to `now`: popovers of what had it close, the suggestions of a field for example, unless it goes into one. */
  went(now: bigint) {
    const from = this.#lately
    this.#lately = now
    const is = this.#way(now)
    for (const n of this.#page.nodes(now)) if (n.props.walks) this.#walked.set(n.uid, now)
    if (from === null || from === now) return
    const was = this.#way(from)
    for (const p of [...this.#popovers].reverse()) {
      const anchor = this.#anchor(p)
      if (!was.includes(anchor) || is.includes(anchor) || is.includes(p.uid)) return
      this.#dismiss(p)
    }
  }

  #anchor(p: Node): bigint {
    const up = this.#page.nodes(p.uid)[1]
    let found = up?.uid ?? 0n
    for (const k of up?.kids ?? []) { if (k.uid === p.uid) break; if (k.kind !== 'popover' && k.portal === null && k.uid && this.#page.dom.at.get(k.uid)?.checkVisibility()) found = k.uid }
    return found
  }
  #dismiss(n: Node): boolean { return this.#page.tell(n.uid, { is: 'Dismiss' }) }

  /** A press closes the popovers it is not in, innermost first. Whether it is used up: the button of an open one closes it, and must not open it again. */
  pressed(uid: bigint | null, on: EventTarget | null): boolean {
    const way = uid === null ? [] : this.#way(uid)
    const surface = this.#popovers.findLast(p => way.includes(p.uid))
    let used = false
    for (const p of [...this.#popovers].reverse()) {
      if (way.includes(p.uid)) break
      const anchored = way.includes(this.#anchor(p))
      if (anchored && (isField(on) || surface)) break
      if (this.#dismiss(p) && anchored && !p.props.hint) used = true
    }
    return used
  }
  /** For Escape. */
  close(): boolean {
    const top = this.#popovers.at(-1), dialog = this.#dialogs.at(-1)
    if (dialog && !(top && this.#way(top.uid).includes(dialog.uid))) return this.#dismiss(dialog)
    return top !== undefined && this.#dismiss(top)
  }
  closeAll() { for (const p of [...this.#popovers].reverse()) this.#dismiss(p) }

  /** The popover that hears of a key before what has the focus, as a menu does. */
  listening(): bigint | null {
    const dialog = this.#dialogs.at(-1), f = this.focused
    for (const p of [...this.#popovers].reverse()) {
      if (p.props.hint || !(Number(p.props.events ?? 0) & KEY)) continue
      if (dialog && !this.#way(p.uid).includes(dialog.uid)) return null
      const inside = f !== null && this.#way(f).includes(p.uid)
      return inside ? null : p.uid
    }
    return null
  }
  /** Who hears of a key if nobody has the focus: of a dialog what is in the middle. */
  /** The dialog on top of everything, if there is one. */
  covering(): Element | undefined { const top = this.#dialogs.at(-1); return top && this.#page.dom.at.get(top.uid) }
  outermost(): bigint | null {
    const from = this.#dialogs.at(-1) ?? this.#page.tree
    let n = from?.kids[0]
    while (n && !n.uid) n = n.kids[0]
    return n?.uid ?? null
  }
}
