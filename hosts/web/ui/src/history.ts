// The address of the page and the way back and forward. Each entry of the browser keeps the address and what the app wrote down of where one was
// (`Ui.here`, `Ui.resumes`); going there gives the app that back, or the address where it can do nothing with it.
import { Scrolls, type Tops } from './scrolls.ts'
import type { Dom } from './dom.ts'
import { focusIn } from './ground.ts'
import { retell } from './jumps.ts'
import { before, type Languages, NONE, saysLanguage } from './languages.ts'
import type { GuestUiHeard, GuestUiPoke, UiHostOutside } from './wire.gen.ts'

interface Place { url: string, resume: string | null }
/** `before` is what the entry before says, to know when the app itself goes back there. */
/** `marks`: how many entries before it are other places in the same page, which the app knows nothing of. */
interface Kept extends Place { at: number, before: Place | null, tops?: Tops, marks?: number }

const same = (a: Place, b: Place) => a.url === b.url && a.resume === b.resume
const path = (url: string) => url.replace(/[?#].*/s, '')
const whole = (url: string) => url.replace(/#.*/s, '')
const heard = (it: GuestUiHeard): GuestUiPoke => ({ is: 'Heard', 0: it })

/** The entries of a browser, or of an app that has none there. */
export interface Entries {
  readonly href: string
  readonly state: unknown
  push(state: unknown, path: string): void
  replace(state: unknown, path?: string): void
  go(by: number): void
  /** Hears when it went somewhere. */
  popped(f: (state: unknown) => void): void
  title(title: string): void
  /** Whether there is nothing at this address: no search engine is to keep it. */
  nowhere(yes: boolean): void
  /** What the page says of itself to search engines, each empty if there is nothing to say. `at` is an address in the app, or a whole one. The app lies at `base` here. */
  about(text: string, at: string, base: string): void
}
function tag<T extends 'meta' | 'link'>(which: string, name: T, how: Partial<HTMLElementTagNameMap[T]>, value: Partial<HTMLElementTagNameMap[T]> | null) {
  const had = document.head.querySelector<HTMLElementTagNameMap[T]>(which)
  if (!value) had?.remove(); else if (had) { for (const [k, v] of Object.entries(value)) if ((had as unknown as Record<string, unknown>)[k] !== v) Object.assign(had, { [k]: v }) } else document.head.append(Object.assign(document.createElement(name), how, value))
}
export function browser(languages: Languages = NONE): Entries {
  history.scrollRestoration = 'manual'
  return {
    get href() { return location.href }, get state() { return history.state },
    push: (state, path) => history.pushState(state, '', path), replace: (state, path) => history.replaceState(state, '', path), go: by => history.go(by),
    popped: f => addEventListener('popstate', e => f(e.state)), title: title => { document.title = title },
    nowhere: yes => { const had = document.querySelector('meta[name=robots]'); if (!yes) had?.remove(); else if (!had) document.head.append(Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' })) },
    about(text, at, base) {
      tag('meta[name=description]', 'meta', { name: 'description' }, text ? { content: text } : null)
      // Whoever runs the site said by which name it goes, and this browser may have come by another one: `opened` in ui/html/document.blood. Put together as in card.blood.
      const said = document.documentElement.dataset.site, tongue = before(languages, languages.now), root = said ?? location.origin + base.slice(0, base.length - 1 - tongue.length), site = root + tongue
      const own = at && (at.startsWith('/') ? site + at : at)
      // What the server wrote of this page knows more: which languages it is there in, and as which of them it counts.
      if (languages.all.length) {
        const had = document.head.querySelector<HTMLLinkElement>('link[rel=canonical]')?.href
        if (had && at.startsWith('/') && languages.all.some(l => new URL(root + before(languages, l) + at).href === had)) return
        for (const e of document.head.querySelectorAll('link[rel=alternate][hreflang]')) e.remove()
      }
      tag('link[rel=canonical]', 'link', { rel: 'canonical' }, own ? { href: own } : null)
    },
  }
}
/** For an app in somebody else's page. `told` hears where it is. */
export function memory(at: string, told: (here: { url: string, title: string }) => void): Entries {
  const all: Array<{ path: string, state: unknown }> = [{ path: at, state: null }]
  let now = 0, heard: (state: unknown) => void = () => {}, title = '', said = ''
  const tell = () => { const here = { url: all[now]!.path, title }, next = JSON.stringify(here); if (next !== said) { said = next; queueMicrotask(() => told(here)) } }
  return {
    get href() { return new URL(all[now]!.path, location.origin).href }, get state() { return all[now]!.state },
    push(state, path) { all.splice(++now); all.push({ path, state }); tell() },
    replace(state, path) { all[now] = { path: path ?? all[now]!.path, state }; tell() },
    go(by) { const to = now + by; if (all[to]) queueMicrotask(() => { now = to; heard(all[to]!.state); tell() }) },
    popped(f) { heard = f }, title(t) { title = t; tell() }, nowhere() {}, about() {},
  }
}

export class History {
  /** Where everything of the app lies: `/`, or `/mail/`. */
  readonly #base: string
  readonly #poke: (...all: GuestUiPoke[]) => boolean
  /** The entry the browser is at. */
  #now: Kept
  /** What the app said last. */
  #said: Place | null = null
  /** The user wanted to go there and the app asked first. */
  #wanted: Kept | null = null
  /** The address that somebody came by, if it ends in `#name`: the app knows its pages, and not the places in them. */
  #mark = ''
  /** The browser is on its way because we said so. */
  #going = false
  /** The app is being told, and is not to be followed meanwhile. */
  #telling = false
  readonly #scrolls: Scrolls
  readonly #entries: Entries
  readonly #dom: Dom

  readonly #languages: Languages
  readonly #find: (id: string) => Element | undefined

  constructor(entries: Entries, base: string, dom: Dom, ends: AbortSignal, poke: (...all: GuestUiPoke[]) => boolean, find: (id: string) => Element | undefined, languages: Languages = NONE) {
    this.#find = find
    this.#languages = languages
    this.#entries = entries
    this.#dom = dom
    this.#scrolls = new Scrolls(dom, ends, () => { if (!this.#going) this.#keep() })
    this.#base = base
    this.#poke = poke
    this.#now = this.#entry(entries.state)
    entries.popped(state => this.#popped(state))
  }

  /** Brings the app to where the address says, before it is shown for the first time. Whoever wrote the page beforehand knew only its address: where it is
      `written` the app is brought to that alone, and hears what it came over once it has taken the page as it is. */
  begin(written = false) {
    const { url, resume, tops } = this.#now
    this.#telling = true
    this.#mark = url.includes('#') ? url : ''
    if (resume !== null && !written) this.#poke(heard({ is: 'Resumed', 0: resume }))
    if (this.#said?.url !== url && url !== '/') this.#poke(heard({ is: 'Opened', 0: url }))
    this.#telling = false
    if (written) this.#later = this.#now
    // An address without a page: it says where the app is instead.
    else if (this.#said) this.#replace(this.#said)
    this.#first = tops
    // What was written beforehand has its names, and the browser went there by itself.
    if (!tops) this.#place(url, written)
  }
  #first: Tops | undefined
  #later: Kept | null = null
  /** The page is the app's now. */
  taken() {
    const was = this.#later
    if (!was) return
    this.#later = null
    document.querySelector('style[data-still]')?.remove()
    this.#telling = true
    if (was.resume !== null) this.#poke(heard({ is: 'Resumed', 0: was.resume }))
    if (this.#said && this.#said.url !== was.url) this.#poke(heard({ is: 'Opened', 0: was.url }))
    this.#telling = false
    if (this.#said) this.#replace(this.#said)
    // By a name in the address, or by whoever read it already.
    for (const e of this.#scrolls.moved()) retell(e)
  }
  /** After each frame. */
  shown() { this.#scrolls.arrive(this.#find); if (this.#first) { const tops = this.#first; this.#first = undefined; this.#scrolls.back(tops, this.#scrolls.moved()) } else this.#scrolls.shown() }

  #nowhere = false
  #about = ''
  /** What the view declared. */
  told(o: UiHostOutside) {
    if (o.nowhere !== this.#nowhere) this.#entries.nowhere(this.#nowhere = o.nowhere)
    if (o.here?.title) this.#entries.title(o.here.title)
    const at = o.here?.url ? new URL(o.here.url, location.origin) : null
    const about: [string, string] = o.nowhere ? ['', ''] : [o.about?.text.trim().split(/\s+/).join(' ') ?? '', o.about?.counts_as || (at ? at.pathname + at.search : '')]
    if (about.join('\n') !== this.#about) { this.#about = about.join('\n'); this.#entries.about(...about, this.#base) }
    if (!at) return
    let url = at.pathname + at.search + at.hash
    if (this.#mark) { if (whole(this.#mark) === url) url = this.#mark; else if (url !== this.#mark) this.#mark = '' }
    // The app itself says a place in a page: a field of its address, `place` in core/routes.
    if (url.includes('#') && url !== this.#said?.url && url !== this.#now.url) this.#place(url)
    this.#said = { url, resume: o.resumes?.[1] ?? null }
  }

  /** Once the app is done: the address follows it. */
  follow() {
    const said = this.#said, now = this.#now
    if (!said || this.#going || this.#telling || same(said, now)) return
    if (this.#wanted && same(said, this.#wanted)) this.#go(this.#wanted.at - now.at)
    // The same page, with something else about it.
    else if (path(said.url) === path(now.url)) this.#replace(said)
    else if (now.before && said.resume !== null && same(said, now.before)) this.#go(-1 - (now.marks ?? 0))
    else { this.#push({ ...said, at: now.at + 1, before: { url: now.url, resume: now.resume } }); this.#start() }
    this.#wanted = null
  }
  #push(to: Kept) {
    this.#keep()
    this.#scrolls.leave()
    this.#now = to
    this.#entries.push({ blood: to }, this.#href(to.url))
  }

  /** A browser begins at the top of another page: the next Tab leads to the first thing in it. Not where something has the focus, which stayed or was given it. */
  #start() {
    const root = this.#dom.root, focus = focusIn(root)
    if (focus && focus !== document.body && root.contains(focus)) return
    root.tabIndex = -1
    root.focus({ preventScroll: true })
    root.blur()
    root.removeAttribute('tabindex')
  }

  /** Goes to an address of the app. False if it has no such page. */
  open(href: string): boolean {
    const url = this.inside(href)
    if (url === null) return false
    if (this.#said?.url === url) {
      // The page stays. What was open over it, a menu with this very link, hears that somebody went on.
      this.#telling = true
      this.#poke(heard({ is: 'Opened', 0: url }))
      this.#telling = false
      this.#place(url)
      this.#scrolls.arrive(this.#find)
      return true
    }
    // Only another place in the page that is seen.
    if (this.#said && whole(this.#said.url) === whole(url) && url.includes('#')) {
      const now = this.#now
      this.#mark = url
      this.#said = { ...this.#said, url }
      this.#push({ ...this.#said, at: now.at + 1, before: now.before, marks: (now.marks ?? 0) + 1 })
      // Its address may have a field for that.
      this.#telling = true
      this.#poke(heard({ is: 'Opened', 0: url }))
      this.#telling = false
      this.#place(url)
      this.#scrolls.arrive(this.#find)
      // Who loads the page again at once finds it there too: a browser does not wait for what is written as it leaves.
      this.#keep()
      return true
    }
    this.#mark = url.includes('#') ? url : ''
    this.#place(url)
    this.#poke(heard({ is: 'Opened', 0: url }))
    const is = this.#said?.url === url
    if (!is) this.#place('')
    return is
  }

  /** `href` as the app says it, or null if it leads out of it. */
  inside(href: string): string | null {
    const to = new URL(href, this.#entries.href)
    // That of the first language is before all others too.
    return to.origin === location.origin && to.pathname.startsWith(this.#base) && !saysLanguage(this.#languages, '/' + to.pathname.slice(this.#base.length)) ? '/' + to.pathname.slice(this.#base.length) + to.search + to.hash : null
  }

  /** Whether it is a page of this site in a language that its address names, and not the one that is shown. */
  leaves(href: string): boolean {
    const to = new URL(href, this.#entries.href)
    const { base } = this.#languages
    return to.origin === location.origin && to.pathname.startsWith(base + '/') && saysLanguage(this.#languages, to.pathname.slice(base.length)) && this.inside(href) === null
  }

  /** If the page has something by the name after the `#`, it goes there as soon as it is shown, as any page does. */
  #place(url: string, written = false) {
    let name = url.split('#')[1] ?? ''
    try { name = decodeURIComponent(name) } catch { /* It is one as it stands. */ }
    this.#scrolls.goal(name && !(written && this.#dom.root.querySelector('#' + CSS.escape(name))) ? name : '')
  }

  #href(url: string): string { return this.#base + url.slice(1) }
  #entry(state: unknown): Kept {
    const url = this.inside(this.#entries.href) ?? '/', was = (state as { blood?: Kept } | null)?.blood
    return was && was.url === url ? was : { url, resume: null, at: 0, before: null }
  }
  #replace(to: Place) {
    this.#now = { ...this.#now, ...to }
    this.#entries.replace({ blood: this.#now }, this.#href(to.url))
  }
  /** The entry as it is, with how far everything is scrolled. */
  #keep() { this.#now = { ...this.#now, tops: this.#scrolls.tops }; this.#entries.replace({ blood: this.#now }) }
  #go(by: number) { if (by) { this.#going = true; this.#entries.go(by) } }

  #popped(state: unknown) {
    const from = this.#now, to = this.#entry(state)
    // Another place in the page that is seen.
    const within = this.#said !== null && this.#said.url !== to.url && whole(this.#said.url) === whole(to.url), had = within ? new Set<Element>() : this.#scrolls.here()
    this.#now = to
    if (this.#going) { this.#going = false; this.follow(); if (this.#now.at === to.at) this.#scrolls.back(to.tops, this.#scrolls.moved()); return }
    this.#wanted = null
    this.#telling = true
    this.#mark = to.url.includes('#') ? to.url : ''
    if (!to.tops) this.#place(to.url)
    if (within) this.#said = { ...this.#said!, url: to.url }
    // Something was seen to happen: it goes there, or it asks whether it may.
    let did = to.resume !== null && this.#poke(heard({ is: 'Resumed', 0: to.resume }))
    if (this.#said?.url !== to.url && !did) did = this.#poke(heard({ is: 'Opened', 0: to.url }))
    this.#telling = false
    if (!this.#said) return
    if (this.#said.url === to.url) {
      // In the same page what was at its beginning then is not there by itself.
      const tops = within && (to.tops || !to.url.includes('#')) ? { ...this.#scrolls.starts, ...to.tops } : to.tops
      this.#scrolls.back(tops, had); this.#scrolls.arrive(this.#find)
      if (!same(this.#said, to)) this.#replace(this.#said)
      if (within) this.#keep()
      return
    }
    // The app stays where it is, so the browser goes back to there.
    this.#wanted = to
    if (from.at !== to.at) this.#go(from.at - to.at)
    else this.#replace(this.#said)
  }
}
