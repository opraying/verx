// When what is dragged has no room left, what is around it goes on: `Ui.drag_room`, by the rules of ui/engine/host/handing.blood.
import { around, goesOn, gripOf, over, type Phase, wayOf } from './drags.ts'
import type { Page } from './page.ts'
import { text } from './tree.ts'
import type { UiCorePanGesture } from './wire.gen.ts'

/** So far beyond the edge it has to go, and rather that way than the other. How long what scrolls goes on by itself, in milliseconds. */
const PAST = 10, GLIDE = 325

/** Not that of moves.ts, which asks as it is loaded: this file is also in the worker, where there is no screen to ask about. */
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Who gets the rest one way, until the pointer is up. */
interface Taker {
  e: HTMLElement
  /** It is dragged itself; else it scrolls, from there. */
  uid: bigint | null
  from: number
  /** How much was left over when it began: that is not made up for with a jump. */
  since: number
}

export class Beyond {
  readonly #page: Page
  readonly #e: Element
  readonly #room: number[]
  readonly #takes: [x: Taker | null, y: Taker | null] = [null, null]
  private constructor(page: Page, e: Element, room: number[]) { this.#page = page; this.#e = e; this.#room = room }
  /** For a drag of `e` that begins, if it says how far it goes. */
  static of(page: Page, e: Element | undefined): Beyond | null {
    const room = e ? text(page.dom.specOf(e)?.node?.props.drag_room).split(' ').map(Number) : []
    return e && room.length === 4 && room.every(n => !Number.isNaN(n)) ? new Beyond(page, e, room.map(n => Math.max(n, 0))) : null
  }

  /** What is left of `g` for the node itself. `say` tells another node of a drag. */
  take(phase: Phase, g: UiCorePanGesture, say: (uid: bigint, phase: Phase, g: UiCorePanGesture) => void): UiCorePanGesture {
    const own = { ...g }, led: [Taker, 0 | 1, number][] = [], ends = phase === 'End' || phase === 'Cancel'
    for (const i of [0, 1] as const) {
      const across = i === 0, [far, speed, other] = across ? [g.dx, g.vx, g.vy] : [g.dy, g.vy, g.vx], [back, on] = [this.#room[i * 2]!, this.#room[i * 2 + 1]!]
      const rest = far > on ? far - on : far < -back ? far + back : 0
      const keeps = (way: number, v: number) => { if (across) { own.dx = way; own.move_x = g.x0 + way; own.vx = v } else { own.dy = way; own.move_y = g.y0 + way; own.vy = v } }
      let who = this.#takes[i]
      if (who && !who.e.isConnected) who = null
      if (!who && rest && phase === 'Move') {
        const near = this.#taker(across, rest)
        // With nobody around, it is all for the node, which may give way.
        if (!near) continue
        if (Math.abs(rest) <= PAST || Math.abs(speed) < Math.abs(other)) { keeps(far - rest, speed); continue }
        who = near
        if (who.uid !== null) this.#lead([[who, i, 0]], 'Start', g, say); else who.e.style.scrollSnapType = 'none'
      }
      if (!who) continue
      this.#takes[i] = who
      const gets = Math.sign(rest) * Math.max(Math.abs(rest) - who.since, 0)
      let left = 0
      if (who.uid !== null) led.push([who, i, gets])
      else {
        left = scrolled(who, across, gets)
        if (ends) letRun(who.e, across, phase === 'End' && gets && !left ? speed : 0)
      }
      keeps(far - rest + left, gets && !left ? 0 : speed)
    }
    if (led.length) this.#lead(led, phase, g, say)
    return own
  }
  #taker(across: boolean, rest: number): Taker | null {
    for (const e of around(this.#e, this.#page.dom.root)) {
      if (e === this.#e || !(e instanceof HTMLElement)) continue
      const since = Math.abs(rest)
      if (over(e, across) && goesOn(e, across, rest)) return { e, uid: null, from: across ? e.scrollLeft : e.scrollTop, since }
      const s = this.#page.dom.specOf(e), grip = gripOf(s?.node)
      // One that has to be rested on first is not for this.
      if (s?.uid && grip && !grip.rests && !grip.mouse && wayOf(grip) !== (across ? 'Vertical' : 'Horizontal') && !s.node!.props.disabled && this.#page.dom.at.get(s.uid) === e) return { e, uid: s.uid, from: 0, since }
    }
    return null
  }
  /** Tells those who are dragged along, each once. */
  #lead(led: [Taker, 0 | 1, number][], phase: Phase, g: UiCorePanGesture, say: (uid: bigint, phase: Phase, g: UiCorePanGesture) => void) {
    for (const uid of new Set(led.map(l => l[0].uid!))) {
      const way = [0, 0], mine = led.filter(l => l[0].uid === uid), from = this.#e.getBoundingClientRect(), to = mine[0]![0].e.getBoundingClientRect(), x0 = g.x0 + from.left - to.left, y0 = g.y0 + from.top - to.top
      for (const [, i, far] of mine) way[i] = far
      const [dx, dy] = way as [number, number]
      say(uid, phase, { ...g, x0, y0, move_x: x0 + dx, move_y: y0 + dy, dx, dy, vx: dx ? g.vx : 0, vy: dy ? g.vy : 0 })
    }
  }
}

/** Scrolls it by `rest`, as far as it goes. What is still left over. */
function scrolled(t: Taker, across: boolean, rest: number): number {
  const to = t.from - rest
  t.e.scrollTo({ [across ? 'left' : 'top']: to, behavior: 'instant' })
  const there = across ? t.e.scrollLeft : t.e.scrollTop
  return Math.abs(there - to) < 1 ? 0 : there - to
}
/** It goes on for as far as it was thrown, in points a millisecond, and comes to rest where its class says. */
function letRun(e: HTMLElement, across: boolean, speed: number) {
  e.style.scrollSnapType = ''
  e.scrollBy({ [across ? 'left' : 'top']: -speed * GLIDE, behavior: calm() ? 'instant' : 'smooth' })
}
