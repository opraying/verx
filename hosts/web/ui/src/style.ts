// The style sheets of the page: one that all have, and one that grows with the classes that come up.
import type { Ground } from './ground.ts'
import type { Guest } from './guest.ts'
import { Later } from './rest.ts'
import type { GuestUiDress, UiHostTone } from './wire.gen.ts'

/** Where on the page something is: in a part with a design of its own, by its number, and dark or light if a part says so. */
export interface Place { part: number, dark: boolean | null }
export const PAGE: Place = { part: 0, dark: null }
/** Where a browser keeps what the user wants of dark and light. `ui/html/document.blood` reads it too, before anything is seen. */
const TONE = 'ui_tone'
const kept = (): boolean | null => { try { const t = localStorage.getItem(TONE); return t ? t === 'dark' : null } catch { return null } }
const key = (at: Place, list: string) => `${at.part} ${at.dark} ${list}`

/** Instead of a class whose rules are still missing. An element that has another keeps that until then: see `Dom`. */
export const LACKS = 'lacks'

export class Style {
  readonly #kit: Guest
  readonly #ground: Ground
  readonly #base = new CSSStyleSheet()
  readonly #rules = new CSSStyleSheet()
  #desk = 0n
  get dressed(): boolean { return this.#desk !== 0n }
  /** Whether nothing that was asked for is missing. */
  get whole(): boolean { return this.dressed && !this.#lacks }
  #worn = new Map<string, string>()
  /** The lists that say how something goes, and those with which it glides when it gets another place. */
  readonly #leaves = new Set<string>()
  readonly #glides = new Set<string>()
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
    void this.#kit.rest?.load(e.part, 'high')
    if (this.#lacks) return
    this.#lacks = true
    this.#kit.has(e.part).then(() => { this.#lacks = false; const d = this.#dress; this.#dress = null; if (d) this.dress(d); this.complete() }, () => {})
  }

  constructor(kit: Guest, ground: Ground) {
    this.#kit = kit
    this.#ground = ground
    if (ground.whole) {
      this.#wanted = kept()
      // From another tab.
      addEventListener('storage', e => { if (e.key === TONE || e.key === null) { this.#wanted = kept(); if (this.dressed) this.tone() } }, { signal: ground.ends })
    }
    ground.tree.adoptedStyleSheets.push(this.#base, this.#rules)
  }

  dress(dress: GuestUiDress) {
    this.#dress = null
    let said
    try { said = this.#kit.kit({ is: 'Dress', desk: this.#desk, dress }) } catch (e) { this.#dress = dress; this.#later(e); return }
    if (said.is !== 'Dressed') return
    this.#desk = said.desk
    this.#parts = dress.parts
    this.#base.replaceSync(this.#ground.css(said.css))
    this.#rules.replaceSync('')
    this.#worn.clear()
    this.#leaves.clear()
    this.#glides.clear()
    this.#waits.clear()
    this.#dark = dress.dark
    this.tone()
    this.#ground.top.dir = dress.mirrored ? 'rtl' : 'ltr'
  }
  /** What the app says, or null: as the system. */
  #dark: boolean | null = null
  /** What the user says, which counts if the app says nothing. */
  #wanted: boolean | null = null
  /** Dark or light, also when the system changes while the page is open: the app says nothing new then. */
  tone() {
    const root = this.#ground.top, dark = this.#dark ?? this.#wanted ?? matchMedia('(prefers-color-scheme: dark)').matches
    if (this.#toned === dark) return
    // The page itself is another one at once. What says that its colors change slowly, for the pointer, would stay behind: light buttons on dark ground.
    const tree = this.#ground.tree, goes = this.#toned === null ? null : new Set(tree.getAnimations())
    this.#toned = dark
    root.classList.toggle('dark', dark)
    root.dataset.theme = root.style.colorScheme = dark ? 'dark' : 'light'
    if (goes) for (const a of tree.getAnimations()) if (a instanceof CSSTransition && !goes.has(a)) a.finish()
  }
  #toned: boolean | null = null
  /** `Todo.tone`. In somebody else's page it is for as long as that is open. */
  want(to: UiHostTone) {
    this.#wanted = to === 'System' ? null : to === 'Other' ? !this.#ground.top.classList.contains('dark') : to === 'Dark'
    if (this.#ground.whole) try { if (this.#wanted === null) localStorage.removeItem(TONE); else localStorage.setItem(TONE, this.#wanted ? 'dark' : 'light') } catch { /* A browser may keep nothing. */ }
    this.tone()
  }

  /** Asks for all that are new at once. */
  prepare(lists: Iterable<[Place, string]>) {
    const places = new Map<string, [Place, Set<string>]>()
    for (const [at, l] of lists) {
      if (!l || this.#worn.has(key(at, l))) continue
      const of = key(at, ''), had = places.get(of)
      if (had) had[1].add(l); else places.set(of, [at, new Set([l])])
    }
    for (const [at, all] of places.values()) this.#wear(at, [...all])
  }
  #wear(at: Place, fresh: string[]) {
    let said
    try { said = this.#kit.kit({ is: 'Wear', desk: this.#desk, part: at.part, dark: at.dark, lists: fresh }) } catch (e) {
      this.#later(e)
      // Most of them need nothing that is missing.
      if (fresh.length > 1) for (const l of fresh) this.#wear(at, [l])
      return
    }
    if (said.is !== 'Worn') return
    said[0].forEach((w, i) => {
      const own = key(at, fresh[i]!)
      this.#worn.set(own, w.name)
      if (w.css.includes('[data-leaving]')) this.#leaves.add(own)
      if (w.css.includes('[data-unseen]')) this.#waits.add(own)
      if (/transition-property:[^;]*\b(left|top)\b/.test(w.css)) this.#glides.add(own)
      for (const c of w.unknown) this.unknown.add(c)
      for (const rule of this.#ground.css(w.css).split('\n')) if (rule) try { this.#rules.insertRule(rule, this.#rules.cssRules.length) } catch { this.unknown.add(rule) }
    })
  }
  leaves(at: Place, list: string): boolean { return this.#leaves.has(key(at, list)) }
  glides(at: Place, list: string): boolean { return this.#glides.has(key(at, list)) }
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
    let said
    try { said = this.#kit.kit({ is: 'Throw', desk: this.#desk, part: at.part, classes: list, by, fast }) } catch (e) { this.#later(e); return null }
    return said.is === 'Thrown' && said.ms > 0 ? said : null
  }
}
