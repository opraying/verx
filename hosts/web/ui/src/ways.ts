// Ways on which something goes: how far along it is at a moment, how fast, and how one that is turned round there goes on.
// The browser plays them by itself, beside the page, only if nothing else plays on the same property and nothing is added to another. So what goes on besides is reckoned into one way.
import { type Pace, paceOf } from './moves.ts'
import { UNSEEN } from './unseen.ts'

const RULER = 1000
let ruler: Animation | null = null
/** How far `easing` is at a part of its time. The browser says it, so it is what it plays. */
function along(easing: string, part: number): number {
  ruler ??= new Animation(new KeyframeEffect(null, null, { duration: RULER, fill: 'both' }))
  if (ruler.effect!.getTiming().easing !== easing) ruler.effect!.updateTiming({ easing })
  ruler.currentTime = Math.min(1, Math.max(0, part)) * RULER
  return ruler.effect!.getComputedTiming().progress ?? 1
}

/** One of 60 in a second. Between two of them it goes straight, which nobody sees. */
const PIECE = 1000 / 60
const MOST = 90
/** Moments at even times over `ms`. */
export function moments(ms: number): number[] { const n = Math.min(MOST, Math.max(1, Math.ceil(ms / PIECE))); return Array.from({ length: n + 1 }, (_, i) => ms * i / n) }

/** What is still to go: how far from its place, `t` milliseconds from now. */
export type Leg = { at: (t: number) => [number, number], ms: number, /** One that has not begun can be played as this says. */ pace?: Pace }
export const later = ({ at, ms, pace }: Leg, by: number): Leg => by <= 0 ? { at, ms, pace } : ({ at: t => at(t + by), ms: ms - by })
export const eased = (dx: number, dy: number, pace: Pace): Leg => { const { duration, delay, easing } = pace; return { pace, ms: delay + duration, at: t => { const left = 1 - along(easing, (t - delay) / duration); return [dx * left, dy * left] } } }
/** Places at even times over `ms`, such as `Style.thrown` says them. */
const drawn = (way: [number, number][], ms: number): Leg => ({ ms, at: t => {
  const i = Math.min(1, Math.max(0, t / ms)) * (way.length - 1), a = way[Math.floor(i)]!, b = way[Math.ceil(i)]!, part = i - Math.floor(i)
  return [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part]
} })

export const GLIDES = 'glides'
const px = (x: number, y: number) => `${x}px ${y}px`

/** What glides from one place to another, each on one way. */
export class Glides {
  readonly #on = new WeakMap<Element, { legs: Leg[], plays: Animation }>()

