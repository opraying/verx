// Things the user moves about, and what goes by how far they or something that scrolls are: ui/engine/host/haul.blood and follow.blood, with the numbers of ui/engine/base/drag.blood.
// It moves what is shown and lays nothing out: an animation that stands still, on top of what the class says.
import { calm } from './moves.ts'
import { pulledBy } from './pulls.ts'
import type { Page } from './page.ts'
import { boxIn } from './shares.ts'
import { scrollAround } from './unseen.ts'
import { type Node, number, text } from './tree.ts'
import type { UiCorePanGesture, UiHostBerth, UiHostHaul, UiHostRail } from './wire.gen.ts'

/** How long a throw goes on, in milliseconds, and how far at most something gives past its edge. */
const GLIDE = 325, MOST = 240
const clamp = (v: number, low: number, high: number) => Math.min(Math.max(v, low), high)
const rest = (way: number, speed: number) => clamp(Math.max(Math.abs(way), Math.abs(speed) * 0.1) * 0.0005, 0.001, 0.1)

/** Where a spring is so many seconds after it was `from` its end and went `v` a second, and how fast it goes. Its mass is 1. */
export function spring(from: number, v: number, stiffness: number, damping: number, t: number): [number, number] {
  const w = Math.sqrt(stiffness), z = damping / 2
  if (Math.abs(z - w) < 1e-6) { const b = v + w * from, e = Math.exp(-w * t); return [(from + b * t) * e, (b - w * (from + b * t)) * e] }
  if (z < w) {
    const f = Math.sqrt(w * w - z * z), b = (v + z * from) / f, e = Math.exp(-z * t), c = Math.cos(f * t), s = Math.sin(f * t), x = e * (from * c + b * s)
    return [x, e * f * (b * c - from * s) - z * x]
  }
  const f = Math.sqrt(z * z - w * w), p = f - z, q = -z - f, b = (v - p * from) / (q - p), a = from - b
  return [a * Math.exp(p * t) + b * Math.exp(q * t), a * p * Math.exp(p * t) + b * q * Math.exp(q * t)]
}

