// Says when an element has come to rest, and when something that was in it is gone. The rules are those of ui/engine/host/ends.blood.
import type { Page } from './page.ts'
import { GLIDES } from './ways.ts'

const HANDLES_ENDS = 65536
/** What has an end that is told: what the style sheet moves, and the way to another place. */
const under = (e: Element) => e.getAnimations().filter(a => a instanceof CSSTransition || a.id === GLIDES)

export class Ends {
  readonly #page: Page
  /** Those that are on their way. */
  readonly #on = new Set<Element>()
  #asked = false

  constructor(page: Page) {
    this.#page = page
    const { tree } = page.ground
    tree.addEventListener('transitionrun', e => { if (e.target instanceof Element && !(e as TransitionEvent).pseudoElement && this.#heard(e.target) !== undefined) this.#on.add(e.target) })
    // One that is turned round is cancelled, and by then another one runs.
    for (const kind of ['transitionend', 'transitioncancel']) tree.addEventListener(kind, e => { if (e.target instanceof Element) this.#rests(e.target) })
  }

  /** After each frame: those that begin to glide, of which no event tells. */
  look() {
    for (const [uid, e] of this.#page.dom.at) {
      if (!this.#hears(uid)) continue
      for (const a of e.getAnimations()) if (a.id === GLIDES) { this.#on.add(e); void Promise.allSettled([a.finished]).then(() => this.#rests(e)) }
    }
  }
  /** What had this name and was in `uid` is through with its way out. */
  gone(uid: bigint | undefined, id: string) {
    // It may be so in the middle of a frame.
    if (uid !== undefined) queueMicrotask(() => { if (this.#hears(uid)) this.#page.tell(uid, { is: 'Custom', 0: 'gone', 1: [{ is: 'Str', 0: id }] }) })
  }

  #hears(uid: bigint): boolean { const e = this.#page.dom.at.get(uid); return !!e && (Number(this.#page.dom.specOf(e)?.node?.props.events ?? 0) & HANDLES_ENDS) !== 0 }
  #heard(e: Element): bigint | undefined { const uid = this.#page.dom.specOf(e)?.uid; return uid !== undefined && this.#page.dom.at.get(uid) === e && this.#hears(uid) ? uid : undefined }
  /** After a slow frame the beginning and the end of each property come one after the other, all before the next frame is drawn: only then is it known. */
  #rests(e: Element) {
    if (this.#asked || !this.#on.has(e)) return
    this.#asked = true
    requestAnimationFrame(() => {
      this.#asked = false
      const still = [...this.#on].filter(e => !under(e).length)
      for (const e of still) this.#on.delete(e)
      for (const e of still) { const uid = this.#heard(e); if (uid !== undefined) this.#page.tell(uid, { is: 'Custom', 0: 'ended', 1: [] }) }
    })
  }
}
