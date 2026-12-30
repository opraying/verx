// What a node asks for once, when it appears or when the prop comes on: to be seen, to have the focus, to begin at its end.
import { unitsOf } from './inks.ts'
import type { Page } from './page.ts'
import { jump } from './jumps.ts'
import { type Node, text } from './tree.ts'

const STOPS = 'input:not(:disabled),textarea:not(:disabled),select:not(:disabled)'

export class Asks {
  readonly #page: Page
  #was = new Map<bigint, { reveal: unknown, autofocus: unknown }>()
  #named = new Map<string, bigint>()
  /** Those that stay at their end, and whether they are there. */
  readonly #tails = new Map<bigint, boolean>()

  constructor(page: Page) {
    this.#page = page
    page.dom.root.addEventListener('scroll', e => {
      const uid = page.dom.spec(e.target)?.uid
      if (uid && this.#tails.has(uid) && e.target instanceof Element) this.#tails.set(uid, atEnd(e.target))
    }, { capture: true, passive: true })
    // What becomes of a picture. These two do not bubble.
    for (const kind of ['load', 'error']) page.dom.root.addEventListener(kind, e => { if (e.target instanceof HTMLImageElement) this.#arrived(e.target) }, true)
  }

  /** Answers who wants the focus. */
  look(tree: Node): HTMLElement | undefined {
    const was = this.#was, now: typeof was = new Map(), focus: HTMLElement[] = [], dom = this.#page.dom
    this.#named = new Map()
    const tails = new Set<bigint>()
    const walk = (n: Node) => {
      const p = n.props, e = dom.at.get(n.uid)
      if (p.id) this.#named.set(text(p.id), n.uid)
      if (e && (p.reveal || p.autofocus)) {
        const before = was.get(n.uid)
        if (p.reveal && before?.reveal !== p.reveal) this.#reveal(e, p.reveal)
        if (p.autofocus && before?.autofocus !== p.autofocus && (p.autofocus !== 'keys' || this.#page.layers.keyed)) {
          const to = p.autofocus === 'within' ? e.querySelector<HTMLElement>(STOPS) ?? e.querySelector<HTMLElement>('button:not(:disabled),a[href],[tabindex="0"]') : e
          if (to) focus.push(to as HTMLElement)
        }
        now.set(n.uid, { reveal: p.reveal, autofocus: p.autofocus })
      }
      if (e && p.__tail) {
        tails.add(n.uid)
        const was = this.#tails.get(n.uid)
        // What appears is there at once, also with `scroll-smooth`, as `Scene.goes_smoothly` has it.
        if (was ?? p.__tail === 'opens') jump(e, () => e.scrollTo({ top: e.scrollHeight, behavior: was === undefined ? 'instant' : 'auto' }))
        this.#tails.set(n.uid, atEnd(e))
      }
      // One without a file, and one that a server wrote and that was there before the app.
      if (e instanceof HTMLImageElement && p.__awaits) queueMicrotask(() => { if (e.complete) this.#arrived(e) })
      n.kids.forEach(walk)
    }
    walk(tree)
    this.#was = now
    for (const uid of this.#tails.keys()) if (!tails.has(uid)) this.#tails.delete(uid)
    // The one that appeared last is on top.
    return focus.at(-1)
  }

  #arrived(e: HTMLImageElement) {
    const node = this.#page.dom.spec(e)?.node
    // Once for each picture.
    const of = e.getAttribute('src') ?? ''
    if (!node?.props.__awaits || this.#told.get(e) === of) return
    this.#told.set(e, of)
    // Whatever file it is, it is as large as the app knows it.
    const { width, height } = this.#page.assets.of(String(node.props.image_source ?? '')) ?? { width: e.naturalWidth, height: e.naturalHeight }
    this.#page.tell(node.uid, { is: 'Custom', 0: 'arrived', 1: e.naturalWidth ? [{ is: 'Num', 0: width }, { is: 'Num', 0: height }] : [] })
  }
  readonly #told = new WeakMap<Element, string>()

  #reveal(e: Element, how: unknown) {
    if (how === 'across') { show(e, true, 0, null); return }
    const at = /^to (\S+) /.exec(String(how))?.[1]
    show(e, false, 0, at === undefined || at === 'near' ? null : Number(at))
  }
  scrollTo(id: string, margin: number, at: number) { const e = this.#of(id); if (e) show(e, false, margin, at) }
  select(id: string, from: number, to: number) {
    const e = this.#of(id), field = e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement ? e : e?.querySelector<HTMLInputElement | HTMLTextAreaElement>('input,textarea')
    field?.focus({ preventScroll: true })
    if (field) { const at = unitsOf(field.value); field.setSelectionRange(at(from), at(to)) }
  }
  named(id: string): bigint | undefined { return this.#named.get(id) }
  #of(id: string): Element | undefined { const uid = this.named(id); return uid === undefined ? undefined : this.#page.dom.at.get(uid) }
}

const atEnd = (e: Element) => e.scrollTop + e.clientHeight >= e.scrollHeight - 1

/** Scrolls what is nearest around it and scrolls that way: to `at` of its height, 0 at the top, or as little as it takes. */
function show(e: Element, across: boolean, margin: number, at: number | null) {
  for (let up = e.parentElement; up; up = up.parentElement) {
    const looks = getComputedStyle(up), way = across ? looks.overflowX : looks.overflowY
    if (way !== 'auto' && way !== 'scroll') continue
    const own = e.getBoundingClientRect(), room = up.getBoundingClientRect()
    const [from, size, start, all] = across ? [own.left, own.width, room.left, up.clientWidth] : [own.top, own.height, room.top, up.clientHeight]
    const before = from - start - margin, after = before + size + 2 * margin - all
    const by = at !== null ? before - at * (all - size - 2 * margin) : before < 0 ? before : after > 0 ? Math.min(after, before) : 0
    if (by) jump(up, () => up.scrollBy(across ? { left: by } : { top: by }))
    return
  }
}