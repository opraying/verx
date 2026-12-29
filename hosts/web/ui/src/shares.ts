// One thing in two places, `Ui.shared`: what comes where another one with its name was, or is, flies there from it.
// A picture of it flies, in front of all that both places are in, and the thing itself is not seen for as long. The rules are those of ui/engine/host/marking.blood.
import type { Spec } from './element.ts'
import { type Box, calm, FLIGHT, paceOf, settle, type Pace } from './moves.ts'
import type { Style } from './style.ts'
import { text } from './tree.ts'
import { numbers, taking } from './ways.ts'

const LOOK = ['backgroundColor', 'borderColor', 'borderWidth', 'borderRadius', 'boxShadow'] as const
type Look = Record<(typeof LOOK)[number], string>
/** What is handed down to it where it is declared. */
const HANDED = ['color', 'font', 'letterSpacing', 'textAlign', 'direction', 'whiteSpace'] as const
interface Seen { name: string, uid: bigint, e: HTMLElement, spec: Spec, surface: HTMLElement, at: Seat, look: Look, around: Set<Element>, fast: [number, number, number], page: [Element, Pace] | null }

/** How something is seen: the middle of it, its size and by how many degrees it is turned. What leans or is raised by its class is so from the first moment to the last. */
interface Seat { x: number, y: number, width: number, height: number, turn: number }

const HIDDEN = 'data-flying'
/** No thicker than this, and with nothing in it, it is a line. */
const LINE = 4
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
export const times = (css: string, by: number) => css.replace(/(-?[\d.]+(?:e[-+]?\d+)?)px/g, (_, n: string) => Number(n) * by + 'px')

/** What is so many times as large as it is written. */
const lookOf = (s: CSSStyleDeclaration, by: number) => Object.fromEntries(LOOK.map(k => [k, by === 1 || k === 'boxShadow' ? s[k] : times(s[k], by)])) as Look
function seatOf(e: HTMLElement, within: Element, s: CSSStyleDeclaration): Seat {
  const b = boxIn(e, within), [x = 0, y = 0] = numbers(s.translate, [b.width, b.height]) ?? [], [across = 1, down = across] = numbers(s.scale, [1, 1]) ?? []
  return { x: b.x + b.width / 2 + x, y: b.y + b.height / 2 + y, width: b.width * across, height: b.height * down, turn: numbers(s.rotate, [1, 1])?.[0] ?? 0 }
}

