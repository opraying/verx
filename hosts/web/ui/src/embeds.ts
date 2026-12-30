// Web pages and films in the middle of the app: `iframe` and `video`.
import type { Page } from './page.ts'
import { type Node, text } from './tree.ts'
import type { UiHostBrowseStep, UiHostFilmStep } from './wire.gen.ts'

/** `HANDLES_DOING` and `FILM_STATES` of ui/engine/host. */
const HANDLES_DOING = 16384, STATES = ['Loading', 'Ready', 'Playing', 'Paused', 'Ended', 'Failed'] as const
/** How often one that plays says where it is, in milliseconds. */
const TELLS = 100

/** What is in an `iframe`. It runs its scripts, but never in the name of the app: a page of the app's own text has no origin at all, and one of the app's own site neither. */
export function framed(source: string): Record<string, string> {
  const may = 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals', rest = source.slice(1)
  if (source.startsWith('h')) return { srcdoc: rest, sandbox: may }
  if (!/^https?:\/\//i.test(rest)) return { srcdoc: '', sandbox: may }
  let own = false
  try { own = typeof location === 'object' && new URL(rest).origin === location.origin } catch { return { srcdoc: '', sandbox: may } }
  return { src: rest, sandbox: own ? may : may + ' allow-same-origin' }
}
/** The address of a film, or null. */
export const filmed = (source: string): string | null => /^a(https?:\/\/|data:video\/)/i.test(source) ? source.slice(1) : null

/** Where one leads by our buttons. What its own links did nobody tells. */
interface Trip { all: string[], at: number, loading: boolean }

export class Embeds {
  readonly #page: Page
  readonly #trips = new Map<bigint, { of: string, trip: Trip }>()
  readonly #said = new WeakMap<Element, string>()
  #ticks = 0

  constructor(page: Page) {
    this.#page = page
    const root = page.dom.root
    // None of these bubble.
    root.addEventListener('load', e => { if (e.target instanceof HTMLIFrameElement) this.#loaded(e.target) }, true)
    for (const kind of ['loadedmetadata', 'play', 'playing', 'pause', 'ended', 'error', 'seeked']) root.addEventListener(kind, e => { if (e.target instanceof HTMLVideoElement) this.#film(e.target, kind === 'seeked') }, true)
  }

  /** After each frame. */
  look(tree: Node) {
    const there = new Set<bigint>(), fresh: Array<() => void> = []
    const walk = (n: Node) => {
      const e = this.#page.dom.at.get(n.uid), of = text(n.props.source)
      if (e instanceof HTMLIFrameElement) {
        there.add(n.uid)
        if (this.#trips.get(n.uid)?.of !== of) {
          // One that a server wrote may be there already, and says so no more.
          this.#trips.set(n.uid, { of, trip: { all: [of], at: 0, loading: true } })
          fresh.push(() => this.#browsing(n.uid))
        }
      } else if (e instanceof HTMLVideoElement) {
        e.muted = n.props.__muted === true
        // Later it tells by itself. To ask at every frame would make the next one, for its time goes on.
        if (!this.#said.has(e)) fresh.push(() => this.#film(e, false))
      }
      n.kids.forEach(walk)
    }
    walk(tree)
    for (const uid of this.#trips.keys()) if (!there.has(uid)) this.#trips.delete(uid)
    if (fresh.length) queueMicrotask(() => { for (const f of fresh) f() })
  }

  browse(uid: bigint | undefined, id: string, step: UiHostBrowseStep) {
    const t = uid === undefined ? undefined : this.#trips.get(uid)?.trip
    if (uid === undefined || !t) { console.warn(`no web page has the id "${id}"`); return }
    if (step.is === 'Stop') { t.loading = false; this.#browsing(uid); return }
    if (step.is === 'Open') { t.all.splice(t.at + 1); t.all.push('a' + step[0]); t.at++ }
    else if (step.is === 'Back') { if (!t.at) return; t.at-- }
    else if (step.is === 'Forward') { if (t.at + 1 >= t.all.length) return; t.at++ }
    t.loading = true
    // Always a new one: one that is led elsewhere leaves an entry in the history of the browser, and that belongs to the app.
    this.#page.dom.renew(uid, framed(t.all[t.at]!), ['src', 'srcdoc', 'sandbox'])
    this.#browsing(uid)
  }
  film(uid: bigint | undefined, id: string, step: UiHostFilmStep) {
    const e = uid === undefined ? undefined : this.#page.dom.at.get(uid)
    if (!(e instanceof HTMLVideoElement)) { console.warn(`no film has the id "${id}"`); return }
    if (step.is === 'Pause') e.pause()
    else if (step.is === 'Seek') e.currentTime = step[0]
    // A browser may refuse one with sound that nobody pressed for. It stays where it is then.
    else e.play().catch(() => this.#film(e, true))
  }

  #hears(uid: bigint, e: Element): boolean { return this.#page.dom.at.get(uid) === e && (Number(this.#page.dom.specOf(e)?.node?.props.events ?? 0) & HANDLES_DOING) !== 0 }
  #loaded(e: HTMLIFrameElement) {
    const uid = this.#page.dom.specOf(e)?.uid, t = uid === undefined ? undefined : this.#trips.get(uid)?.trip
    if (uid === undefined || !t) return
    t.loading = false
    this.#browsing(uid)
  }
  #browsing(uid: bigint) {
    const e = this.#page.dom.at.get(uid), t = this.#trips.get(uid)?.trip
    if (!e || !t || !this.#hears(uid, e)) return
    const now = t.all[t.at]!, own = now.startsWith('h')
    const title = own && !t.loading ? new DOMParser().parseFromString(now.slice(1), 'text/html').title : ''
    this.#tell(uid, e, 'browsed', [t.loading, t.at > 0, t.at + 1 < t.all.length, t.loading ? 0.1 : 1, own ? '' : now.slice(1), title, ''], false)
  }

  #film(e: HTMLVideoElement, always: boolean) {
    const uid = this.#page.dom.specOf(e)?.uid
    if (uid === undefined || !this.#hears(uid, e)) return
    // One of the app is not fetched before it plays, and could.
    const own = e.readyState < 1 && e.paused ? this.#page.assets.film(text(this.#page.dom.specOf(e)?.node?.props.source)) : null
    const state: typeof STATES[number] = e.error ? 'Failed' : own ? 'Ready' : e.readyState < 1 ? 'Loading' : e.ended ? 'Ended' : !e.paused ? 'Playing' : e.played.length || e.currentTime ? 'Paused' : 'Ready'
    this.#tell(uid, e, 'played', [STATES.indexOf(state), e.currentTime, own ? own.seconds : Number.isFinite(e.duration) ? e.duration : 0, e.error ? e.error.message || 'it cannot be played' : ''], always)
    if (state === 'Playing' && !this.#ticks) this.#ticks = window.setInterval(() => this.#tick(), TELLS)
  }
  #tick() {
    const all = [...this.#page.dom.root.querySelectorAll('video')].filter(e => !e.paused && !e.ended)
    if (!all.length) { clearInterval(this.#ticks); this.#ticks = 0 }
    for (const e of all) this.#film(e, false)
  }
  #tell(uid: bigint, e: Element, name: string, all: Array<boolean | number | string>, always: boolean) {
    const said = JSON.stringify(all)
    if (!always && this.#said.get(e) === said) return
    this.#said.set(e, said)
    this.#page.tell(uid, { is: 'Custom', 0: name, 1: all.map(x => typeof x === 'boolean' ? { is: 'Bool', 0: x } : typeof x === 'number' ? { is: 'Num', 0: x } : { is: 'Str', 0: x }) })
  }
}