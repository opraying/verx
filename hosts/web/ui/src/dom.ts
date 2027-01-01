// Makes a part of the document what the elements say, and touches nothing that is so already. What a server wrote is taken over the same way.
import { focusIn } from './ground.ts'
import type { Spec } from './element.ts'
import { INKS } from './inks.ts'
import { isLeaving } from './moves.ts'
import { LACKS } from './style.ts'

const SVG = 'http://www.w3.org/2000/svg'
type Drawn = HTMLElement | SVGElement
/** What lies in the document and is not declared. */
const apart = (e: Element) => isLeaving(e) || e.hasAttribute(INKS)

/** Puts a text in a field. The caret stays with its words, as in a window of ours: only what differs is another. */
function says(e: HTMLInputElement | HTMLTextAreaElement, next: string) {
  const was = e.value
  // Setting the same text would move the caret to the end.
  if (was === next) return
  // Some kinds of fields have no caret that a page may ask for.
  const from = e.selectionStart, to = e.selectionEnd, way = e.selectionDirection
  if (from === null || to === null || focusIn(e.getRootNode() as Document | ShadowRoot) !== e) { e.value = next; return }
  let start = 0, end = 0
  while (start < was.length && start < next.length && was[start] === next[start]) start++
  while (end < was.length - start && end < next.length - start && was.at(-1 - end) === next.at(-1 - end)) end++
  const moved = (at: number) => at <= start ? at : at >= was.length - end ? at + next.length - was.length : next.length - end
  // Another value makes the browser forget what there is to undo; what is put in as if it were typed is one step of it. The app knows of it, so nobody is told.
  if (e instanceof HTMLTextAreaElement) {
    const deaf = (x: Event) => x.stopPropagation(), more = next.slice(start, next.length - end)
    e.addEventListener('input', deaf)
    e.setSelectionRange(start, was.length - end)
    document.execCommand(more ? 'insertText' : 'delete', false, more)
    e.removeEventListener('input', deaf)
  }
  if (e.value !== next) e.value = next
  e.setSelectionRange(moved(from), moved(to), way ?? undefined)
}

