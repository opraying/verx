// Something is dragged from one node to another: ui/engine/host/drag_item.blood. `Drags` says when and where to.
import { around, over } from './drags.ts'
import { focusIn } from './ground.ts'
import type { Page } from './page.ts'
import { type Node, number, text } from './tree.ts'
import type { UiCoreHostEvent } from './wire.gen.ts'

type Args = Extract<UiCoreHostEvent, { is: 'Custom' }>[1]
const said = (how: string): Args[number] => ({ is: 'Str', 0: how })
const carried = (how: 'start' | 'end'): UiCoreHostEvent => ({ is: 'Custom', 0: 'drag_step', 1: [said(how)] })
/** With where in the target it is, and what it is once it is dropped. */
const atTarget = (how: 'over' | 'left' | 'dropped', at: [number, number] | null = null, ...words: string[]): UiCoreHostEvent =>
  ({ is: 'Custom', 0: 'drop_step', 1: [said(how), ...(at ?? []).map(n => ({ is: 'Num' as const, 0: n })), ...words.map(said)] })
/** `Takes`. */
const DROPS = 1, MOVES = 2
/** `keys`: no pointer moves it, as in ui/engine/host/drag_key.blood, and `at` and `inside` say nothing. `words`: what is read aloud of it. */
interface Carried { uid: bigint, kind: string, id: string, at: [number, number], inside: [number, number], over: bigint | null, keys: boolean, words: string[] }
const PICKED = 1, DROPPED = 2, BACK = 3