  /** From `dx`, `dy` beside its place to there. If it is on its way already, that goes on besides, with the speed it has. */
  go(e: Element, dx: number, dy: number, pace: Pace) { this.#play(e, eased(dx, dy, pace), pace) }
  /** Along `way`, over `ms`. */
  thrown(e: Element, way: [number, number][], ms: number) { this.#play(e, drawn(way, ms), null) }
  /** Whether nobody else moves it, so that the browser can play it beside the page. */
  alone(e: Element): boolean { return this.#goes(e) || !moved(e) }
  /** Its class begins to move it as well, under the pointer for example: from here both are added. */
  yields(e: Element) {
    const on = this.#goes(e) ? this.#on.get(e)! : undefined, t = Number(on?.plays.currentTime ?? 0)
    if (!on) return
    this.#on.delete(e)
    on.plays.cancel()
    for (const l of on.legs) if (l.ms > t) this.#add(e, later(l, t), t > 0 ? null : l.pace ?? null)
  }
  #goes(e: Element): boolean { const p = this.#on.get(e)?.plays.playState; return p !== undefined && p !== 'idle' && p !== 'finished' }
  /** It is where it belongs, or in the hand. */
  stop(e: Element) { for (const a of e.getAnimations()) if (a.id === GLIDES) a.cancel() }

  #play(e: Element, leg: Leg, pace: Pace | null) {
    const was = this.#goes(e) ? this.#on.get(e) : undefined
    // Where its class moves it by itself, that has to be seen as well.
    if (!was && moved(e)) { this.#add(e, leg, pace); return }
    const legs = was ? was.legs.map(l => later(l, Number(was.plays.currentTime ?? 0))).filter(l => l.ms > 0) : []
    legs.push(leg)
    let plays: Animation
    if (legs.length === 1 && pace) plays = e.animate([{ translate: px(...leg.at(-1)) }, { translate: px(0, 0) }], { ...pace, id: GLIDES, fill: 'backwards' })
    else {
      const ms = Math.max(...legs.map(l => l.ms))
      plays = e.animate(moments(ms).map(t => { let [x, y] = [0, 0]; if (t < ms) for (const l of legs) if (t < l.ms) { const [a, b] = l.at(t); x += a; y += b } return { translate: px(x, y) } }), { id: GLIDES, duration: ms })
    }
    was?.plays.cancel()
    this.#on.set(e, { legs, plays })
  }
  #add(e: Element, leg: Leg, pace: Pace | null) {
    const how = { id: GLIDES, composite: 'add' } as const
    if (pace) e.animate([{ translate: px(...leg.at(-1)) }, { translate: px(0, 0) }], { ...pace, ...how, fill: 'backwards' })
    else e.animate(moments(leg.ms).map(t => ({ translate: px(...leg.at(t)) })), { ...how, duration: leg.ms })
  }
}
/** Whether the style sheet moves `e` from where it lies just now, or is on its way back from that. */
const moved = (e: Element): boolean => getComputedStyle(e).translate !== 'none' || !!transition(e, 'translate')

// -- What the style sheet plays, turned round --------------------------------------------

const TURNS = ['translate', 'scale', 'rotate'] as const
type Turning = (typeof TURNS)[number]
/** `12px 50%` as points of a box, or numbers. Null for what is more than that. */
export function numbers(css: string, box: [number, number]): number[] | null {
  if (css === 'none' || !css) return null
  const all = css.split(' ').map((n, i) => { const [, x, unit] = /^(-?[\d.]+(?:e[-+]?\d+)?)(px|%|deg)?$/.exec(n) ?? []; return x === undefined ? NaN : unit === '%' ? Number(x) / 100 * (box[i] ?? 0) : Number(x) })
  return all.some(Number.isNaN) ? null : all
}
const REST: Record<Turning, number[]> = { translate: [0, 0], scale: [1, 1], rotate: [0] }
const written: Record<Turning, (n: number[]) => string> = { translate: n => n.map(x => x + 'px').join(' '), scale: n => n.join(' '), rotate: n => n[0] + 'deg' }
const valueOf = (what: Turning, css: unknown, box: [number, number]) => { const n = css === 'none' ? REST[what] : numbers(String(css), box); return n && what !== 'rotate' && n.length === 1 ? [n[0]!, what === 'scale' ? n[0]! : 0] : n }

/** One that the browser began for a change of class. */
export type Going = { a: CSSTransition, e: HTMLElement, what: Turning, at: number }
/** All that turn, shift or change the size of something just now. Asked before the page changes. */
export function going(tree: Document | ShadowRoot): Going[] {
  const out: Going[] = []
  for (const a of tree.getAnimations()) {
    const what = a instanceof CSSTransition ? TURNS.find(t => t === a.transitionProperty) : undefined, e = (a.effect as KeyframeEffect | null)?.target
    if (what && e instanceof HTMLElement && Number(a.currentTime) > 0) out.push({ a: a as CSSTransition, e, what, at: Number(a.currentTime) })
  }
  return out
}
/** Its value at `t`, as its keyframes and its timing have it. */
function valueAt(a: Animation, what: Turning, t: number, box: [number, number]): number[] | null {
  const effect = a.effect as KeyframeEffect, { delay = 0, duration, easing = 'linear' } = effect.getTiming(), keys = effect.getKeyframes()
  if (keys.length < 2 || typeof duration !== 'number' || !duration) return null
  const part = along(easing, (t - delay) / duration)
  let i = 0
  while (i + 2 < keys.length && keys[i + 1]!.computedOffset <= part) i++
  const [k, l] = [keys[i]!, keys[i + 1]!], from = valueOf(what, k[what], box), to = valueOf(what, l[what], box), on = (part - k.computedOffset) / (l.computedOffset - k.computedOffset)
  return from && to && from.length === to.length ? from.map((x, n) => x + (to[n]! - x) * on) : null
}
const MOMENT = 8
/** A spring forgets what speed it was given sooner than it rests: `Spring.release` in ui/engine/motion. */
const FORGETS = 1 / 3
/** The way from `from` to `to` of something that is on its way already, with `fast` a millisecond: at even times. */
export function taking(from: number[], to: number[], fast: number[], duration: number, easing: string): number[][] {
  const stays = duration * (easing.startsWith('linear(') ? FORGETS : 1)
  return moments(duration).map(t => { const part = along(easing, t / duration), runs = t < stays ? t * (1 - t / stays) ** 2 : 0; return from.map((x, i) => x + (to[i]! - x) * part + fast[i]! * runs) })
}
/** Changes the way of `next`, that takes over from something at `now` with `fast` a millisecond, so that it begins with that speed. As `Change.taking_over` has it. */
function carry(next: CSSTransition, what: Turning, now: number[] | null, fast: number[], box: [number, number]) {
  // A browser takes less time for a way back, however fast it is to be: a spring would be another one.
  const effect = next.effect as KeyframeEffect, { delay = 0, easing = 'linear' } = effect.getTiming(), duration = paceOf(effect.target!, [what, 'all'])?.duration, keys = effect.getKeyframes()
  if (delay > 0 || typeof duration !== 'number' || !duration || keys.length !== 2) return
  const from = now ?? valueOf(what, keys[0]![what], box), to = valueOf(what, keys[1]![what], box)
  if (!from || !to || from.length !== to.length || fast.length !== from.length) return
  effect.setKeyframes(taking(from, to, fast, duration, easing).map(v => ({ [what]: written[what](v) })))
  effect.updateTiming({ easing: 'linear', duration })
}
const transition = (e: Element, what: string) => e.getAnimations().find((a): a is CSSTransition => a instanceof CSSTransition && a.transitionProperty === what)
const sizeOf = (e: HTMLElement): [number, number] => [e.offsetWidth, e.offsetHeight]
const speed = (g: Going, box: [number, number]) => { const now = valueAt(g.a, g.what, g.at, box), was = valueAt(g.a, g.what, Math.max(0, g.at - MOMENT), box), ms = Math.min(MOMENT, g.at); return now && was && ms > 0 ? now.map((x, i) => (x - was[i]!) / ms) : null }

/** Those of `all` that were turned round since go on with the speed they had. A style sheet knows none. */
export function turned(all: Going[]) {
  for (const g of all) {
    if (g.a.playState !== 'idle' || !g.e.isConnected) continue
    const next = transition(g.e, g.what)
    if (!next || next === g.a) continue
    const box = sizeOf(g.e), fast = speed(g, box)
    if (fast) carry(next, g.what, null, fast, box)
  }
}

/** `now` is declared once more while `was` is still on its way out: it and all in it goes on from what is seen of that. So it is no second one beside it, and nothing that was there comes in again. */
export function resumes(was: HTMLElement, now: HTMLElement, all: Going[]) {
  const same = new Map<string, HTMLElement>(), seen: [KeyframeEffect, string, string, CSSTransition, HTMLElement][] = []
  for (const e of [was, ...was.querySelectorAll<HTMLElement>('[data-u]')]) same.set(e.dataset.u!, e)
  // What was in sight already does not come into it again.
  for (const e of [now, ...now.querySelectorAll<HTMLElement>(`[${UNSEEN}]`)]) if (same.has(e.dataset.u ?? '') && !same.get(e.dataset.u!)!.hasAttribute(UNSEEN)) e.removeAttribute(UNSEEN)
  // All is read before anything is changed.
  for (const a of now.getAnimations({ subtree: true })) {
    const effect = a.effect as KeyframeEffect, e = a instanceof CSSTransition && RESUMES.has(a.transitionProperty) && effect.target instanceof HTMLElement ? same.get(effect.target.dataset.u ?? '') : undefined
    if (e) seen.push([effect, (a as CSSTransition).transitionProperty, getComputedStyle(e).getPropertyValue((a as CSSTransition).transitionProperty), a as CSSTransition, e])
  }
  for (const [effect, what, from, a, e] of seen) {
    // Keyframes write their names in one word.
    const name = what.replace(/-(.)/g, (_, c: string) => c.toUpperCase())
    effect.setKeyframes([{ [name]: from }, { [name]: String(effect.getKeyframes().at(-1)![name]) }])
    const g = all.find(g => g.e === e && g.what === what), fast = g && speed(g, sizeOf(e))
    if (g && fast) carry(a, g.what, null, fast, sizeOf(effect.target as HTMLElement))
  }
}
const RESUMES = new Set<string>(['opacity', 'background-color', ...TURNS])
