// One thing in two places, `Ui.shared`: what comes where another one with its name was, or is, flies there from it.
// A picture of it flies, in front of all that both places are in, and the thing itself is not seen for as long. The rules are those of ui/engine/host/marking.blood.
import type { Spec } from './element.ts'
import { type Box, calm, FLIGHT, paceOf, settle, type Pace } from './moves.ts'
import type { Style } from './style.ts'
import { text } from './tree.ts'

const LOOK = ['backgroundColor', 'borderColor', 'borderWidth', 'borderRadius', 'boxShadow'] as const
type Look = Record<(typeof LOOK)[number], string>
/** What is handed down to it where it is declared. */
const HANDED = ['color', 'font', 'letterSpacing', 'textAlign', 'direction', 'whiteSpace'] as const
interface Seen { name: string, uid: bigint, e: HTMLElement, spec: Spec, surface: HTMLElement, box: Box, look: Look, around: Set<Element>, fast: [number, number], page: [Element, Pace] | null }

const HIDDEN = 'data-flying'
/** Slower than this, in points a second, is no throw. */
const STILL = 20

/** Where `e` is in `within`, scrolled as it is and without what transforms do. */
export function boxIn(e: Element, within: Element): Box {
  // A drawing says nothing of where it lies, but what it is in does.
  if (!(e instanceof HTMLElement)) {
    const up = e.parentElement!, r = e.getBoundingClientRect(), p = up.getBoundingClientRect(), at = up === within ? { x: up.scrollLeft, y: up.scrollTop } : boxIn(up, within)
    return { x: at.x + r.x - p.x, y: at.y + r.y - p.y, width: r.width, height: r.height }
  }
  let x = 0, y = 0
  for (let n: HTMLElement | null = e; n && n !== within;) {
    x += n.offsetLeft
    y += n.offsetTop
    const up = n.offsetParent as HTMLElement | null
    if (up && up !== within) { x += up.clientLeft - up.scrollLeft; y += up.clientTop - up.scrollTop }
    n = up
  }
  return { x, y, width: e.offsetWidth, height: e.offsetHeight }
}
export const times = (css: string, by: number) => css.replace(/(-?[\d.]+)px/g, (_, n: string) => Number(n) * by + 'px')

export class Shares {
  readonly #root: HTMLElement
  readonly #style: Style
  /** As it was shown last. Who came later is later. */
  #last: Seen[] = []
  readonly #flights = new Map<Element, { picture: HTMLElement, hidden: Element[], within: Element }>()