export class Carries {
  readonly #page: Page
  #now: Carried | null = null
  #images: HTMLElement[] = []
  /** What was dropped with the keyboard has the focus where it is then. */
  #landed: { uid: bigint, item: string } | null = null
  constructor(page: Page) {
    this.#page = page
    const { root } = page.dom
    // The picture is at a target, wherever that is scrolled to, and only as long as what it is of has the focus.
    root.addEventListener('scroll', () => { if (this.byKeys) this.#place() }, { capture: true, passive: true })
    root.addEventListener('focusout', () => { if (this.byKeys) queueMicrotask(() => { if (this.byKeys && this.#page.layers.focused !== this.#now!.uid) this.put(false) }) })
    // A browser may press a button as Space goes up, whatever became of it as it went down.
    root.addEventListener('keyup', e => { if (e.key === ' ' && this.#held) { this.#held = false; e.preventDefault() } })
  }
  #held = false
  get byKeys(): boolean { return this.#now?.keys === true }

  /** Whether `uid` is one that is carried. `at` is where the pointer is in the window, `inside` where in the node it went down. */
  start(uid: bigint, at: [number, number], inside: [number, number], keys = false): boolean {
    const item = this.#page.nodes(uid)[0]?.props.__drag_item
    if (item === undefined) return false
    const [kind = ''] = text(item).split('\n', 1)
    this.#now = { uid, kind, id: text(item).slice(kind.length + 1), at, inside, over: null, keys, words: [] }
    this.#landed = null
    this.#page.tell(uid, carried('start'))
    return true
  }
  move(at: [number, number]) {
    if (!this.#now) return
    this.#now.at = at
    this.#place()
    this.#seek(false)
  }
  end(at: [number, number], drops: boolean) {
    const c = this.#now
    if (!c) return
    c.at = at
    this.#finish(c, drops ? this.#taker(c) : null)
  }
  #finish(c: Carried, to: bigint | null) {
    this.#now = null
    if (c.over !== null && c.over !== to) this.#left(c.over)
    if (to !== null) this.#page.tell(to, atTarget('dropped', this.#in(c, to), c.kind, c.id))
    if (this.#page.dom.at.has(c.uid)) this.#page.tell(c.uid, carried('end'))
  }

  /** Where in this target it is: with the keyboard in its middle. */
  #in(c: Carried, to: bigint): [number, number] {
    if (!c.keys) return this.#page.within(to, ...c.at) ?? [0, 0]
    const e = this.#page.dom.at.get(to)
    return e instanceof HTMLElement ? [e.offsetWidth / 2, e.offsetHeight / 2] : [0, 0]
  }

  /** A key for what is moved with the keyboard, or for what can be. Whether it was. */
  key(e: KeyboardEvent, focus: bigint | null): boolean {
    if (e.metaKey || e.ctrlKey || e.altKey) return false
    const c = this.#now, space = e.key === ' '
    if (space) this.#held = true
    if (c?.keys) {
      if (e.key === 'Tab') this.#next(c, e.shiftKey)
      else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') this.#next(c, false)
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') this.#next(c, true)
      else if (e.key === 'Escape') this.put(false)
      else if (e.key === 'Enter' || space) { if (!e.repeat) this.put(true) }
      else return false
      return true
    }
    const own = focus === null ? undefined : this.#page.dom.at.get(focus)
    if (!space || c || e.repeat || focus === null || !own || this.#page.nodes(focus)[0]?.props.disabled || !(own.localName === 'button' || own.role === 'button') || !this.start(focus, [0, 0], [0, 0], true)) { this.#held = false; return false }
    return true
  }
  /** It is dropped on the target that it is at, or goes back. */
  put(drops: boolean) {
    const c = this.#now
    if (!c?.keys) return
    const to = drops && c.over !== null && this.#takes(c.over) ? c.over : null
    this.#say(c, to === null ? BACK : DROPPED, to)
    if (to !== null) this.#landed = { uid: c.uid, item: `${c.kind}\n${c.id}` }
    this.#finish(c, to)
    this.#page.poke()
  }
  #say(c: Carried, line: number, of: bigint | null = null) {
    const said = c.words[line], name = of === null ? '' : this.#called(of)
    if (said) this.#page.aloud.say(name ? `${said}: ${name}` : said)
  }
  /** As the app calls it, or the first words in it. */
  #called(uid: bigint): string {
    const label = text(this.#page.nodes(uid)[0]?.props['aria-label']), e = this.#page.dom.at.get(uid)
    if (label || !e) return label
    const all = document.createTreeWalker(e, NodeFilter.SHOW_TEXT)
    while (all.nextNode()) { const words = all.currentNode.textContent?.trim(); if (words) return words }
    return ''
  }
  #takes(uid: bigint): boolean { const p = this.#page.nodes(uid)[0]?.props; return !!p && !p.disabled && number(p.__drop_target) >= DROPS }
  /** On to the next target or the one before, round the ends. At first that is the one that comes after where it is from. */
  #next(c: Carried, back: boolean) {
    const { dom, layers, tree } = this.#page, from = dom.at.get(c.uid), within = layers.covering() ?? dom.root, all: bigint[] = []
    const walk = (n: Node) => {
      if (n.uid === c.uid) return
      const e = n.props.__drop_target === undefined ? undefined : dom.at.get(n.uid)
      if (e && within.contains(e) && this.#takes(n.uid) && !e.closest('[inert]') && e.checkVisibility({ visibilityProperty: true })) all.push(n.uid)
      n.kids.forEach(walk)
    }
    if (tree) walk(tree)
    if (!all.length || !from) return
    const at = c.over === null ? -1 : all.indexOf(c.over), first = all.filter(u => dom.at.get(u)!.compareDocumentPosition(from) & globalThis.Node.DOCUMENT_POSITION_FOLLOWING).length
    this.#lead(c, all[((at < 0 ? back ? first - 1 : first : at + (back ? -1 : 1)) + all.length) % all.length]!)
  }
  #lead(c: Carried, to: bigint | null) {
    const was = c.over
    if (was === to) return
    c.over = to
    if (was !== null) this.#left(was)
    if (to === null || this.#now !== c || c.over !== to) return
    this.#page.dom.at.get(to)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
    const name = this.#called(to)
    if (name) this.#page.aloud.say(name)
    this.#page.tell(to, atTarget('over', this.#in(c, to)))
  }

  /** What is under the pointer and scrolls, across or not. */
  view(across: boolean): Element | undefined {
    const c = this.#now
    return c ? [...around(this.#page.under(...c.at), this.#page.dom.root)].find(e => over(e, across)) : undefined
  }

  /** After the document shows `tree`: the targets know by now what comes, and what was carried may be gone. */
  look(tree: Node) {
    const c = this.#now
    this.#images = []
    if (this.#landed) this.#lands(tree)
    if (!c) return
    const { dom } = this.#page
    const walk = (n: Node) => { const e = n.props.__drag_image ? dom.at.get(n.uid) : undefined; if (e instanceof HTMLElement) this.#images.push(e); n.kids.forEach(walk) }
    walk(tree)
    if (!dom.at.has(c.uid) || this.#page.nodes(c.uid)[0]?.props.__drag_item === undefined) {
      this.#now = null
      this.#page.drags.lost()
      if (c.over !== null) this.#left(c.over)
      return
    }
    if (c.keys) {
      if (c.words.length < 2) { c.words = text(this.#page.nodes(c.uid)[0]?.props.__drag_words).split('\n'); this.#say(c, PICKED) }
      if (c.over !== null && !(dom.at.has(c.over) && this.#takes(c.over))) this.#lead(c, null)
      if (c.over === null) this.#next(c, false)
      this.#place()
      return
    }
    this.#place()
    this.#seek(true)
  }

  #lands(tree: Node) {
    const { uid, item } = this.#landed!, { dom } = this.#page
    if (dom.at.has(uid)) return
    const find = (n: Node): Element | undefined => { const e = text(n.props.__drag_item) === item ? dom.at.get(n.uid) : undefined; if (e) return e; for (const k of n.kids) { const found = find(k); if (found) return found } return undefined }
    const e = find(tree)
    if (!e) return
    this.#landed = null
    const on = focusIn(dom.root)
    if ((!on || on === document.body || on === this.#page.ground.top) && e instanceof HTMLElement) e.focus({ preventScroll: true })
  }
  #place() {
    const c = this.#now!
    let [left, top] = [c.at[0] - c.inside[0], c.at[1] - c.inside[1]]
    if (c.keys) {
      const b = this.#page.dom.at.get(c.over ?? c.uid)?.getBoundingClientRect(), own = this.#page.dom.at.get(c.uid)?.getBoundingClientRect()
      if (b && own) [left, top] = [b.left + (b.width - own.width) / 2, b.top + (b.height - own.height) / 2]
    }
    for (const e of this.#images) {
      const on = e.offsetParent, box = on?.getBoundingClientRect(), x = left - (box ? box.left + on!.clientLeft : 0), y = top - (box ? box.top + on!.clientTop : 0)
      e.style.translate = `${x}px ${y}px`
    }
  }
  #left(uid: bigint) { if (this.#page.dom.at.has(uid)) this.#page.tell(uid, atTarget('left')) }
  /** The innermost under the pointer that takes it. What is carried, and what is in it, does not. */
  #taker(c: Carried): bigint | null {
    const { dom } = this.#page, way = [...around(this.#page.under(...c.at), dom.root)].map(e => dom.specOf(e))
    for (const s of way.slice(way.findIndex(s => s?.uid === c.uid) + 1)) {
      const p = s?.node?.props
      if (s?.uid && p && !p.disabled && number(p.__drop_target) >= DROPS) return s.uid
    }
    return null
  }
  /** `shown`: nothing moved but what is shown, and then the same target hears nothing more. */
  #seek(shown: boolean) {
    const c = this.#now!, was = c.over, now = c.over = this.#taker(c)
    if (was !== null && was !== now) this.#left(was)
    // To hear of one may have ended it, or led it elsewhere.
    if (now === null || this.#now !== c || c.over !== now || was === now && (shown || number(this.#page.nodes(now)[0]?.props.__drop_target) !== MOVES)) return
    this.#page.tell(now, atTarget('over', this.#in(c, now)))
  }
}
