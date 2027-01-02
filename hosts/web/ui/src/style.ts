// The style sheets of the page: one that all have, and one that grows with the classes that come up.
import { type Beforehand, dressOf } from './beforehand.ts'
import { Reader, Writer } from './bytes.ts'
import type { Dresser } from './dresser.ts'
import type { Ground } from './ground.ts'
import type { Guest } from './guest.ts'
import { Later } from './rest.ts'
import type { Asked } from './scout.ts'
import { type GuestUiDress, putGuestUiDress, putWebKitAsk, takeWebKitSaid, type UiHostTone, type WebKitAsk, type WebKitSaid } from './wire.gen.ts'

/** Where on the page something is: in a part with a design of its own, by its number, and dark or light if a part says so. */
export interface Place { part: number, dark: boolean | null }
export const PAGE: Place = { part: 0, dark: null }
/** Where a browser keeps what the user wants of dark and light. `ui/html/document.blood` reads it too, before anything is seen. */
const TONE = 'ui_tone'
const kept = (): boolean | null => { try { const t = localStorage.getItem(TONE); return t ? t === 'dark' : null } catch { return null } }
async function kitBy(kit: Asked, what: WebKitAsk): Promise<WebKitSaid> { const w = new Writer(); putWebKitAsk(w, what); const r = new Reader(await kit.call(w.done())), said = takeWebKitSaid(r); r.done(); return said }
const key = (at: Place, list: string) => `${at.part} ${at.dark} ${list}`

/** Instead of a class whose rules are still missing. An element that has another keeps that until then: see `Dom`. */
export const LACKS = 'lacks'
/** So long what was pressed may wait for the rules of what it opens, in milliseconds. Then it is shown without them. */
const PATIENCE = 2000
/** For `scripts/web/split.mjs`, which has the page say what it asked. */
const notes = () => (globalThis as { kit_said?: unknown[] }).kit_said