/** One direction of one thing. */
export class Axis {
  rail: UiHostRail
  value: number
  target: number
  held = false
  stiffness = 300
  damping = 30
  #origin = 0
  /** How it goes by itself, for so many seconds now. */
  #run: { is: 'spring' | 'glide', from: number, speed: number, t: number, rest: number } | null = null
  constructor(rail: UiHostRail) { this.rail = rail; this.value = this.target = rail.start }
  get low() { return this.rail.low ?? -Infinity }
  get high() { return this.rail.high ?? Infinity }
  get goes() { return this.#run !== null }

  #give(past: number) { const g = Math.min(this.rail.give, 1); return g <= 0 ? 0 : MOST * (1 - 1 / (past * g / MOST + 1)) }
  /** How far it was pulled to be given so much. */
  #pulled(shown: number) { const g = Math.min(this.rail.give, 1); return g <= 0 || shown >= MOST ? 0 : MOST * shown / (g * (MOST - shown)) }
  grab() {
    this.#run = null
    this.held = true
    this.target = this.value
    this.#origin = this.value < this.low ? this.low - this.#pulled(this.low - this.value) : this.value > this.high ? this.high + this.#pulled(this.value - this.high) : this.value
  }
  drag(way: number) {
    if (!this.held) return
    const raw = this.#origin + way
    this.value = this.target = raw < this.low ? this.low - this.#give(this.low - raw) : raw > this.high ? this.high + this.#give(raw - this.high) : raw
  }
  #send(to: number, speed: number) {
    this.target = to
    this.#run = to === this.value && speed === 0 ? null : { is: 'spring', from: this.value, speed, t: 0, rest: rest(to - this.value, speed) }
  }
  /** `speed` is in points a second. */
  drop(speed: number) {
    this.held = false
    const thrown = this.rail.throws ? speed : 0, aim = clamp(this.value + thrown * GLIDE / 1000, this.low, this.high), stops = this.rail.stops
    if (stops.length) this.#send(clamp(stops.reduce((a, b) => Math.abs(b - aim) < Math.abs(a - aim) ? b : a), this.low, this.high), thrown)
    else if (this.value < this.low || this.value > this.high || !thrown) this.#send(clamp(this.value, this.low, this.high), thrown)
    else { this.target = aim; this.#run = { is: 'glide', from: this.value, speed: thrown, t: 0, rest: rest(thrown * GLIDE / 1000, 0) } }
  }
  giveUp() { if (this.held) this.go(this.#origin) }
  go(to: number) { this.held = false; this.#send(clamp(to, this.low, this.high), 0) }
  /** To the next stop that way, or by so much. Counts from where it is going, so that quick keys add up. */
  nudge(step: number): boolean {
    const from = this.target, ahead = this.rail.stops.filter(s => step > 0 ? s > from : s < from)
    const next = !this.rail.stops.length ? from + step : ahead.length ? ahead.reduce((a, b) => Math.abs(b - from) < Math.abs(a - from) ? b : a) : from
    const to = clamp(next, this.low, this.high)
    if (to === from) return false
    this.go(to)
    return true
  }
  toEnd(on: boolean): boolean {
    const end = this.rail.stops.length ? Math[on ? 'max' : 'min'](...this.rail.stops) : on ? this.high : this.low
    if (!Number.isFinite(end)) return false
    this.go(end)
    return true
  }
  step(ms: number, still: boolean) {
    const r = this.#run
    if (!r) return
    const done = () => { this.value = this.target; this.#run = null }
    if (still) return done()
    r.t += ms / 1000
    if (r.is === 'glide') {
      const left = Math.exp(-r.t * 1000 / GLIDE), way = r.speed * GLIDE / 1000, next = r.from + way * (1 - left)
      if (next < this.low || next > this.high) { this.value = clamp(next, this.low, this.high); this.#send(this.value, r.speed * left) }
      else if (Math.abs(way * left) < r.rest) { this.target = r.from + way; done() } else this.value = next
      return
    }
    const [x, v] = spring(r.from - this.target, r.speed, this.stiffness, this.damping, r.t)
    if (Math.abs(x) < r.rest && Math.abs(v) < r.rest * 10) done(); else this.value = this.target + x
  }
}

interface Sledge { x: Axis | null, y: Axis | null, step: number | null, handle: boolean, goes: boolean, moved: number, sent: string }
const TRAILS = ['follow_opacity', 'follow_scale', 'follow_scale_x', 'follow_scale_y', 'follow_x', 'follow_y'] as const
interface Trail { what: typeof TRAILS[number], lead: string, of: string, stops: [number, number][] }
export function readTrail(what: Trail['what'], words: string): Trail {
  const [head = '', ...lines] = words.split('\n')
  return { what, lead: head[0] ?? 's', of: head.slice(1), stops: lines.map(l => l.split(' ').map(Number) as [number, number]).filter(p => p.length === 2) }
}
/** On a line from one stop to the next, and that of the first or the last outside. */
export function along(stops: [number, number][], at: number): number {
  if (!stops.length || at <= stops[0]![0]) return stops[0]?.[1] ?? 0
  for (let i = 1; i < stops.length; i++) { const [x0, y0] = stops[i - 1]!, [x1, y1] = stops[i]!; if (at < x1) return y0 + (y1 - y0) * (at - x0) / (x1 - x0) }
  return stops.at(-1)![1]
}

/** `Berth.named`: FNV-1a over 64 bits. */
export function nameHash(id: string): bigint {
  if (!id) return 0n
  let h = 0xcbf29ce484222325n
  for (const b of new TextEncoder().encode(id)) h = BigInt.asUintN(64, (h ^ BigInt(b)) * 0x100000001b3n)
  return h
}

/** `Passing` of follow.blood: what CSS calls it, and where it is for somebody who wants less motion. */
const PASSING: Record<string, { range: string, still: number | null }> = { v: { range: 'cover', still: 0.5 }, e: { range: 'entry', still: 1 }, l: { range: 'exit', still: 0 }, c: { range: 'contain', still: null } }
/** Not every browser has them (hosts/web/README.md). TypeScript neither. */
type Timeline = AnimationTimeline & { source: Element | null }
const ViewTimeline = (globalThis as { ViewTimeline?: new (of: { subject: Element, axis: 'x' | 'y' }) => Timeline }).ViewTimeline
const FRAMES: Record<Trail['what'], (v: number) => Keyframe> = { follow_opacity: v => ({ opacity: v }), follow_scale: v => ({ scale: String(v) }), follow_scale_x: v => ({ scale: `${v} 1` }), follow_scale_y: v => ({ scale: `1 ${v}` }), follow_x: v => ({ translate: `${v}px 0px` }), follow_y: v => ({ translate: `0px ${v}px` }) }
/** Which way `s` scrolls, or null if all of it is in sight. */
const axisOf = (s: Element) => s.scrollHeight > s.clientHeight ? 'y' : s.scrollWidth > s.clientWidth ? 'x' : null

export class Hauls {
  readonly #page: Page
  readonly #sledges = new Map<bigint, Sledge>()
  readonly #names = new Map<string, bigint>()
  readonly #ids = new Map<bigint, string>()
  #trails = new Map<bigint, Trail[]>()
  /** What moves each element. */
  readonly #shown = new WeakMap<Element, { of: Animation, clear: Animation | null, said: string }>()
  #frame = 0
  /** What the browser moves by itself as something comes through what is in sight, for each element by what of it. */
  readonly #plays = new Map<Element, Map<string, { of: Animation, said: string }>>()

  constructor(page: Page) {
    this.#page = page
    addEventListener('resize', () => { this.#play(); this.#follow() }, { signal: page.ground.ends })
    page.dom.root.addEventListener('scroll', () => this.#follow(), { capture: true, passive: true })
  }

  /** After the document shows `tree`. */
  look(tree: Node, courses: Map<bigint, UiHostHaul>) {
    const there = new Set<bigint>(), trails = new Map<bigint, Trail[]>()
    this.#names.clear()
    this.#ids.clear()
    const walk = (n: Node) => {
      const id = text(n.props.id)
      if (id) { this.#names.set(id, n.uid); this.#ids.set(n.uid, id) }
      const h = n.props.haul === undefined ? undefined : courses.get(BigInt(number(n.props.haul)))
      if (h) { there.add(n.uid); this.#take(n.uid, h); this.#send(n.uid, text(n.props.__hauled_to)) }
      const own = TRAILS.flatMap(what => n.props[what] ? [readTrail(what, text(n.props[what]))] : [])
      if (own.length) trails.set(n.uid, own)
      n.kids.forEach(walk)
    }
    walk(tree)
    const gone = [...this.#sledges.keys(), ...this.#trails.keys()].filter(uid => !there.has(uid) && !trails.has(uid))
    for (const uid of this.#sledges.keys()) if (!there.has(uid)) this.#sledges.delete(uid)
    this.#trails = trails
    for (const uid of gone) { const e = this.#page.dom.at.get(uid), s = e && this.#shown.get(e); if (s) { s.of.cancel(); s.clear?.cancel(); this.#shown.delete(e) } }
    this.#play()
    this.#follow()
  }
  /** Gives the browser what it can do without us, which goes on while a page works. */
  #play() {
    const goes = new Map<Element, Map<string, { of: Animation, said: string }>>()
    if (ViewTimeline) for (const [uid, all] of this.#trails) for (const t of all) {
      const by = calm() && PASSING[t.lead]?.still !== null ? undefined : PASSING[t.lead], e = this.#page.dom.at.get(uid), subject = by && this.#subject(uid, t), scroll = subject && scrollAround(subject), axis = scroll && axisOf(scroll)
      if (!by || !e || !subject || !axis) continue
      const said = `${axis} ${t.lead} ${t.stops}`, was = this.#plays.get(e)?.get(t.what)
      const own = goes.get(e) ?? goes.set(e, new Map()).get(e)!
      if (was?.said === said && (was.of.timeline as unknown as { subject: Element }).subject === subject) { own.set(t.what, was); continue }
      const timeline = new ViewTimeline({ subject, axis })
      // It takes a box for one that scrolls that is so with `overflow-x-hidden` or on some screens only: `overflow-hidden` alone only cuts off.
      if (timeline.source !== scroll) continue
      const frames = [0, ...t.stops.map(s => s[0]).filter(at => at > 0 && at < 1), 1].map(offset => ({ ...FRAMES[t.what](along(t.stops, offset)), offset }))
      own.set(t.what, { said, of: e.animate(frames, { id: STANDS, fill: 'both', composite: t.what === 'follow_opacity' ? 'replace' : 'add', timeline, rangeStart: `${by.range} 0%`, rangeEnd: `${by.range} 100%` } as KeyframeAnimationOptions) })
    }
    for (const [e, all] of this.#plays) for (const [what, { of }] of all) if (goes.get(e)?.get(what)?.of !== of) of.cancel()
    this.#plays.clear()
    for (const [e, all] of goes) if (all.size) this.#plays.set(e, all)
  }
  /** Whose way it is. */
  #subject(uid: bigint, t: Trail) { return this.#page.dom.at.get(t.of ? this.#names.get(t.of) ?? -1n : uid) }
  /** How far that has come, as `Scene.passed` has it. Null where the browser sees to it, and where nothing scrolls. */
  #passed(uid: bigint, t: Trail): number | null {
    const by = PASSING[t.lead]!, e = this.#page.dom.at.get(uid), subject = this.#subject(uid, t), scroll = subject && scrollAround(subject)
    if (calm() && by.still !== null) return by.still
    if (!e || !subject || !scroll || this.#plays.get(e)?.has(t.what)) return null
    const axis = axisOf(scroll), box = boxIn(subject, scroll)
    if (!axis) return null
    const [at, size, room] = axis === 'y' ? [box.y - scroll.scrollTop, box.height, scroll.clientHeight] : [box.x - scroll.scrollLeft, box.width, scroll.clientWidth], own = Math.max(Math.min(size, room), 1)
    return clamp(t.lead === 'v' ? (room - at) / Math.max(room + size, 1) : t.lead === 'e' ? (room - at) / own : t.lead === 'l' ? 1 - (at + size) / own : stays(at, size, room), 0, 1)
  }
  #take(uid: bigint, h: UiHostHaul) {
    const had = this.#sledges.get(uid)
    const axis = (rail: UiHostRail | null, was: Axis | null | undefined) => rail && Object.assign(was ?? new Axis(rail), { rail, stiffness: h.stiffness, damping: h.damping })
    this.#sledges.set(uid, Object.assign(had ?? { goes: false, moved: 0, sent: '' }, { x: axis(h.x, had?.x), y: axis(h.y, had?.y), step: h.step, handle: h.handle }))
  }
  /** `Scene.glides_on`. True for what is not moved about. */
  room(uid: bigint, dx: number): boolean {
    const s = this.#sledges.get(uid), a = s?.x
    return !s || !!a && (dx > 0 ? a.value < a.high - 0.5 : a.value > a.low + 0.5)
  }
  /** `Scene.send_haul`. */
  #send(uid: bigint, to: string) {
    const s = this.#sledges.get(uid)!, was = s.sent
    s.sent = to
    if (!was || !to || was === to || s.x?.held || s.y?.held) return
    const [x = 0, y = 0] = to.split(' ').map(Number), off = ([[s.x, x], [s.y, y]] as const).filter(([a, way]) => a && (s.goes || Math.abs(a.value - way) > 0.01))
    for (const [a, way] of off) a!.go(way)
    if (off.length) this.#off(s)
  }

  /** Whether it is one that is moved about. */
  drag(uid: bigint, phase: 'Start' | 'Move' | 'End' | 'Cancel', g: UiCorePanGesture): boolean {
    const s = this.#sledges.get(uid)
    if (!s) return false
    for (const [a, way, speed] of [[s.x, g.dx, g.vx], [s.y, g.dy, g.vy]] as const) {
      if (!a) continue
      if (phase === 'Start') { a.grab(); a.drag(way) } else if (phase === 'Move') a.drag(way); else if (phase === 'End') a.drop(speed * 1000); else a.giveUp()
    }
    if (phase === 'Start') s.goes = false
    this.#follow()
    if (phase === 'Move') this.#page.berthed(); else if (phase !== 'Cancel') this.#tell(uid, phase === 'Start' ? 0 : 1)
    if (phase === 'End' || phase === 'Cancel') this.#off(s)
    return true
  }
  /** A key that the app had no use for. */
  key(e: KeyboardEvent, uid: bigint | null): boolean {
    const s = uid === null ? undefined : this.#sledges.get(uid)
    if (!s || s.step === null || s.x?.held || s.y?.held) return false
    const way = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1, Home: -1, End: 1 }[e.key]
    if (way === undefined) return false
    const ends = e.key === 'Home' || e.key === 'End', on = ends ? [s.x, s.y] : [/Left|Right/.test(e.key) ? s.x : s.y], far = s.step * (e.shiftKey ? 10 : 1)
    const used = on.map(a => !!a && (ends ? a.toEnd(way > 0) : a.nudge(way * far))).includes(true)
    if (used) this.#off(s)
    return used
  }
  goTo(id: string, x: number, y: number) {
    const s = this.#sledges.get(this.#names.get(id) ?? -1n)
    if (!s) { console.warn(`nothing that is moved about has the id "${id}"`); return }
    s.x?.go(x)
    s.y?.go(y)
    this.#off(s)
  }
  /** Where everything is, in whole points. */
  berths(): UiHostBerth[] { return [...this.#sledges].map(([uid, s]) => ({ uid, named: nameHash(this.#ids.get(uid) ?? ''), x: Math.round(s.x?.value ?? 0), y: Math.round(s.y?.value ?? 0) })) }

  #tell(uid: bigint, what: number) { this.#page.tell(uid, { is: 'Custom', 0: 'hauled', 1: [{ is: 'Num', 0: what }] }) }
  #off(s: Sledge) {
    s.goes = true
    s.moved = performance.now()
    this.#frame ||= requestAnimationFrame(() => this.#step())
  }
  #step() {
    this.#frame = 0
    if (this.#page.ground.ends.aborted) return
    const now = performance.now(), rested: bigint[] = []
    for (const [uid, s] of this.#sledges) {
      if (!s.goes) continue
      for (const a of [s.x, s.y]) a?.step(now - s.moved, calm())
      s.moved = now
      if (!s.x?.goes && !s.y?.goes) { s.goes = false; rested.push(uid) }
    }
    this.#follow()
    for (const uid of rested) this.#tell(uid, 2)
    if (!rested.length) this.#page.berthed()
    if ([...this.#sledges.values()].some(s => s.goes)) this.#frame ||= requestAnimationFrame(() => this.#step())
  }

  /** How far what a trail names is, or what is around it. */
  #lead(uid: bigint, t: Trail): number {
    const { dom } = this.#page, leads = (u: bigint) => t.lead === 's' ? dom.at.get(u)?.classList.contains('scroll') : this.#sledges.has(u)
    const by = t.of ? this.#names.get(t.of) : this.#page.way(uid).map(h => h.uid).slice(1).find(leads)
    if (by === undefined) return 0
    if (t.lead !== 's') return this.#sledges.get(by)?.[t.lead === 'y' ? 'y' : 'x']?.value ?? 0
    const at = dom.at.get(by), e = leads(by) ? at : at?.querySelector('.scroll')
    return !e ? 0 : e.scrollHeight <= e.clientHeight && e.scrollWidth > e.clientWidth ? e.scrollLeft : e.scrollTop - pulledBy(e)
  }
  /** Something is pulled past its start, of which no scroll tells. */
  moved() { this.#follow() }
  /** Shows everything where it is now. */
  #follow() {
    for (const uid of new Set([...this.#sledges.keys(), ...this.#trails.keys()])) {
      const e = this.#page.dom.at.get(uid), s = this.#sledges.get(uid)
      if (!e) continue
      let x = s && !s.handle ? s.x?.value ?? 0 : 0, y = s && !s.handle ? s.y?.value ?? 0 : 0, scale = 1, wide = 1, high = 1, opacity: number | null = null
      for (const t of this.#trails.get(uid) ?? []) {
        const far = t.lead in PASSING ? this.#passed(uid, t) : this.#lead(uid, t)
        if (far === null) continue
        const v = along(t.stops, far)
        if (t.what === 'follow_x') x += v; else if (t.what === 'follow_y') y += v; else if (t.what === 'follow_scale') scale = v; else if (t.what === 'follow_scale_x') wide = v; else if (t.what === 'follow_scale_y') high = v; else opacity = v
      }
      const said = `${x} ${y} ${scale * wide} ${scale * high} ${opacity}`, was = this.#shown.get(e)
      if (was?.said === said || !was && said === '0 0 1 1 null') continue
      const frame = { translate: `${x}px ${y}px`, scale: `${scale * wide} ${scale * high}`, composite: 'add' as const }, frames = [frame, frame]
      const now = was ?? { of: stand(e, frames), clear: null, said }
      if (was) (now.of.effect as KeyframeEffect).setKeyframes(frames)
      if (opacity === null) { now.clear?.cancel(); now.clear = null }
      else if (now.clear) (now.clear.effect as KeyframeEffect).setKeyframes([{ opacity }, { opacity }]); else now.clear = stand(e, [{ opacity }, { opacity }])
      now.said = said
      this.#shown.set(e, now)
    }
  }
}
/** As `stays` of follow.blood. */
const stays = (at: number, size: number, room: number) => Math.abs(size - room) < 0.5 ? (at > 0.5 ? 0 : 1) : size > room ? -at / (size - room) : (room - at - size) / (room - size)
/** Shown for as long as nobody takes it back. */
export function stand(e: Element, frames: Keyframe[]): Animation { const a = e.animate(frames, { id: STANDS, duration: 1, fill: 'both' }); a.pause(); return a }
/** The name of what stands still, for those who wait until everything has come to an end. */
export const STANDS = 'stands'