/** Where the corner of a box as wide as `laid` goes for it to be seen as `at` says, how many times as large it is, and how high before that. */
function cornered(at: Seat, laid: Box) {
  const by = laid.width ? at.width / laid.width : 1, a = at.turn * Math.PI / 180, x = at.width / 2, y = at.height / 2
  return { by, turn: at.turn, height: by ? at.height / by : laid.height, x: at.x - laid.x - (x * Math.cos(a) - y * Math.sin(a)), y: at.y - laid.y - (x * Math.sin(a) + y * Math.cos(a)) }
}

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
    const flight = this.#flights.get(e)
    let look = lookOf(s, 1), at = seatOf(e, surface, s), fast: Seen['fast'] = [0, 0, 0]
    if (flight) {
      const f = getComputedStyle(flight.picture), seen = (): Seat => {
        const p = surface.getBoundingClientRect(), r = flight.picture.getBoundingClientRect(), [k = 1, down = k] = numbers(f.scale, [1, 1]) ?? []
        return { x: r.x + r.width / 2 - p.x - surface.clientLeft, y: r.y + r.height / 2 - p.y - surface.clientTop, width: parseFloat(f.width) * k, height: parseFloat(f.height) * down, turn: numbers(f.rotate, [1, 1])?.[0] ?? 0 }
      }
      at = seen()
      look = lookOf(f, numbers(f.scale, [1, 1])?.[0] ?? 1)
      // How fast it is: where was it a moment ago?
      const plays = flight.picture.getAnimations(), back = 8
      for (const a of plays) a.currentTime = Number(a.currentTime ?? 0) - back
      const was = seen()
      for (const a of plays) a.currentTime = Number(a.currentTime ?? 0) + back
      fast = [(at.x - was.x) / back * 1000, (at.y - was.y) / back * 1000, (at.width - was.width) / back * 1000]
    }
    return { name, uid, e, spec, surface, at, look, around, fast, page }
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
    // A picture is as large as the thing is laid out, and turns and grows from its corner.
    const laid = boxIn(e, now.surface), from = cornered(old.at, laid), to = cornered(now.at, laid), [dx, dy] = [from.x - to.x, from.y - to.y]
    // A line has nothing in it that could be stretched, so that its other side needs no layout.
    const line = !e.childNodes.length && Math.min(laid.width, laid.height) <= LINE, down = (at: Seat, by: number) => line && laid.height ? at.height / laid.height : by, [high, low] = [down(old.at, from.by), down(now.at, to.by)]
    const looks = LOOK.filter(k => old.look[k] !== now.look[k])
    const goes = Math.abs(old.at.x - now.at.x) >= 1 || Math.abs(old.at.y - now.at.y) >= 1 || Math.abs(old.at.width - now.at.width) >= 1 || Math.abs(old.at.height - now.at.height) >= 1 || Math.abs(from.turn - to.turn) >= 1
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
    Object.assign(picture.style, { position: 'absolute', inset: 'auto', left: here.x + 'px', top: here.y + 'px', width: here.width + 'px', height: here.height + 'px', minWidth: '0', minHeight: '0', maxWidth: 'none', maxHeight: 'none', margin: '0', boxSizing: 'border-box', gridArea: 'auto', transformOrigin: '0 0', zIndex: '2147483647', pointerEvents: 'none', transition: 'none', translate: `${to.x}px ${to.y}px`, scale: `${to.by} ${low}`, rotate: to.turn + 'deg' })
    within.append(picture)
    const hidden: Element[] = [e, ...(stays && old.e !== e && old.e.isConnected ? [old.e] : [])]
    for (const x of hidden) x.setAttribute(HIDDEN, '')
    this.#flights.set(e, { picture, hidden, within })

    // What is in it is laid out for the end, and is seen as much larger or smaller as the box is. Each on its own: the browser plays all but the height and the looks beside the page.
    const plays: Animation[] = [], timing = { ...pace, fill: 'backwards' as const }, turned = Math.hypot(...old.fast) > STILL
    const go = (was: Keyframe, end: Keyframe) => plays.push(picture.animate([was, end], timing))
    if (Math.abs(from.by - to.by) * laid.width >= 0.5 || line && Math.abs(high - low) * laid.height >= 0.5) {
      if (turned && !pace.delay) plays.push(picture.animate(taking([from.by, high], [to.by, low], Array(2).fill(old.fast[2] / 1000 / (laid.width || 1)), pace.duration, pace.easing).map(([x, y]) => ({ scale: `${x} ${y}` })), pace.duration))
      else go({ scale: `${from.by} ${high}` }, { scale: `${to.by} ${low}` })
    }
    if (!line && Math.abs(from.height - to.height) >= 1) go({ height: from.height + 'px' }, { height: to.height + 'px' })
    if (Math.abs(from.turn - to.turn) >= 1) go({ rotate: from.turn + 'deg' }, { rotate: to.turn + 'deg' })
    if (looks.length) go(Object.fromEntries(looks.map(k => [k, times(old.look[k], k === 'boxShadow' ? 1 : 1 / (from.by || 1))])), Object.fromEntries(looks.map(k => [k, now.look[k]])))
    const thrown = turned ? this.#style.thrown(place, own ? text(spec.node!.props.class) : '', [dx, dy], [old.fast[0], old.fast[1]]) : null
    if (thrown) plays.push(picture.animate(thrown.way.map(([x, y]) => ({ translate: `${to.x + x}px ${to.y + y}px` })), { duration: thrown.ms }))
    else go({ translate: `${from.x}px ${from.y}px` }, { translate: `${to.x}px ${to.y}px` })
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