export class Dom {
  #composing: Element | null = null
  /** The field in which an input method is in the middle of a word. Of one that is taken away meanwhile no browser says here that the word ended. */
  get composing(): Element | null { return this.#composing?.isConnected ? this.#composing : null }
  set composing(e: Element | null) { this.#composing = e }
  readonly root: HTMLElement
  /** The elements of the nodes, by `uid`. */
  readonly at = new Map<bigint, Drawn>()
  /** How often the document was changed. */
  changes = 0
  /** What a server wrote otherwise than it is declared here: that was seen, and then it was another. */
  readonly differs: string[] = []
  #taking: boolean
  /** What came with the last `show`, and whether a server wrote it, so that it may have been seen. */
  fresh: [Drawn, Spec][] = []
  taken = false
  /** What each element was made to be. One without is from a server, and its attributes are read. */
  readonly #was = new WeakMap<Element, Spec>()
  /** The element of a node, and the other way round. */
  readonly #node = new WeakMap<Element, Spec>()

  /** Whether an element that is declared no longer stays in the document for now. */
  readonly #stays: (e: Element, s: Spec | undefined) => boolean

  constructor(root: HTMLElement, stays: (e: Element, s: Spec | undefined) => boolean) { this.root = root; this.#stays = stays; this.#taking = root.firstElementChild !== null }

  /** What has the focus and all around it, in a browser that takes the focus from what is put elsewhere: then the others make way for it. */
  #held = new Set<Node>()

  show(all: Spec[]) {
    this.#held.clear()
    this.fresh = []
    this.taken = this.#taking
    const moves: boolean = 'moveBefore' in Element.prototype
    if (!moves) for (let n: Node | null = focusIn(this.root); n && n !== this.root; n = n.parentNode) this.#held.add(n)
    this.at.clear(); this.#kids(this.root, all, undefined, false); this.#taking = false
  }
  #note(e: Node, what: string) {
    this.changes++
    if (this.#taking) this.differs.push(`${e instanceof Element ? `<${e.localName} class="${e.getAttribute('class')?.split(' ')[0] ?? ''}" data-u="${e.getAttribute('data-u') ?? ''}">` : 'a text'}: ${what}`)
  }
  specOf(e: Element): Spec | undefined { return this.#node.get(e) }
  /** The nearest node around something in the document. What is on its way out is none. */
  spec(at: EventTarget | null): Spec | undefined {
    let found: Spec | undefined
    for (let e = at instanceof Element ? at : at instanceof Text ? at.parentElement : null; e && e !== this.root; e = e.parentElement) { if (isLeaving(e)) return undefined; const s = this.#node.get(e); if (s?.uid) found ??= s }
    return found
  }

  #kids(parent: Element, all: Spec[], text: string | undefined, svg: boolean) {
    const keep = new Set<ChildNode>()
    const on = (n: ChildNode | null) => { while (n instanceof Element && apart(n)) n = n.nextSibling; return n }
    const named = new Map<string, Element>(), loose: Element[] = [], wanted = new Set(all.map(s => s.attrs['data-u']))
    for (const e of [...parent.children]) {
      const u = e.getAttribute('data-u')
      if (apart(e)) continue
      if (!u) loose.push(e)
      else if (wanted.has(u)) named.set(u, e)
      else { if (!this.#stays(e, this.#node.get(e))) e.remove(); this.#note(e, 'too much') }
    }
    let next = on(parent.firstChild)
    if (text) {
      if (next?.nodeType !== 3) { const t = document.createTextNode(text); parent.insertBefore(t, next); next = t; this.#note(parent, `the text ${text.slice(0, 40)} is missing`) }
      else if ((next as Text).data !== text) { this.#note(parent, `${(next as Text).data.slice(0, 40)} is ${text.slice(0, 40)}`); (next as Text).data = text }
      keep.add(next)
      next = on(next.nextSibling)
    }
    for (const s of all) {
      const u = s.attrs['data-u'], inSvg = svg || s.tag === 'svg'
      let made = false
      let e = u ? named.get(u) : loose.shift()
      if (e && (e.localName !== s.tag || keep.has(e) || s.tag === 'iframe' && ['src', 'srcdoc', 'sandbox'].some(k => (this.#was.has(e!) ? this.#was.get(e!)!.attrs[k] : e!.getAttribute(k)) != s.attrs[k]))) e = undefined
      if (!e || this.#taking) made = true
      if (!e) { e = inSvg ? document.createElementNS(SVG, s.tag) : document.createElement(s.tag); this.#note(parent, `<${s.tag}> is missing`) }
      keep.add(e)
      this.#attrs(e, s)
      if (e === next) next = on(e.nextSibling)
      else if (this.#held.has(e) && e.parentNode === parent) {
        const behind = e.nextSibling
        for (let n = next; n && n !== e;) { const after: ChildNode | null = n.nextSibling; parent.insertBefore(n, behind); n = after }
        next = on(e.nextSibling)
        this.#note(e, 'put elsewhere')
      } else { this.#put(parent, e, next); this.#note(e, 'put elsewhere') }
      if (s.tag !== 'textarea' && !s.foreign) this.#kids(e, s.kids, s.text, inSvg && s.tag !== 'foreignObject')
      this.#after(e, s)
      this.#node.set(e, s)
      if (s.uid) this.at.set(s.uid, e as Drawn)
      if (made && s.waits) this.fresh.push([e as Drawn, s])
    }
    for (let e = parent.firstChild; e;) { const after: ChildNode | null = e.nextSibling; if (!keep.has(e) && !(e instanceof Element && apart(e))) { e.remove(); this.#note(e, `${e.textContent?.slice(0, 40)} is too much`) }; e = after }
  }

  /** Somebody changed what a field shows, and the app knows. If it says the same as before, no frame tells of it, and the field shows that again. */
  settle(e: Element) { const s = this.#was.get(e); if (s && e.isConnected) this.#after(e, s) }

  /** Another element for this node, with some attributes that are not the declared ones. The next frame leaves them as they are. */
  renew(uid: bigint, attrs: Record<string, string>, instead: string[]) {
    const old = this.at.get(uid), s = old && this.#was.get(old)
    if (!old || !s) return
    const e = document.createElement(s.tag)
    for (const k in s.attrs) if (!instead.includes(k)) e.setAttribute(k, s.attrs[k]!)
    for (const k in attrs) e.setAttribute(k, attrs[k]!)
    old.replaceWith(e)
    this.#was.set(e, s)
    this.#node.set(e, s)
    this.at.set(uid, e)
  }

  /** What moves keeps its state where the browser can do that: the focus, how far it is scrolled, a film that plays. */
  #put(parent: Element, e: Element, before: ChildNode | null) {
    if (e.isConnected && parent.isConnected && 'moveBefore' in parent) (parent as Element & { moveBefore(e: Element, before: ChildNode | null): void }).moveBefore(e, before)
    else parent.insertBefore(e, before)
  }

  /** The address of what is only in memory here is known to nobody who writes a page. */
  #attrs(e: Element, s: Spec) {
    const was = this.#was.get(e)?.attrs ?? Object.fromEntries([...e.attributes].map(a => [a.name, a.value]))
    // Its rules are not there yet. It looks as it did, by those of the server for example, rather than like nothing.
    if (was.class && s.attrs.class?.split(' ').at(-1) === LACKS) s = { ...s, attrs: { ...s.attrs, class: was.class } }
    // When a picture is asked for is up to whoever wrote the page: `ui/html/element.blood`.
    for (const k in was) if (!(k in s.attrs) && k !== 'loading' && k !== 'fetchpriority') { e.removeAttribute(k); this.#note(e, `${k} is too much`) }
    for (const k in s.attrs) if (was[k] !== s.attrs[k]) { if (!s.attrs[k]!.startsWith('blob:')) this.#note(e, `${k} is ${was[k] ?? 'missing'}, and here ${s.attrs[k]}`); e.setAttribute(k, s.attrs[k]!) }
    this.#was.set(e, s)
  }

  /** What an attribute only says for the beginning. */
  #after(e: Element, s: Spec) {
    if (e instanceof HTMLInputElement && e.type === 'checkbox') e.checked = 'checked' in s.attrs
    else if (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement) { if (e !== this.composing) says(e, s.attrs.value ?? '') }
    if (e instanceof HTMLElement && s.attrs.popover && e.isConnected && !e.matches(':popover-open')) e.showPopover()
  }
}
