// Controls that an app brings itself: `u.own` in the app, an element here. What the app shows is a value with a type, and what the control says another; the types and their bytes are
// written from those of Blood by `scripts/web.py types`. Whatever is written for the browser can be such an element, also a component of React or Vue inside of one.
//
//     class Rating extends HTMLElement {
//       set look(look: Look) { … }                                                      // at first, and whenever it is another
//       …  this.dispatchEvent(new CustomEvent<Said>('said', { detail: { is: 'Rated', 0: 4 } }))
//     }
//     own(KIND, Rating)
import { Reader, Writer } from './bytes.ts'
import type { Page } from './page.ts'
import { type Node, text } from './tree.ts'

/** The name of a control, the number of its two types, and their bytes. */
export interface Kind<Look, Said> { name: string, shape: bigint, look(r: Reader): Look, said(w: Writer, x: Said): void }
export interface Ways {
  /** While it has the keyboard every key without Command is its own, as for a map or an editor. */
  keys?: boolean
  /** It is as large as what is in it where the app does not say. Otherwise it is 300 by 150 then, as an `iframe`. */
  sizes?: boolean
}
interface Made { kind: Kind<never, never>, tag: string, ways: Ways }
type Control = HTMLElement & { look: unknown }

const PREFIX = 'own:', SAID = '__own_said'
const makers = new Map<string, Made>()

/** Registers it, before the app begins: `dev.example.map` is the element `dev-example-map`. */
export function own<Look, Said>(kind: Kind<Look, Said>, element: CustomElementConstructor & { prototype: HTMLElement & { look: Look } }, ways: Ways = {}) {
  const tag = kind.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  if (!/^[a-z][a-z0-9]*-/.test(tag)) throw new Error(`"${kind.name}" has to begin with a letter and have a point in it, as dev.example.map`)
  // Another app on this page may have brought the same one.
  if (!customElements.get(tag)) customElements.define(tag, element)
  makers.set(kind.name, { kind: kind as unknown as Made['kind'], tag, ways })
}

const parted = (kind: string): [string, string] => { const [name = '', shape = ''] = kind.slice(PREFIX.length).split('#'); return [name, shape] }
export const isOwn = (kind: string) => kind.startsWith(PREFIX)
function maker(kind: string): Made | string {
  const [name, shape] = parted(kind), made = makers.get(name)
  if (!made) return `nothing here makes the control "${name}": register its element with own(), or ask u.has_own first`
  return String(made.kind.shape) === shape ? made : `the control "${name}" is here in another version: scripts/web.py types writes its types anew`
}
export const hasOwn = (kind: string) => typeof maker(kind) !== 'string'

export class Owns {
  readonly #page: Page
  readonly #values: Map<bigint, Uint8Array>
  /** The number of the value each box shows. */
  readonly #shown = new WeakMap<Element, bigint>()
  readonly #told = new Set<string>()

  constructor(page: Page, values: Map<bigint, Uint8Array>) { this.#page = page; this.#values = values }

  /** After each frame: in the box of the node is the element, and it has the value. */
  look(n: Node) {
    if (isOwn(n.kind)) this.#look(n)
    for (const k of n.kids) this.look(k)
  }
  #look(n: Node) {
    const box = this.#page.dom.at.get(n.uid), number = BigInt(n.props.belonging as number | bigint ?? 0), bytes = this.#values.get(number)
    if (!box || this.#shown.get(box) === number) return
    this.#shown.set(box, number)
    const made = maker(n.kind)
    if (typeof made === 'string') {
      if (!this.#told.has(made)) { this.#told.add(made); console.warn(made) }
      // Whoever works on it sees where it would be.
      if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) box.setAttribute('data-missing', parted(n.kind)[0])
      return
    }
    if (!bytes) return
    let look: unknown
    try { const r = new Reader(bytes); look = made.kind.look(r); r.done() } catch (e) { console.error(`"${made.kind.name}" was given what is no value of it`, e); return }
    let e = box.firstElementChild as Control | null
    if (!e) {
      e = document.createElement(made.tag) as Control
      e.addEventListener('said', said => {
        const w = new Writer()
        made.kind.said(w, (said as CustomEvent).detail as never)
        said.stopPropagation()
        this.#page.tell(n.uid, { is: 'Custom', 0: SAID, 1: [{ is: 'Bytes', 0: w.done() }] })
      })
      if (made.ways.sizes) box.setAttribute('data-sizes', '')
      // It has its first value before it is in the page.
      e.look = look
      box.append(e)
    } else e.look = look
  }

  /** Whether the keyboard is with one that wants every key. */
  static wantsKeys(page: Page, e: Element | null): boolean {
    const n = page.dom.spec(e)?.node, made = n && isOwn(n.kind) ? maker(n.kind) : ''
    return typeof made !== 'string' && made.ways.keys === true
  }
}