  constructor(root: HTMLElement, style: Style) { this.#root = root; this.#style = style }

  /** Before the document changes. */
  before() { this.#last = this.#last.map(s => s.e.isConnected ? this.#look(s.name, s.uid, s.e, s.spec) : s) }

  #look(name: string, uid: bigint, e: HTMLElement, spec: Spec): Seen {
    const surface = e.parentElement?.closest<HTMLElement>('[popover]') ?? this.#root, around = new Set<Element>(), s = getComputedStyle(e)
    let page: Seen['page'] = null
    for (let n = e.parentElement; n; n = n.parentElement) {
      around.add(n)
      if (!page && n.hasAttribute('data-page')) { const pace = paceOf(n, ['transform', 'translate', 'scale', 'opacity', 'all']); if (pace) page = [n, pace] }
      if (n === surface) break
    }
    const look = Object.fromEntries(LOOK.map(k => [k, s[k]])) as Look, flight = this.#flights.get(e)
    let box = boxIn(e, surface), fast: [number, number] = [0, 0]
    if (flight) {
      const at = (): Box => { const p = surface.getBoundingClientRect(), r = flight.picture.getBoundingClientRect(); return { x: r.x - p.x - surface.clientLeft, y: r.y - p.y - surface.clientTop, width: r.width, height: r.height } }
      box = at()
      // How fast it is: where was it a moment ago?
      const plays = flight.picture.getAnimations(), back = 8
      for (const a of plays) a.currentTime = Number(a.currentTime ?? 0) - back
      const was = at()
      for (const a of plays) a.currentTime = Number(a.currentTime ?? 0) + back
      fast = [(box.x - was.x) / back * 1000, (box.y - was.y) / back * 1000]
    }
    return { name, uid, e, spec, surface, box, look, around, fast, page }
  }

  /** The document is as it is to be. What flies does not glide besides. */
  after(at: Map<bigint, Element>, specs: (e: Element) => Spec | undefined, resized: boolean): Set<Element> {
    const flown = new Set<Element>(), before = this.#last, now: Seen[] = []
    for (const [e, f] of this.#flights) if (!f.within.isConnected || !e.isConnected && !before.some(b => b.e === e)) this.#land(e)
    const here = new Map<bigint, [HTMLElement, Spec, string]>()
    for (const [uid, e] of at) { const s = specs(e), name = text(s?.node?.props.shared); if (name && e instanceof HTMLElement && e.checkVisibility()) here.set(uid, [e, s!, name]) }
    const stays = (b: Seen) => here.get(b.uid)?.[0] === b.e && here.get(b.uid)![2] === b.name
    // Who was there before stays before those who came later.
    for (const uid of new Set([...before.filter(b => here.has(b.uid)).map(b => b.uid), ...here.keys()])) { const [e, s, name] = here.get(uid)!; now.push(this.#look(name, uid, e, s)) }
    for (const n of now) {
      const same = before.filter(b => b.name === n.name), last = same.at(-1), own = same.find(b => b.uid === n.uid)
      if (!last || last === own) continue
      // It was there already: then only the one that went from above it is of interest, and only if nobody else came for that.
      if (own && (stays(last) || now.some(x => x.name === n.name && !before.some(b => b.uid === x.uid && b.name === x.name)))) continue
      if (last.surface !== n.surface || resized || calm()) continue
      flown.add(n.e)
      // Without the name it is something else now: of siblings without keys the next one has moved up into it.
      const was = specs(last.e)
      this.#fly(last, n, !was || at.get(was.uid!) !== last.e || text(was.node?.props.shared) === n.name)
    }
    this.#last = now
    return flown
  }

  #fly(old: Seen, now: Seen, stays: boolean) {
    const { e, spec } = now, place = spec.place!
    this.#land(old.e)
    this.#land(e)
    // Of two pages the one that comes or goes says how, and the thing itself before that.
    const own = paceOf(e, ['left', 'top', 'all']), page = now.page && old.page ? now.page[0] === old.page[0] ? null : now.page : now.page ?? old.page
    const pace = own ?? page?.[1] ?? settle(e)
    const [dx, dy] = [old.box.x - now.box.x, old.box.y - now.box.y], by = now.box.width ? old.box.width / now.box.width : 1
    const looks = LOOK.filter(k => old.look[k] !== now.look[k])
    const goes = Math.abs(dx) >= 1 || Math.abs(dy) >= 1 || Math.abs(old.box.width - now.box.width) >= 1 || Math.abs(old.box.height - now.box.height) >= 1
    if (!goes) { if (looks.length) e.animate([Object.fromEntries(looks.map(k => [k, old.look[k]])), {}], pace); return }

    let within: Element = this.#root
    for (const n of now.around) if (old.around.has(n)) { within = n; break }
    const picture = e.cloneNode(true) as HTMLElement, s = getComputedStyle(e), here = boxIn(e, within)
    for (const x of [picture, ...picture.querySelectorAll<HTMLElement>('*')]) { x.removeAttribute('data-u'); x.removeAttribute('id'); x.style.removeProperty('anchor-name') }
    for (const k of HANDED) picture.style[k] = s[k]
    if (place.part) picture.setAttribute('data-part', String(place.part))
    if (place.dark !== null) picture.setAttribute('data-tone', place.dark ? 'dark' : 'light')
    picture.setAttribute(FLIGHT, '')
    picture.inert = true
    Object.assign(picture.style, { position: 'absolute', inset: 'auto', left: here.x + 'px', top: here.y + 'px', width: here.width + 'px', height: here.height + 'px', minWidth: '0', minHeight: '0', maxWidth: 'none', maxHeight: 'none', margin: '0', boxSizing: 'border-box', gridArea: 'auto', transformOrigin: '0 0', zIndex: '2147483647', pointerEvents: 'none' })
    within.append(picture)
    const hidden: Element[] = [e, ...(stays && old.e !== e && old.e.isConnected ? [old.e] : [])]
    for (const x of hidden) x.setAttribute(HIDDEN, '')
    this.#flights.set(e, { picture, hidden, within })

    // What is in it is laid out for the end, and is seen as much larger or smaller as the box is.
    const plays = [picture.animate([{ scale: String(by), height: old.box.height / by + 'px', ...Object.fromEntries(looks.map(k => [k, times(old.look[k], k === 'boxShadow' ? 1 : 1 / by)])) }, { scale: '1', height: here.height + 'px' }], { ...pace, fill: 'backwards' })]
    const thrown = Math.hypot(...old.fast) > STILL ? this.#style.thrown(place, own ? text(spec.node!.props.class) : '', [dx, dy], old.fast) : null
    plays.push(thrown ? picture.animate(thrown.way.map(([x, y]) => ({ translate: `${x}px ${y}px` })), { duration: thrown.ms }) : picture.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], { ...pace, fill: 'backwards' }))
    void Promise.allSettled(plays.map(a => a.finished)).then(() => { if (this.#flights.get(e)?.picture === picture) this.#land(e) })
  }

  /** The flight to `e` is over: it is seen itself. */
  #land(e: Element) {
    const f = this.#flights.get(e)
    if (!f) return
    this.#flights.delete(e)
    f.picture.remove()
    for (const x of f.hidden) x.removeAttribute(HIDDEN)
  }
}
