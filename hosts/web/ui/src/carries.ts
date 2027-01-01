// Something is dragged from one node to another: ui/engine/host/drag_item.blood. `Drags` says when and where to.
import { around, over } from './drags.ts'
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
interface Carried { uid: bigint, kind: string, id: string, at: [number, number], inside: [number, number], over: bigint | null }

export class Carries {
  readonly #page: Page
  #now: Carried | null = null
  #images: HTMLElement[] = []
  constructor(page: Page) { this.#page = page }

  /** Whether `uid` is one that is carried. `at` is where the pointer is in the window, `inside` where in the node it went down. */
  start(uid: bigint, at: [number, number], inside: [number, number]): boolean {
    const item = this.#page.nodes(uid)[0]?.props.__drag_item
    if (item === undefined) return false
    const [kind = ''] = text(item).split('\n', 1)
    this.#now = { uid, kind, id: text(item).slice(kind.length + 1), at, inside, over: null }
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
    const to = drops ? this.#taker(c) : null
    this.#now = null
    if (c.over !== null && c.over !== to) this.#left(c.over)
    if (to !== null) this.#page.tell(to, atTarget('dropped', this.#page.within(to, ...at) ?? [0, 0], c.kind, c.id))
    if (this.#page.dom.at.has(c.uid)) this.#page.tell(c.uid, carried('end'))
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
    this.#place()
    this.#seek(true)
  }

  #place() {
    const c = this.#now!
    for (const e of this.#images) {
      const on = e.offsetParent, box = on?.getBoundingClientRect(), x = c.at[0] - c.inside[0] - (box ? box.left + on!.clientLeft : 0), y = c.at[1] - c.inside[1] - (box ? box.top + on!.clientTop : 0)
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
    this.#page.tell(now, atTarget('over', this.#page.within(now, ...c.at) ?? [0, 0]))
  }
}
