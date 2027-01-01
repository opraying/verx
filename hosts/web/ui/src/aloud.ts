// `Ui.announces`: words that a screen reader says without being asked. They are not on the page, so they get a place of their own beside the app that is read whenever it changes. The node itself is no
// such place: everything that changes in it would be read, and for a page that is all there is.
import type { Ground } from './ground.ts'
import { type Node, text } from './tree.ts'

/** Until then an empty place has been seen empty: the same words once more are news only so. In milliseconds. */
const EMPTY = 60

export class Aloud {
  readonly #place = document.createElement('div')
  #was = new Map<bigint, string>()
  #wait: ReturnType<typeof setTimeout> | undefined
  #words: string[] = []

  constructor({ root, ends }: Ground) {
    this.#place.setAttribute('aria-live', 'polite')
    // Of the window, so that the page does not become longer by it.
    Object.assign(this.#place.style, { position: 'fixed', top: '0', left: '0', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap', pointerEvents: 'none' })
    root.after(this.#place)
    ends.addEventListener('abort', () => { clearTimeout(this.#wait); this.#place.remove() })
  }

  /** `quiet`: it was on the page already, and is read with that. */
  look(tree: Node, quiet: boolean) {
    const now = new Map<bigint, string>()
    // Of a list beside a letter the field says which one is lit, by `aria-activedescendant`: twice would be one word over the other.
    const lit = (n: Node): boolean => n.kids.some(k => !!k.props.chosen || lit(k))
    const walk = (n: Node) => { const said = text(n.props.__announce); if (said && !(n.props.__at_letter !== undefined && lit(n))) now.set(n.uid, said); n.kids.forEach(walk) }
    walk(tree)
    const fresh = quiet ? [] : [...now].filter(([uid, said]) => this.#was.get(uid) !== said).map(([, said]) => said)
    this.#was = now
    if (fresh.length) this.say(...fresh)
  }
  say(...words: string[]) {
    this.#words.push(...words)
    this.#place.textContent = ''
    clearTimeout(this.#wait)
    this.#wait = setTimeout(() => { this.#place.textContent = this.#words.join('. '); this.#words = [] }, EMPTY)
  }
}
