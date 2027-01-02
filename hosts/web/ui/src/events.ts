// What the user does, as the events of ui/engine/host/protocol.blood. One listener for each sort, on the document.
import type { Spec } from './element.ts'
import { focusIn } from './ground.ts'
import { jumped } from './jumps.ts'
import { isField } from './layers.ts'
import { calm } from './moves.ts'
import { Owns } from './own.ts'
import { held, type Keys, NOBODY } from './held.ts'
import { CONTEXT_MENU, type Page } from './page.ts'
import { text } from './tree.ts'
import type { UiCoreHostEvent, UiHostChord, UiHostHeld } from './wire.gen.ts'

const PRESS = 1, KEY = 2, POINTER = 16, HOVER = 32, SCROLL = 64, FOCUS = 128, SCROLLING = 8192
/** So long nothing is heard of a scroll until it stands still, in milliseconds: `QUIET` of ui/engine/host/snapping.blood. A browser has `scrollend` for it, but not every one. */
const QUIET = 150
const SIGNS: Record<string, string> = { BracketLeft: '[', BracketRight: ']', Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Semicolon: ';', Quote: "'", Minus: '-', Equal: '=', Backquote: '`' }
/** The key of a shortcut on a keyboard with other letters than the Latin ones, by its place: there `key` is "с" where a shortcut says "c". One with Latin letters goes by its own, wherever they
 *  are. The digits are always those of their row, which a French keyboard gives with Shift only. `ui_host.shortcut_key` is the same for a window of ours. */
function underneath(e: KeyboardEvent): string | undefined {
  if (!e.shiftKey && /^Digit\d$/.test(e.code)) return e.code.slice(5)
  return [...e.key].length === 1 && e.key > '~' ? /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : SIGNS[e.code] : undefined
}

const NAMES: Record<string, string> = { ' ': 'Space' }
const same = (a: UiHostChord, b: UiHostChord) => a.key === b.key && a.cmd === b.cmd && a.ctrl === b.ctrl && a.alt === b.alt && a.shift === b.shift
/** `Chord.parse`. */
function chordOf(name: string): UiHostChord {
  const [, before, key] = /^((?:\w+\+)*)(.+)$/.exec(name.toLowerCase())!, all = before!.split('+')
  return { cmd: all.includes('cmd') || all.includes('mod'), ctrl: all.includes('ctrl'), alt: all.includes('alt'), shift: all.includes('shift'), key: key! }
}

export class Events {
  readonly #page: Page
  #over: bigint[] = []
  /** Where the pointer was last said to be on those that asked. */
  #points = new Map<bigint, [number, number]>()
  #menuKey = false
  /** A field gets the focus back at once. */
  #ending = false
  /** A drag does not press what it ends on. */
  #dragged = false