export class Style {
  /** Not here yet, if the page began without it: `#dresser`. */
  #kit: Guest | null
  #before: Beforehand | null
  readonly #dresser: Dresser | null
  readonly #ground: Ground
  readonly #base = new CSSStyleSheet()
  readonly #rules = new CSSStyleSheet()
  #desk = 0n
  dressed = false
  /** Whether nothing that was asked for is missing. */
  get whole(): boolean { return this.dressed && !this.#lacks }
  #worn = new Map<string, string>()
  /** The lists that say how something goes, and those with which it glides when it gets another place. */
  readonly #leaves = new Set<string>()
  readonly #glides = new Set<string>()
  /** Those by which a text is cut elsewhere than at its end. */
  readonly #cuts = new Set<string>()
  /** Those that say how something looks until it has been in sight. */
  readonly #waits = new Set<string>()
  #parts: GuestUiDress['parts'] = []
  /** Classes that mean nothing, and rules a browser refused. */
  readonly unknown = new Set<string>()

  /** What could not be asked for because half of our code is not there yet and there is no connection. It is shown without until then. */
  #lacks = false
  #dress: GuestUiDress | null = null
  /** Called when all that was missing can be asked for. */
  complete: () => void = () => {}
  #later(e: unknown) {
    if (!(e instanceof Later)) throw e
    void this.#kit!.rest?.load(e.part, 'high')
    if (this.#lacks) return
    this.#lacks = true
    this.#kit!.has(e.part).then(() => { this.#lacks = false; const d = this.#dress; this.#dress = null; if (d) this.dress(d); this.complete() }, () => {})
  }

  get rest() { return this.#kit ? this.#kit.rest : this.#dresser?.rest ?? null }
  get did() { return this.#kit?.did ?? { calls: 0, asks: 0, bytes: 0 } }
  get size() { return this.#kit?.size ?? 0 }

  /** Either `kit`, or what it said beforehand and who brings it later. */
  constructor(kit: Guest | null, ground: Ground, before: Beforehand | null = null, dresser: Dresser | null = null) {
    this.#kit = kit
    this.#before = before
    this.#dresser = dresser
    this.#ground = ground
    this.#given = ground.whole ? document.querySelector('style[data-server]') : null
    if (ground.whole) {
      this.#wanted = kept()
      // From another tab.
      addEventListener('storage', e => { if (e.key === TONE || e.key === null) { this.#wanted = kept(); if (this.dressed) this.tone() } }, { signal: ground.ends })
    }
    ground.tree.adoptedStyleSheets.push(this.#base, this.#rules)
  }

  /** The style sheet of a server that wrote this page, and whether ours stand instead of it. Until nothing of ours is missing it stays all the same. */
  #given: HTMLStyleElement | null
  #stale = false
  /** Rules that are not in the style sheet yet, the first of them by itself: `Dress` begins a new one. */
  #next: { base: string | null, rules: string[] } = { base: null, rules: [] }
  /** Puts them there, once the page is about to be what they are for. All at once, for each time the browser looks at every element again. */
  /** `begins`: only if it begins a new one, by which everything may have another place. */
  put(begins = false) {
    if (begins && this.#next.base === null) return
    const { base, rules } = this.#next
    this.#next = { base: null, rules: [] }
    let fresh = rules
    if (base !== null) {
      const had = this.#given?.textContent ?? ''
      // What the server wrote stays, if we say the same: with a new style sheet the browser would reckon and lay out everything once more, to the same end.
      if (had.startsWith(base)) {
        const all = new Set(had.slice(base.length).split('\n'))
        fresh = rules.filter(r => !all.has(r))
        this.#base.replaceSync('')
        this.#rules.replaceSync('')
        this.#stale = false
      } else {
        this.#stale = true
        this.#base.replaceSync(base)
        this.#rules.replaceSync(rules.join('\n'))
        if (this.#rules.cssRules.length === rules.length) fresh = []; else this.#rules.replaceSync('')
      }
    }
    if (this.#stale && this.whole) { this.#given?.remove(); this.#given = null }
    for (const rule of fresh) try { this.#rules.insertRule(rule, this.#rules.cssRules.length) } catch { this.unknown.add(rule) }
  }
  /** Of the page alone its rules do not say whether it is dark, and which way one reads: the element around it does. */
  #isAsIt(dress: GuestUiDress): boolean {
    const w = new Writer()
    putGuestUiDress(w, { ...dress, dark: null, mirrored: false })
    const now = w.done(), was = this.#said
    this.#said = now
    this.#is = this.#before || notes() ? dressOf(now) : ''
    return was !== null && was.length === now.length && was.every((b, i) => b === now[i])
  }
  /** The last `Dress`, as `#isAsIt` compares it. */
  #said: Uint8Array | null = null
  /** The same, as `Beforehand` knows it. */
  #is = ''
  #last: GuestUiDress | null = null
  #base_is = ''
  /** What was known beforehand and taken from there, to be asked once more: `land`. */
  #took: [Place, string, string][] = []
  #beforehand(dress: GuestUiDress): boolean {
    const css = this.#before?.css(this.#is)
    if (css !== undefined) this.#dressed(dress, { is: 'Dressed', desk: this.#desk, css })
    return css !== undefined
  }
  dress(dress: GuestUiDress) {
    if (this.#isAsIt(dress) && this.dressed && !this.#dress) { this.#dark = dress.dark; this.#mirrored = dress.mirrored; this.#show(); return }
    this.#dress = null
    this.#last = dress
    if (this.#beforehand(dress)) { this.#show(); return }
    if (!this.#kit) { this.#dress = dress; this.#lacks = true; this.#base_is = ''; void this.land('high'); return }
    let said
    try { said = this.#kit.kit({ is: 'Dress', desk: this.#desk, dress }) } catch (e) { this.#dress = dress; this.#later(e); return }
    this.#dressed(dress, said)
    this.#show()
  }
  /** The same while `kit` is asked elsewhere. Nothing of it is seen before `took`. */
  async dressBy(kit: Asked, dress: GuestUiDress) {
    this.#isAsIt(dress)
    this.#last = dress
    if (this.#beforehand(dress)) return
    try { this.#dressed(dress, await kitBy(kit, { is: 'Dress', desk: this.#desk, dress })) } catch (e) { if (!(e instanceof Later)) throw e; this.dress(dress) }
  }
  async prepareBy(kit: Asked, lists: [Place, string][]) {
    if (this.#before) {
      this.#remember(lists)
      if (!this.#lacking(lists)) return
      // Without a part of it `land` goes on.
      try { await this.#again(kit) } catch (e) { if (e instanceof Later) return; throw e }
    }
    for (const [at, fresh] of this.#fresh(lists)) try { this.#wore(at, fresh, await kitBy(kit, { is: 'Wear', desk: this.#desk, part: at.part, dark: at.dark, lists: fresh })) } catch (e) { if (!(e instanceof Later)) throw e }
  }
  /** The page is ours from now on. */
  took() { if (this.#dresser?.guest && !this.#before) this.#kit = this.#dresser.guest; this.#show() }
  #dressed(dress: GuestUiDress, said: WebKitSaid) {
    if (said.is !== 'Dressed') return
    this.#desk = said.desk
    this.dressed = true
    this.#base_is = said.css
    this.#took = []
    notes()?.push([this.#is, said.css])
    this.#parts = dress.parts
    this.#next = { base: this.#ground.css(said.css), rules: [] }
    this.#worn.clear()
    this.#leaves.clear()
    this.#glides.clear()
    this.#cuts.clear()
    this.#waits.clear()
    this.#dark = dress.dark
    this.#mirrored = dress.mirrored
  }
  #mirrored = false
  #show() {
    this.tone()
    const { top } = this.#ground, dir = this.#mirrored ? 'rtl' : 'ltr'
    if (top.dir !== dir) top.dir = dir
  }
  /** What the app says, or null: as the system. */
  #dark: boolean | null = null
  /** What the user says, which counts if the app says nothing. */
  #wanted: boolean | null = null
  /** Dark or light, also when the system changes while the page is open: the app says nothing new then. */
  tone() {
    const root = this.#ground.top, dark = this.#dark ?? this.#wanted ?? matchMedia('(prefers-color-scheme: dark)').matches
    if (this.#toned === dark) return
    const is = dark ? 'dark' : 'light'
    // What a server wrote may be so already.
    if (this.#toned === null && root.dataset.theme === is && root.style.colorScheme === is && root.classList.contains('dark') === dark) { this.#toned = dark; return }
    // The page itself is another one at once. What says that its colors change slowly, for the pointer, would stay behind: light buttons on dark ground.
    const tree = this.#ground.tree, goes = this.#toned === null ? null : new Set(tree.getAnimations())
    this.#toned = dark
    root.classList.toggle('dark', dark)
    root.dataset.theme = root.style.colorScheme = is
    if (goes) for (const a of tree.getAnimations()) if (a instanceof CSSTransition && !goes.has(a)) a.finish()
  }
  #toned: boolean | null = null
  /** `Todo.tone`. In somebody else's page it is for as long as that is open. */
  want(to: UiHostTone) {
    this.#wanted = to === 'System' ? null : to === 'Other' ? !this.#ground.top.classList.contains('dark') : to === 'Dark'
    if (this.#ground.whole) try { if (this.#wanted === null) localStorage.removeItem(TONE); else localStorage.setItem(TONE, this.#wanted ? 'dark' : 'light') } catch { /* A browser may keep nothing. */ }
    this.tone()
  }

  /** Asks for all that are new at once. `put` is to follow. */
  prepare(lists: [Place, string][]) {
    this.#remember(lists)
    for (const [at, all] of this.#fresh(lists)) this.#wear(at, all)
  }
  /** Those nobody asked for yet, by where they are. */
  #fresh(lists: Iterable<[Place, string]>): [Place, string[]][] {
    const places = new Map<string, [Place, Set<string>]>()
    for (const [at, l] of lists) {
      if (!l || this.#worn.has(key(at, l))) continue
      const of = key(at, ''), had = places.get(of)
      if (had) had[1].add(l); else places.set(of, [at, new Set([l])])
    }
    return [...places.values()].map(([at, all]) => [at, [...all]])
  }
  #wear(at: Place, fresh: string[]) {
    if (!this.#kit) { this.#lacks = true; void this.land('high'); return }
    let said
    try { said = this.#kit.kit({ is: 'Wear', desk: this.#desk, part: at.part, dark: at.dark, lists: fresh }) } catch (e) {
      this.#later(e)
      // Most of them need nothing that is missing.
      if (fresh.length > 1) for (const l of fresh) this.#wear(at, [l])
      return
    }
    this.#wore(at, fresh, said)
  }
  #wore(at: Place, fresh: string[], said: WebKitSaid) {
    if (said.is !== 'Worn') return
    said[0].forEach((w, i) => {
      const own = key(at, fresh[i]!)
      notes()?.push([this.#is, at.part, at.dark, fresh[i], w.name, w.css, w.unknown])
      this.#worn.set(own, w.name)
      if (w.css.includes('[data-leaving]')) this.#leaves.add(own)
      if (w.css.includes('[data-unseen]')) this.#waits.add(own)
      if (w.css.includes('--cut: block')) this.#cuts.add(own)
      if (/transition-property:[^;]*\b(left|top)\b/.test(w.css)) this.#glides.add(own)
      for (const c of w.unknown) if (!this.unknown.has(c)) {
        this.unknown.add(c)
        // `UNKNOWN_TOLD` of the engine.
        if (this.unknown.size <= 50) console.warn(`there is no class "${c}", in "${fresh[i]}"`)
      }
      for (const rule of this.#ground.css(w.css).split('\n')) if (rule) this.#next.rules.push(rule)
    })
  }
  /** What was said beforehand of those nobody asked for yet. */
  #remember(lists: Iterable<[Place, string]>) {
    if (!this.#before || !this.dressed) return
    for (const [at, all] of this.#fresh(lists)) for (const l of all) {
      const w = this.#before.worn(this.#is, key(at, l))
      if (!w) continue
      this.#wore(at, [l], { is: 'Worn', 0: [w] })
      this.#took.push([at, l, w.name + w.css])
    }
  }
  /** `kit` learns what the page looks like, which it never heard, and is asked once more what was taken from before: that warms it, too. If it says anything else nothing of that counts. */
  async #again(kit: Asked) {
    const dress = this.#last
    if (!dress || !this.#before) return
    const said = await kitBy(kit, { is: 'Dress', desk: this.#desk, dress })
    if (said.is !== 'Dressed') return
    this.#desk = said.desk
    let same = said.css === this.#base_is
    const places = new Map<string, [Place, string[], string[]]>()
    for (const [at, l, was] of this.#took) { const of = key(at, ''), had = places.get(of) ?? [at, [], []]; had[1].push(l); had[2].push(was); places.set(of, had) }
    for (const [at, lists, was] of places.values()) {
      const now = same && await kitBy(kit, { is: 'Wear', desk: this.#desk, part: at.part, dark: at.dark, lists })
      if (now && (now.is !== 'Worn' || now[0].some((w, i) => w.name + w.css !== was[i]))) same = false
    }
    // Themes that came meanwhile are heard of where `kit` is here.
    if (dress !== this.#last) return
    this.#before = null
    if (same) return
    if (this.#base_is) console.warn('what this app was built with is not what web_kit.wasm says: build them together')
    this.#dressed(dress, said)
  }
  #landing: Promise<void> | null = null
  /** Brings `web_kit` here, if it is not. */
  land(priority: 'high' | 'low'): Promise<void> { return this.#landing ??= this.#land(priority) }
  async #land(priority: 'high' | 'low') {
    const d = this.#dresser
    if (!d || this.#kit) return
    await d.bring(priority)
    const dress = this.#last, was = this.#worn.size
    let whole = true
    try { await this.#again(d) } catch (e) { if (!(e instanceof Later)) throw e; whole = false }
    await d.home()
    if (this.#ground.ends.aborted) return
    this.#kit = d.guest
    this.#before = null
    const lacked = this.#lacks || this.#worn.size < was
    this.#lacks = false
    this.#dress = null
    const other = !whole || dress !== this.#last
    if (other && this.#last) { this.#said = null; this.dress(this.#last) } else if (this.dressed) this.#show()
    if (lacked || other) this.complete()
  }
  /** For tests: how many lists of classes nobody had asked for beforehand when the page was to begin, and of how many. */
  readonly began = { lacks: 0, of: 0 }
  #lacking(all: [Place, string][]): boolean { const n = this.#fresh(all).reduce((n, [, l]) => n + l.length, 0); this.began.lacks = n; this.began.of = this.#worn.size + n; return n > 0 }
  #gave = false
  /** When the rules are there for all of these, if some are missing and come: until then the page is better left as it is. Not for long, but the `first` has nothing before it. */
  comes(lists: () => [Place, string][], first: boolean): Promise<void> | null {
    const d = this.#dresser
    if (!d || this.#kit || this.#gave && !first) return null
    if (!this.#dress) { const all = lists(); this.#remember(all); if (first ? !this.#lacking(all) : !this.#fresh(all).length) return null }
    return Promise.race([this.land('high'), Promise.race([d.missed, ...first ? [] : [new Promise<void>(done => setTimeout(done, PATIENCE))]]).then(() => { this.#gave = true })])
  }
  leaves(at: Place, list: string): boolean { return this.#leaves.has(key(at, list)) }
  glides(at: Place, list: string): boolean { return this.#glides.has(key(at, list)) }
  cuts(at: Place, list: string): boolean { return this.#cuts.has(key(at, list)) }
  /** Most apps have none, and then nobody looks for one. */
  waits(at: Place, list: string): boolean { return this.#waits.size > 0 && this.#waits.has(key(at, list)) }
  /** The class that has the rules of a list, or `LACKS` if nobody can make them yet. */
  worn(at: Place, list: string): string { return list ? this.#worn.get(key(at, list)) ?? LACKS : '' }
  /** Of several `names` the innermost counts that there is, and for dark and light the innermost that says something. */
  within(at: Place, names: string): Place {
    const out = { ...at }
    for (const name of names.split('\n')) {
      const i = this.#parts.findLastIndex(p => p[0] === name)
      if (i >= 0) { out.part = i + 1; out.dark = this.#parts[i]![1] ?? out.dark }
    }
    return out
  }
  /** Where something with these classes is while it glides home, let go `by` from there at `fast` points a second. */
  thrown(at: Place, list: string, by: [number, number], fast: [number, number]): { ms: number, way: [number, number][] } | null {
    // It goes as its class says then, without the speed it had.
    if (!this.#kit) return null
    let said
    try { said = this.#kit.kit({ is: 'Throw', desk: this.#desk, part: at.part, classes: list, by, fast }) } catch (e) { this.#later(e); return null }
    return said.is === 'Thrown' && said.ms > 0 ? said : null
  }
}