  constructor(page: Page) {
    this.#page = page
    const root = page.dom.root, { keys, whole, top, ends: signal } = page.ground
    root.addEventListener('click', e => this.#click(e))
    // A key for the menu is told as a press on what has the focus, and without one it may be outside of the app.
    addEventListener('keydown', e => { this.#menuKey = e.key === 'ContextMenu' || e.key === 'F10' && e.shiftKey }, { capture: true, signal })
    addEventListener('pointerdown', () => { this.#menuKey = false }, { capture: true, signal })
    addEventListener('contextmenu', e => {
      const key = this.#menuKey, on = e.composedPath()
      this.#menuKey = false
      if (key ? page.layers.focused !== null || ![null, document.body, top].includes(document.activeElement as HTMLElement | null) && !on.includes(root) : !on.includes(root) || (e as PointerEvent).pointerType === 'touch') return
      if (page.menuOfChosen(key ? null : [e.clientX, e.clientY])) { e.preventDefault(); e.stopPropagation() }
    }, { capture: true, signal })
    root.addEventListener('contextmenu', e => { const s = this.#at(e); if (s && page.menu(s.uid!, e.clientX, e.clientY, held(e))) e.preventDefault() })
    root.addEventListener('input', e => this.#input(e))
    // A word of an input method is told when it is there, and until then the app does not touch the field.
    root.addEventListener('compositionstart', e => { page.dom.composing = e.target as Element; page.inks.typed(e.target) })
    root.addEventListener('compositionend', e => { page.dom.composing = null; this.#input(e) })
    // Where it is told depends on the browser: at the document, or at the field.
    for (const on of new Set([document, page.ground.tree])) on.addEventListener('selectionchange', () => { if (!page.dom.composing) page.selects() }, { signal })
    keys.addEventListener('keydown', e => this.#key(e as KeyboardEvent))
    root.addEventListener('mousedown', e => this.#keepFocus(e))
    addEventListener('blur', () => page.layers.closeAll(), { signal })
    for (const kind of ['keydown', 'keyup', 'pointermove', 'pointerdown'] as const) addEventListener(kind, e => page.holds(e), { capture: true, signal })
    // Which keys go up while another window is in front, nobody tells.
    addEventListener('blur', () => page.holds({ metaKey: false, ctrlKey: false, altKey: false, shiftKey: false }), { signal })
    if (!whole) {
      // Keys are for the app once it was pressed, also where that gives nothing the focus. A press elsewhere in the page is one beside everything.
      root.addEventListener('pointerdown', () => { if (!focusIn(root)) top.focus({ preventScroll: true }) }, true)
      document.addEventListener('pointerdown', e => { if (!e.composedPath().includes(root)) page.layers.closeAll() }, { capture: true, signal })
    }
    root.addEventListener('focusin', e => this.#focus(e, true))
    root.addEventListener('focusout', e => this.#focus(e, false))
    root.addEventListener('pointerover', e => this.#hover(e.pointerType === 'touch' ? undefined : this.#at(e), e))
    root.addEventListener('pointerleave', e => { this.#hover(undefined, e); this.#point(null, e) })
    root.addEventListener('pointerdown', e => this.#down(e), true)
    root.addEventListener('pointermove', e => this.#move(e))
    root.addEventListener('pointerup', e => this.#up(e, false))
    root.addEventListener('pointercancel', e => this.#up(e, true))
    root.addEventListener('scroll', e => { this.#goes(e); this.#scroll(e) }, { capture: true, passive: true })
    // Of a finger that scrolls, a browser has no `pointerup`.
    for (const name of ['touchstart', 'touchend', 'touchcancel'] as const) root.addEventListener(name, e => { this.#fingers = e.touches.length; if (!this.#fingers) for (const x of this.#going.keys()) this.#rests(x) }, { capture: true, passive: true })
    signal.addEventListener('abort', () => { for (const wait of this.#going.values()) clearTimeout(wait) })
    let asked = false
    const look = () => { if (!asked) { asked = true; requestAnimationFrame(() => { asked = false; page.poke() }) } }
    const sizes = new ResizeObserver(look)
    sizes.observe(root)
    signal.addEventListener('abort', () => sizes.disconnect())
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => page.tone(), { signal })
    for (const query of ['(prefers-color-scheme: dark)', '(prefers-reduced-motion: reduce)', '(pointer: coarse)']) matchMedia(query).addEventListener('change', look, { signal })
    for (const name of ['online', 'offline']) window.addEventListener(name, () => page.poke({ is: 'Heard', 0: { is: 'Rang', 0: 'device.changed' } }), { signal })
    document.addEventListener('visibilitychange', () => page.poke({ is: 'Heard', 0: { is: 'Presence', 0: document.hidden ? 'Away' : 'Front' } }), { signal })
  }

  #at(e: Event): Spec | undefined { return this.#page.dom.spec(e.target) }
  #hears(s: Spec, what: number): boolean { return this.#page.way(s.uid!).some(h => h.hears & what) }
  /** Where a pointer is in the element of a node. */
  #in(s: Spec, e: MouseEvent): [number, number] { return this.#page.within(s.uid!, e.clientX, e.clientY) ?? [0, 0] }
  #send(s: Spec, event: UiCoreHostEvent, e?: Keys, clicks = 0, spot: [number, number] | null = null): boolean {
    return this.#page.poke({ is: 'Event', path: this.#page.way(s.uid!, spot), event, held: e ? held(e, clicks) : NOBODY, lands: false })
  }

  /** The same, and whether the app did something about just this. */
  #ask(s: Spec, event: UiCoreHostEvent, e: MouseEvent, spot: [number, number] | null = null): boolean {
    return this.#page.ask({ is: 'Event', path: this.#page.way(s.uid!, spot), event, held: held(e, e.detail), lands: false })
  }

  #click(e: MouseEvent) {
    if (this.#dragged) { this.#dragged = false; e.preventDefault(); return }
    this.#page.layers.clicked(e.target)
    const link = e.target instanceof Element ? e.target.closest('[data-link]') : null
    const s = this.#at(e)
    if (!s) return
    // A page in another language is loaded, as one of another site is, and the app knows no such address.
    const leads = e.target instanceof Element ? e.target.closest('a[href]') : null
    if (leads instanceof HTMLAnchorElement && this.#page.history.leaves(leads.href)) return
    if (link) {
      const to = link.getAttribute('data-link')!
      if (!link.hasAttribute('href')) e.preventDefault()
      const did = this.#ask(s, { is: 'Custom', 0: 'link', 1: [{ is: 'Str', 0: to }] }, e)
      this.#lead(link, e, did)
      return
    }
    if (isField(e.target)) return
    const own = this.#page.nodes(s.uid!)[0]
    if (own?.kind === 'menu_button') { this.#page.menus.button(own); return }
    if (own?.kind === 'segmented') {
      const id = e.target instanceof Element ? e.target.closest('[data-choice]')?.getAttribute('data-choice') : null
      if (typeof id === 'string' && id !== own.props.selected) this.#page.tell(own.uid, { is: 'ChangeStr', 0: id })
      return
    }
    const did = this.#hears(s, PRESS) && this.#ask(s, { is: 'Press' }, e, this.#in(s, e))
    this.#lead(e.target instanceof Element ? e.target.closest('a[href]') : null, e, did)
  }
  /** A link to a page of the app does not load everything again. One that is to open elsewhere is the browser's. */
  #lead(link: Element | null, e: MouseEvent, did: boolean) {
    if (!(link instanceof HTMLAnchorElement) || !link.href || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.defaultPrevented) return
    if (this.#page.history.inside(link.href) === null) return
    e.preventDefault()
    // It will do it when it can.
    if (did || this.#page.stands) return
    if (!this.#page.history.open(link.href) && !this.#page.stands) location.href = link.href
  }
  #input(e: Event) {
    const s = this.#at(e), t = e.target
    this.#page.grown.typed(t)
    if (!s || this.#page.dom.composing === t) return
    if (t instanceof HTMLInputElement && t.type === 'checkbox') this.#send(s, { is: 'ChangeBool', 0: t.checked })
    else if (t instanceof HTMLInputElement && t.type === 'range') this.#send(s, { is: 'ChangeNum', 0: t.valueAsNumber })
    else if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) this.#send(s, { is: 'Edit', 0: t.value })
    // While a part of the app is on its way it knows nothing of it yet.
    if (!this.#page.stands) this.#page.dom.settle(t as Element)
    this.#page.inks.typed(t)
  }
  /** In the order of a window of ours: Escape, a shortcut, the popover that listens, what has the focus, the arrows of a group, and then the browser. */
  #key(e: KeyboardEvent) {
    // While an input method composes, the keys are its own.
    if (e.isComposing || e.keyCode === 229 || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return
    const page = this.#page, layers = page.layers
    layers.keyed = true
    if (!e.metaKey && Owns.wantsKeys(page, focusIn(page.dom.root))) return
    if (this.#chooses(e) || this.#keyed(e)) e.preventDefault()
    else if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLElement && e.target.localName !== 'button' && e.target.role && !e.target.role.endsWith('dialog') && !isField(e.target) && this.#at(e) && !(e.target.localName === 'a' && e.target.hasAttribute('href'))) { e.preventDefault(); e.target.click() }
  }
  /** The arrows in one of a few: the next one is chosen, and has the focus. */
  #chooses(e: KeyboardEvent): boolean {
    const at = focusIn(this.#page.dom.root), all = at?.parentElement
    if (!(at instanceof HTMLElement) || !at.hasAttribute('data-choice') || !all || e.metaKey || e.ctrlKey || e.altKey) return false
    const on = getComputedStyle(at).direction === 'rtl' ? -1 : 1, by = { ArrowRight: on, ArrowLeft: -on, ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (!by) return false
    const to = all.children[([...all.children].indexOf(at) + by + all.children.length) % all.children.length] as HTMLElement
    to.focus()
    to.click()
    return true
  }
  #keyed(e: KeyboardEvent): boolean {
    const page = this.#page, layers = page.layers, plain = !(e.metaKey || e.ctrlKey || e.altKey), field = isField(focusIn(page.dom.root))
    // What is in the hand has its keys before anything else.
    if (page.drags.carries.byKeys) return page.drags.carries.key(e, layers.focused)
    if (field && this.#takes(e, layers.focused)) return true
    if (plain && e.key === 'Escape' && (this.#cancel() || layers.close())) return true
    const own = layers.listening(), focus = layers.focused
    // The key for the menu of what has the focus. Elsewhere than on a Mac the browser has one, and says so.
    if (e.ctrlKey && !e.metaKey && !e.altKey && e.key === 'Enter' && focus !== null && own === null && /Mac/.test(navigator.userAgent)) { const r = page.dom.at.get(focus)?.getBoundingClientRect(); if (r && page.menu(focus, r.x + Math.min(r.width / 2, 24), r.bottom)) return true }
    if (e.ctrlKey && !e.metaKey && !e.altKey && e.key === 'Enter' && focus === null && own === null && /Mac/.test(navigator.userAgent) && page.menuOfChosen(null)) return true
    if ((!plain || /^F\d+$/.test(e.key) || (focus === null && own === null)) && this.#chord(e)) return true
    // What a letter does in a field is told once it is there.
    if (field && plain && e.key.length === 1) return false
    const name = NAMES[e.key] ?? e.key
    const tell = (uid: bigint) => page.way(uid).some(h => h.hears & KEY) && page.ask({ is: 'Event', path: page.way(uid), event: { is: 'KeyDown', 0: name }, held: held(e), lands: false })
    if (own !== null && tell(own)) return true
    const to = focus ?? layers.outermost()
    return (to !== null && tell(to)) || page.drags.carries.key(e, focus) || page.hauls.key(e, focus) || layers.walk(e) || (!e.metaKey && !e.ctrlKey && !e.altKey && this.#reads(e))
  }
  /** Nothing has the focus, as after a page was opened: the keys that move through a document move through the largest part that scrolls. The document itself never does. */
  #reads(e: KeyboardEvent): boolean {
    const { root, top } = this.#page.ground, active = focusIn(root)
    if (active && active !== document.body && active !== top && this.#page.layers.focused !== null) return false
    const within = this.#page.layers.covering() ?? root
    let most = 0, on: HTMLElement | undefined
    for (const x of within.querySelectorAll<HTMLElement>('.scroll')) {
      const size = x.clientWidth * x.clientHeight
      if (size > most && x.scrollHeight > x.clientHeight + 1 && x.checkVisibility({ visibilityProperty: true })) { most = size; on = x }
    }
    if (!on) return false
    const page = on.clientHeight * 0.875, far = { ArrowDown: 40, ArrowUp: -40, PageDown: page, PageUp: -page, ' ': e.shiftKey ? -page : page, Home: -on.scrollHeight, End: on.scrollHeight }[e.key]
    if (far === undefined) return false
    on.scrollBy({ top: far, behavior: calm() ? 'instant' : 'smooth' })
    return true
  }
  /** A key that the field wants for itself, by `Ui.text_key`: `Window.text_key`. */
  #takes(e: KeyboardEvent, focus: bigint | null): boolean {
    const node = focus === null ? undefined : this.#page.nodes(focus)[0], asked = this.#typed(e)
    const name = text(node?.props.text_keys).split(' ').find(n => n && asked.some(t => same(t, chordOf(n))))
    if (!node || !name) return false
    // What is open beside the field comes first: `Window.text_key`.
    const list = this.#page.layers.listening()
    if (list !== null && ['Enter', 'Tab', 'ArrowDown', 'ArrowUp'].includes(e.key) && !(e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) && this.#page.way(list).some(h => h.hears & KEY) && this.#page.tell(list, { is: 'KeyDown', 0: e.key }, held(e))) return true
    this.#page.tell(node.uid, { is: 'Custom', 0: 'text_key', 1: [{ is: 'Str', 0: name }] }, held(e))
    return true
  }
  #chord(e: KeyboardEvent): boolean {
    const found = this.#typed(e).find(t => this.#page.chords.some(c => same(c, t)))
    if (found) this.#page.poke({ is: 'Chord', 0: found })
    return found !== undefined
  }
  /** What was typed; where Control is Command, as itself too. */
  #typed(e: KeyboardEvent): UiHostChord[] {
    const mac = /Mac|iPhone|iPad/.test(navigator.userAgent)
    // With Alt a Mac types another sign.
    const key = (e.altKey && /^(Key|Digit)/.test(e.code) ? e.code.replace(/^(Key|Digit)/, '') : (e.metaKey || e.ctrlKey) && underneath(e) || (NAMES[e.key] ?? e.key)).toLowerCase()
    const typed = { cmd: mac ? e.metaKey : e.ctrlKey, ctrl: mac && e.ctrlKey, alt: e.altKey, shift: e.shiftKey, key }
    return [typed, ...(!mac && e.ctrlKey ? [{ ...typed, cmd: false, ctrl: true }] : [])]
  }
  /** Takes back a drag that is going on. */
  #cancel(): boolean {
    if (!this.#page.drags.cancel()) return false
    this.#dragged = true
    return true
  }
  /** A press gives a button the focus only if it says so: a field that is typed into keeps it. */
  #keepFocus(e: MouseEvent) {
    if (isField(e.target)) return
    const s = this.#at(e)
    const button = s && this.#page.nodes(s.uid!).find(n => n.kind === 'button' || n.kind === 'row_button' || n.kind === 'segmented')
    if (!button || button.props.focus_on_press === true) return
    e.preventDefault()
    this.#endWord()
  }
  /**
   * A word that an input method is in the middle of is taken as it stands, as where the focus goes away: what the button does is done with it, and no browser
   * ends it as long as the field has the focus. That is why the field is without it for a moment, of which nobody hears.
   */
  #endWord() {
    const field = this.#page.dom.composing
    if (!(field instanceof HTMLElement)) return
    this.#ending = true
    try { field.blur(); field.focus({ preventScroll: true }) } finally { this.#ending = false }
  }
  #focus(e: FocusEvent, on: boolean) {
    if (this.#ending) return
    const s = this.#at(e)
    if (this.#page.layers.passes(e.target, on) || !s) return
    if (on) { this.#page.layers.went(s.uid!); this.#page.enters(e.target as Element, s.uid!) }
    if (this.#hears(s, FOCUS)) this.#send(s, { is: 'Focus', 0: on })
  }

  /** Each node hears it once when the pointer comes in and once when it is out, whatever it is over inside. */
  #hover(s: Spec | undefined, e: PointerEvent) {
    const now = s ? this.#page.way(s.uid!).filter(h => h.hears & HOVER).map(h => h.uid) : []
    const was = this.#over
    this.#over = now
    for (const [uid, on] of [...was.filter(u => !now.includes(u)).map(u => [u, false] as const), ...now.filter(u => !was.includes(u)).map(u => [u, true] as const)]) {
      const path = this.#page.way(uid)
      if (path.length) this.#page.poke({ is: 'Event', path: path.slice(0, 1), event: { is: 'Hover', 0: on }, held: held(e), lands: false })
    }
  }

  /** Every node under the pointer that asked hears where it is on it, and when it left, as `Window.tell_point` has it. An event of this kind goes to nobody else. */
  #point(on: Element | null, e: PointerEvent, lands = false) {
    const page = this.#page, s = on && page.dom.spec(on), now = s ? page.way(s.uid!).filter(h => h.hears & POINTER).map(h => h.uid) : []
    const tell = (uid: bigint, event: UiCoreHostEvent) => { const path = page.way(uid); if (path.length) page.poke({ is: 'Event', path, event, held: held(e), lands }) }
    for (const uid of [...this.#points.keys()]) if (!now.includes(uid)) { this.#points.delete(uid); tell(uid, { is: 'PointerCancel' }) }
    for (const uid of now) {
      const at = page.within(uid, e.clientX, e.clientY), was = this.#points.get(uid)
      if (!at || !lands && was && was[0] === at[0] && was[1] === at[1]) continue
      this.#points.set(uid, at)
      tell(uid, { is: 'PointerMove', 0: at[0], 1: at[1], 2: 0 })
    }
  }

  #down(e: PointerEvent) {
    this.#page.layers.keyed = false
    const s = this.#at(e)
    this.#dragged = this.#page.layers.pressed(s?.uid ?? null, e.target)
    if (!s || e.button !== 0 || this.#dragged) return
    // A finger is nowhere before it comes down.
    if (e.pointerType === 'touch' && e.isPrimary) this.#point(e.target as Element, e, true)
    if (!isField(e.target)) this.#page.drags.down(e)
  }
  #move(e: PointerEvent) {
    if (this.#page.drags.move(e)) return
    // A browser says of a finger all the time what it came down on.
    if (e.isPrimary) this.#point(e.pointerType === 'touch' ? this.#page.under(e.clientX, e.clientY) : e.target as Element, e)
  }
  #up(e: PointerEvent, cancelled: boolean) {
    if (this.#page.drags.up(e, cancelled) && !cancelled) this.#dragged = true
    if (e.pointerType === 'touch' && e.isPrimary) this.#point(null, e)
  }
  /** What moves, and what waits for it to stand still. */
  readonly #going = new Map<Element, ReturnType<typeof setTimeout>>()
  /** Where each was last. */
  readonly #lay = new WeakMap<Element, [x: number, y: number]>()
  #fingers = 0
  /** The first of a movement is told with where it came from, before anything else of it: `tell_begin` of ui/engine/host/snapping.blood. */
  #goes(e: Event) {
    const t = e.target
    if (!(t instanceof Element)) return
    const [x, y] = this.#lay.get(t) ?? [0, 0], leapt = jumped(t)
    this.#lay.set(t, [t.scrollLeft, t.scrollTop])
    if (!this.#going.has(t)) {
      // Neither is it one when there is less in it than before and it has to come up.
      if (leapt || t.scrollHeight - t.clientHeight < y - 1 || !this.#tells(t, true, x, y)) return
    }
    this.#rests(t)
  }
  #rests(t: Element) {
    clearTimeout(this.#going.get(t))
    this.#going.set(t, setTimeout(() => {
      // Fingers that hold it are not the end of it.
      if (this.#fingers && t.isConnected) return
      this.#going.delete(t)
      this.#tells(t, false, t.scrollLeft, t.scrollTop)
    }, QUIET))
  }
  #tells(t: Element, going: boolean, x: number, y: number): boolean {
    const s = this.#page.dom.spec(t), own = s && this.#page.way(s.uid!).slice(0, 1)
    if (!own?.length || !(own[0]!.hears & SCROLLING)) return false
    this.#page.poke({ is: 'Event', path: own, event: { is: 'Custom', 0: 'scrolling', 1: [going ? 1 : 0, x, y].map(n => ({ is: 'Num' as const, 0: n })) }, held: NOBODY, lands: false })
    return true
  }
  /** For each, as several may be scrolled between two frames. */
  readonly #scrolls = new Map<EventTarget | null, number>()
  #scroll(e: Event) {
    // In a shadow nobody knows afterwards what it was about.
    const s = this.#at(e), t = e.target
    cancelAnimationFrame(this.#scrolls.get(t) ?? 0)
    this.#scrolls.set(t, requestAnimationFrame(() => {
      this.#scrolls.delete(t)
      if (s && t instanceof Element && this.#hears(s, SCROLL)) this.#send(s, { is: 'Scroll', 0: t.scrollLeft, 1: t.scrollTop })
      else this.#page.poke()
    }))
  }
}
