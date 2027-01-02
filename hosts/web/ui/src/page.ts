// The turns of an app: what happened goes in, and what it declares comes out and is shown.
import { Dom } from './dom.ts'
import { jump } from './jumps.ts'
import { Aloud } from './aloud.ts'
import { Asks } from './asks.ts'
import { type Context, page, type UiHostPixels, inLine } from './element.ts'
import { Drags } from './drags.ts'
import { Assets } from './assets.ts'
import { Boxes } from './boxes.ts'
import { Chosen } from './chosen.ts'
import type { Thread } from './thread.ts'
import { hrefIn, type Languages, NONE } from './languages.ts'
import { Zooms } from './zooms.ts'
import { Keyboard } from './keyboard.ts'
import { Files } from './files.ts'
import { Menus } from './menus.ts'
import { Embeds } from './embeds.ts'
import { Ends } from './ends.ts'
import { Events } from './events.ts'
import { Ended, type Guest } from './guest.ts'
import type { Ground } from './ground.ts'
import { Gpu } from './gpu.ts'
import { Grown } from './grown.ts'
import { Hauls } from './hauls.ts'
import { Later, type Rest } from './rest.ts'
import type { Turn } from './given.ts'
import { type Entries, History } from './history.ts'
import { PAGE, type Place, type Style } from './style.ts'
import { Inks, readInks, Selections } from './inks.ts'
import { Layers } from './layers.ts'
import { hasOwn, Owns } from './own.ts'
import { Moves } from './moves.ts'
import { Letters } from './letters.ts'
import { Pulls } from './pulls.ts'
import { Rewinds } from './rewinds.ts'
import { TextSize } from './size.ts'
import { Moors } from './moors.ts'
import { boxIn } from './shares.ts'
import { isNear, pageOf, Unseen } from './unseen.ts'
import { held, type Keys, NOBODY } from './held.ts'
import { bytes, Late, type Said } from './late.ts'
import { file, render, sizes } from './picture.ts'
import { items, type Node, putIn, readTree, text } from './tree.ts'
import { Reader, Writer } from './bytes.ts'
import { meanwhile } from './meanwhile.ts'
import type { Asked, Scout, Scouted, Scouts } from './scout.ts'
import { breath } from './breath.ts'
import type { Spec } from './element.ts'
import { type UiCoreHostEvent, putGuestUiCall, putGuestUiSight, takeGuestUiSaid, type GuestUiCall, type GuestUiDress, type GuestUiFrame, type GuestUiHop, type GuestUiPoke, type GuestUiSight, type UiHostChord, type UiHostDrawing, type UiHostHaul, type UiHostHeld, type UiHostOwnKey, type UiHostRowGoal, type UiHostSurroundings } from './wire.gen.ts'

/** So often the app is asked again because what it showed has another size than before. */
const ROUNDS = 12
export const CONTEXT_MENU = 4
/** What a browser takes for the wish of the user: a press, a choice in a menu, a shortcut. */
const isWish = (p: GuestUiPoke) => p.is === 'Chord' || p.is === 'Event' && (p.event.is === 'Press' || p.event.is === 'ChangeStr' || p.event.is === 'Custom' && p.event[0] === 'context')
const FIELDS = new Set(['text_field', 'search_field', 'text_area'])
/** How long a page waits to hear of the GPU, in milliseconds. */
const PATIENCE = 300
/** A picture that is gone may still be on its way into the page. */
const LOADS = 2000
/** The browser asks whether to leave, in its own words. */
const hold = (e: BeforeUnloadEvent) => e.preventDefault()

/** What an app has that says nothing of its looks. */
const PLAIN: GuestUiDress = { design: null, dark: null, mirrored: false, parts: [], motions: [] }

export class Page {
  readonly moors: Moors
  readonly #letters: Letters
  readonly dom: Dom
  tree: Node | null = null
  /** What is not shown yet: for the one who works on this. */
  readonly skipped = new Set<string>()
  readonly turns: number[] = []
  /** What went to the app and back: `Guest.did`. */
  get did() { return this.#guest.did }
  get size() { return this.#guest.size }

  readonly #guest: Guest
  readonly #style: Style
  readonly #work: Thread<Told>
  #number = 0n
  #names: [string[], string[]] = [[], []]
  #up = new Map<bigint, { node: Node, up: Node | null }>()
  readonly #drawings = new Map<bigint, UiHostDrawing>()
  readonly #belongings = new Map<bigint, Uint8Array>()
  readonly #courses = new Map<bigint, UiHostHaul>()
  readonly #gpu: Gpu
  readonly #owns: Owns
  /** Which of the controls that the app asked about there are. */
  readonly #own = new Map<string, boolean>()
  readonly #photos = new Map<bigint, string>()
  /** The addresses of the pixels in drawings. */
  readonly #pixels = new Map<UiHostPixels, string>()
  readonly #embeds: Embeds
  readonly #ends: Ends
  readonly #chosen: Chosen
  readonly #size: TextSize
  #watched: bigint[] = []
  #rowed: Set<bigint> = new Set()
  /** What boxes lead to, for pages that come out of them. */
  #gates: string[] = []
  #easels: [bigint, bigint][] = []
  /** Whether somebody wrote the page before the app was there: a server, or once for all. */
  readonly #written: boolean
  /** The page waits to be shown since then. */
  #unseen = 0
  #pokes: GuestUiPoke[] = []
  #busy = false
  readonly #turn: Turn
  /** Whether the app has something in it that a browser answers only after a while. */
  readonly #reads: boolean
  #seen: Uint8Array | null = null
  #timer = 0
  /** When the app wants to be asked again. */
  #due: bigint | null = null
  /** The clock of the app said `#clock` when that of the browser said `#mark`. */
  #clock = 0
  #mark = performance.now()
  readonly #late: Late
  /** What the server does for this page, by the keys of the jobs. */
  readonly #served = new Map<string, Uint8Array>()
  #taken = false
  #wishes: GuestUiFrame['wishes'] = []
  #jobs = new Map<string, number>()
  #holds = false
  /** The modifier keys that are down, and whether the app shows something for them: `u.holding()`. */
  #holding = NOBODY
  #asksHeld = false
  /** The shortcuts for all apps that were refused, by their ids. */
  #refused = new Map<bigint, string>()
  readonly #asks: Asks
  readonly aloud: Aloud
  readonly #moves: Moves
  readonly #waits: Unseen
  readonly ground: Ground
  readonly layers: Layers
  readonly hauls: Hauls
  readonly drags: Drags
  readonly menus: Menus
  readonly inks: Inks
  readonly grown: Grown
  readonly #pulls: Pulls
  readonly #rewinds: Rewinds
  readonly #selections: Selections
  readonly #keyboard: Keyboard
  readonly history: History
  chords: UiHostChord[] = []
  readonly #waiting = new Map<number, { key: string | null, lasts: boolean, broke: Uint8Array | null }>()
  /** The work that waits until the app has what it said. */
  #saying: number[] = []
  /** The browser keeps the page for the way back, and nobody is there. */
  #away = false
  #asked = 0
  /** It wanted what is not loaded yet, and is as it was before. All that happens is kept until then. */
  stands = false
  /** Once it was drawn for the first time. Until then a page of a server is as that left it, and hears nothing. */
  readonly drawn: Promise<void>
  #isDrawn!: () => void
  /** The same, or that something is missing for it: `stands`. */
  readonly begun: Promise<void>
  #hasBegun!: () => void
  /** Once it was drawn with all of its own styles: those of a server are needed until then. */
  readonly styled: Promise<void>
  #isStyled!: () => void
  /** Pieces of work that wait for what cannot be loaded. */
  #lacks = 0
  readonly #rest: Rest | null
  readonly assets: Assets
  readonly #languages: Languages
  readonly #boxes: Boxes
  /** Who begins with the app elsewhere, as long as it is there: `#begins`. */
  readonly scouts: Scouts | null
  #scouted: { app: Scout, kit: Asked } | null
  /** Whether everything of the app is loaded. */
  get whole(): boolean { return this.#guest.rest === null }
  get #over(): HTMLElement { return this.ground.whole ? document.body : this.ground.top }

  constructor(guest: Guest, ground: Ground, style: Style, worker: Thread<Told>, entries: Entries, base: string, turn: Turn, assets = Assets.none, languages: Languages = NONE, scouts: Scouts | null = null, scouted: { app: Scout, kit: Asked } | null = null) {
    this.ground = ground
    this.scouts = scouts
    this.#scouted = scouted
    this.assets = assets
    this.#languages = languages
    this.begun = new Promise(done => { this.#hasBegun = done })
    this.drawn = new Promise(done => { this.#isDrawn = () => { done(); this.#hasBegun() } })
    this.styled = new Promise(done => { this.#isStyled = done })
    this.#turn = turn
    turn.ring = bell => { this.poke({ is: 'Heard', 0: { is: 'Rang', 0: bell } }) }
    this.#reads = guest.wants('clipboard.Clipboard.read') || guest.wants('clipboard.Clipboard.write')
    this.#late = new Late(ground.late)
    this.#moves = new Moves(ground, () => this.layers.keyed, style, (uid, id) => this.#ends.gone(uid, id))
    this.dom = new Dom(ground.root, (e, s) => this.#moves.leave(e, s))
    this.#ends = new Ends(this)
    this.#waits = new Unseen(this.dom, ground)
    this.inks = new Inks(() => this.dom.composing)
    this.grown = new Grown(ground.ends)
    this.#selections = new Selections(ground.root)
    this.moors = new Moors(ground.root, ground.ends)
    this.#letters = new Letters(ground.ends, () => this.moors.again())
    this.#boxes = new Boxes(ground.ends)
    this.#written = this.#late.is || this.dom.root.firstElementChild !== null
    this.history = new History(entries, base, this.dom, ground.ends, (...all) => this.poke(...all), id => { const uid = this.#asks.named(id); return uid === undefined ? undefined : this.dom.at.get(uid) }, languages)
    this.#style = style
    this.#guest = guest
    this.#rest = guest.rest
    this.#work = worker
    worker.heard = m => {
      if ('keeps' in m) navigator.storage?.persist?.().catch(() => {})
      else if ('scouted' in m) scouts?.heard(m)
      else if ('wants' in m) void this.#bring(m.wants, m.kit)
      else this.#worked(m)
    }
    // It could not be loaded, or this browser does not understand it.
    worker.failed = why => { scouts?.failed(why); this.#failed(`work.js: ${why}`) }
    if (!('popover' in HTMLElement.prototype) || !CSS.supports('color', 'color-mix(in oklab, red, blue)')) told(this.#over, OLD)
    this.#asks = new Asks(this)
    this.aloud = new Aloud(ground)
    this.#embeds = new Embeds(this)
    this.#owns = new Owns(this, this.#belongings)
    this.layers = new Layers(this)
    this.hauls = new Hauls(this)
    this.#pulls = new Pulls(this)
    this.#rewinds = new Rewinds(this)
    this.#keyboard = new Keyboard(this)
    new Zooms(this)
    this.drags = new Drags(this)
    this.#gpu = new Gpu(this, () => { this.poke(); if (this.#unseen) this.#draw() })
    this.menus = new Menus(this)
    this.#size = new TextSize(ground, () => this.poke())
    new Events(this)
    this.#chosen = new Chosen(this)
    new Files(this)
    style.complete = () => this.#draw()
    this.history.begin(this.#written)
    // A page that is kept for the way back stands still, but its lines to a server would stay open.
    addEventListener('pagehide', e => { if (e.persisted) { this.#away = true; this.#stops(true) } }, { signal: ground.ends })
    addEventListener('pageshow', e => { if (e.persisted) { this.#away = false; this.poke({ is: 'Look' }) } }, { signal: ground.ends })
    this.poke({ is: 'Look' })
  }

  /** The way of a node to the window, itself first. */
  way(uid: bigint, spot: [number, number] | null = null): GuestUiHop[] {
    const out: GuestUiHop[] = []
    for (let n = this.#up.get(uid)?.node; n; n = this.#up.get(n.uid)?.up ?? undefined) {
      out.push({ uid: n.uid, hears: Number(n.props.events ?? 0), button: n.kind === 'button' || n.kind === 'row_button', spot: out.length ? null : spot })
    }
    return out
  }

  /** A point of the window in the element of a node, however large that is shown. */
  within(uid: bigint, x: number, y: number): [number, number] | null {
    const e = this.dom.at.get(uid), box = e?.getBoundingClientRect()
    if (!box) return null
    const [wide, high] = e instanceof HTMLElement && box.width && box.height ? [e.offsetWidth / box.width, e.offsetHeight / box.height] : [1, 1]
    // Without the parts of a pixel that the first one leaves out.
    const by = (n: number) => Math.abs(n - 1) < 0.02 ? 1 : n
    return [(x - box.left) * by(wide), (y - box.top) * by(high)]
  }
  /** What is seen at a point of the window. */
  under(x: number, y: number): Element | null { return this.ground.tree.elementFromPoint(x, y) }
  /** The node and what is around it, up to the window. */
  nodes(uid: bigint): Node[] {
    const out: Node[] = []
    for (let at = this.#up.get(uid); at; at = at.up ? this.#up.get(at.up.uid) : undefined) out.push(at.node)
    return out
  }
  /** Whether it has only the rows in sight. */
  isList(uid: bigint): boolean { return this.#rowed.has(uid) }
  /** Whether a point is on words that are selected. */
  isChosen(x: number, y: number): boolean { return this.#chosen.on(x, y) }
  /** The same on what is selected, where the app has something for that; without a point it is by a key. That menu goes before the one of the node. */
  menuOfChosen(at: [x: number, y: number] | null): boolean { return this.#chosen.menu(at) }
  /** The user asks for the menu of a node at this point of the window. */
  menu(uid: bigint, x: number, y: number, held: UiHostHeld = NOBODY): boolean {
    const own = this.nodes(uid).find(n => Number(n.props.events ?? 0) & CONTEXT_MENU || FIELDS.has(n.kind)), box = own && this.dom.at.get(own.uid)?.getBoundingClientRect()
    // A field has that of the browser, unless the app gives it another.
    if (!box || !(Number(own.props.events ?? 0) & CONTEXT_MENU) || own.props.disabled) return false
    if (own.props.context_items) return this.menus.at(own, x, y)
    // To the node that has it: such an event does not go further out, and what is under the pointer may be a text in it.
    this.tell(own.uid!, { is: 'Custom', 0: 'contextmenu', 1: [x - box.left, y - box.top].map(n => ({ is: 'Num', 0: n })) }, held)
    return true
  }
  readonly #id = (uid: bigint) => text(this.#up.get(uid)?.node.props.id)
  /** Somebody is in this field from now on. */
  enters(e: Element, uid: bigint) { this.#selections.enter(e, uid) }
  /** The caret or the selection may be elsewhere, and nothing was typed. */
  selects() {
    const s = this.#selections.moved(this.#id)
    if (s) this.tell(s.uid, { is: 'Custom', 0: 'selection', 1: [s.from, s.to, 1].map(n => ({ is: 'Num', 0: n })) })
  }
  /** Something that is moved about is elsewhere now, which is in what the app sees. */
  berthed() { this.poke() }
  tell(uid: bigint, event: UiCoreHostEvent, held: UiHostHeld = NOBODY, spot: [number, number] | null = null): boolean {
    return this.poke({ is: 'Event', path: this.way(uid, spot), event, held, lands: false })
  }

  /** What is held down now. An app that shows something for it is asked again. */
  holds(now: Keys) {
    const was = this.#holding
    if (now.metaKey === was.cmd && now.ctrlKey === was.ctrl && now.altKey === was.alt && now.shiftKey === was.shift) return
    this.#holding = held(now)
    if (this.#asksHeld) this.poke()
  }

  /** The system went dark or light. What a server wrote stays until the app has said how it looks. */
  tone() { if (this.#style.dressed) this.#style.tone() }

  /** The time while `ask` is at it. */
  #still: bigint | null = null
  /** Tells the app of one thing, and whether it did something about just that. What is due by now is done before, at the same time: a number that counts up
      somewhere in the page would look like an answer, and a link that is pressed meanwhile would lead nowhere. */
  ask(what: GuestUiPoke): boolean {
    this.#still = this.#now()
    // With nothing due and nothing new to see this first turn is none, and costs nothing.
    try { this.poke(...this.#due !== null && this.#due <= this.#still ? [{ is: 'Tick' } as const] : []); return this.poke(what) } finally { this.#still = null }
  }
  /** Whether the app did something, as far as can be seen from here: about it, or because it was time. */
  poke(...pokes: GuestUiPoke[]): boolean {
    if (this.ground.ends.aborted) return false
    this.#pokes.push(...pokes)
    for (const p of pokes) if (this.#guest.rest && p.is === 'Heard' && p[0].is === 'Opened') this.#guest.rest.goal = p[0][0]
    if (this.#busy || this.stands) return false
    this.#busy = true
    if (this.#scouted) { void this.#begins(this.#scouted); return false }
    let heard = false, waits = false
    try {
      for (let round = 0; round < ROUNDS; round++) {
        const what = this.#next()
        if (!what) break
        const now = what.turn.pokes, began = performance.now()
        // What somebody does has to be answered at once. A clock, or a picture that came, can wait.
        this.#guest.patient = this.#taken && this.#still === null && now.every(p => p.is === 'Tick' || p.is === 'Look' || p.is === 'Worked')
        if (this.#reads && this.#taken && now.some(isWish) && navigator.userActivation?.isActive) { heard = waits = true; void this.#await(what, began); break }
        let said
        try { said = this.#guest.call(what) } catch (e) { if (!(e instanceof Later)) throw e; this.#repeat(what, e); break }
        if (said.is !== 'Frame') throw new Ended('it did not show its page')
        const f = said[0]
        // A small change is told as parts, and is an answer as much as a whole tree is.
        heard ||= round === 0 && !!(f.tree_2 || f.parts.length || f.themes || f.wishes.length || f.once.length)
        const stale = this.#absorb(f)
        // What a server knows by now comes before anything is shown: the page is as the server left it then.
        if (!this.#taken) {
          this.#wishes.push(...f.wishes)
          this.#follow({ ...f, wishes: [] })
          if (this.#again()) { round = -1; continue }
          if (this.#holds_back(() => this.#take(f), true)) break
          this.#take(f)
        } else {
          const shows = () => { if (stale) this.#draw(); this.#follow(f) }
          if (stale && this.#holds_back(shows)) break
          shows()
        }
        this.turns.push(performance.now() - began)
      }
    } catch (e) { this.#end(e) } finally { this.#busy = waits }
    if (!waits && !this.stands) this.#settles()
    return heard
  }
  #settles() { try { if (this.#taken) this.history.taken(); this.history.follow(); this.history.shown() } finally { this.#hears() } }
  /** Whether the page stays as it is for now, for what it is to show has no rules yet: that would be seen. All that happens meanwhile comes after it, in order. */
  #holds_back(shows: () => void, first = false): boolean {
    const comes = this.tree && this.#style.comes(() => this.#lists().all, first)
    if (!comes) return false
    this.stands = true
    const pressed = meanwhile(this.ground)
    void comes.then(() => {
      if (this.ground.ends.aborted) return
      this.stands = false
      try { shows(); this.#settles() } catch (e) { this.#end(e); return }
      this.poke()
      pressed()
    })
    return true
  }
  /** The app had its turn with all that work said, and that may go on. Not after it is drawn: in a page that nobody looks at that is never. */
  #hears() {
    if (!this.#saying.length || this.stands) return
    // More came in the last round. Somebody has to go on with it, for whoever said it waits; and no timer, which hardly goes in a tab that nobody sees.
    if (this.#pokes.length) { void breath().then(() => this.poke()); return }
    for (const heard of this.#saying.splice(0)) this.#work.tell({ heard })
  }
  /** The number of the tree that is here, by which the app may say only what is new in it. */
  #tree_is = 0n
  /** What to say to the app now, if there is anything new. */
  #next(): GuestUiCall & { is: 'Turn' } | null {
    const sight = this.#sight(), bytes = this.#bytes(sight), same = this.#seen !== null && bytes.length === this.#seen.length && bytes.every((b, i) => b === this.#seen![i])
    if (!this.#pokes.length && same) return null
    this.#seen = bytes
    const now = this.#pokes.length ? this.#pokes : [{ is: 'Look' } as const]
    this.#pokes = []
    return { is: 'Turn', page: this.#number, turn: { now: this.#now(), sight: same ? null : sight, pokes: now, drawn: 0n, holds: this.#tree_is, compares: 0n } }
  }
  /** The page is the app's from now on. */
  #take(f: GuestUiFrame, made?: { all: Spec[], clamped: bigint[] }) {
    this.#taken = true
    this.#late.take(() => this.#heard())
    this.#draw(made)
    this.#follow({ ...f, once: [], wishes: this.#wishes })
  }
  /** The first turns of a page that somebody wrote beforehand, up to where the app takes it over: what works for that is elsewhere, and here it is only waited for. */
  async #begins({ app, kit }: { app: Scout, kit: Asked }) {
    let what: GuestUiCall & { is: 'Turn' } | null = null
    try {
      // All that there is to say at the beginning is said at once.
      await null
      for (let f: GuestUiFrame | null = null; ;) {
        const began = performance.now()
        what = this.#next()
        if (what) {
          const w = new Writer()
          putGuestUiCall(w, what)
          const r = new Reader(await app.call(w.done())), said = takeGuestUiSaid(r)
          r.done()
          if (this.ground.ends.aborted) return
          if (said.is !== 'Frame') throw new Ended('it did not show its page')
          const now = said[0]
          f = now
          if (now.themes || !this.#style.dressed) await this.#style.dressBy(kit, now.themes ?? PLAIN)
          this.#absorb(now, true)
          this.#wishes.push(...now.wishes)
          this.#follow({ ...now, wishes: [] })
          this.turns.push(performance.now() - began)
        }
        if (this.#again()) continue
        if (app.away || kit.away) {
          await breath()
          await this.#style.prepareBy(kit, this.#lists().all)
          await Promise.all([app.home(), kit.home()])
          if (this.ground.ends.aborted) return
          await breath()
          // The server may have said more meanwhile.
          if (this.#again()) continue
        } else await this.#style.prepareBy(kit, this.#lists().all)
        const made = this.#made()
        await breath()
        if (this.#again()) continue
        this.#scouted = null
        this.#style.took()
        this.#take(f!, made)
        break
      }
    } catch (e) {
      this.#scouted = null
      if (this.ground.ends.aborted) return
      if (e instanceof Later && what) { this.#busy = false; this.#repeat(what, e) } else this.#end(e)
      return
    }
    this.history.taken(); this.history.follow(); this.history.shown()
    // What came meanwhile, and what is another size now that all of it is here.
    await breath()
    this.#busy = false
    this.poke()
  }
  /** A turn in which the app may wait for the browser, to have the clipboard read for example. The page stays as it is until then, and what happens meanwhile comes after it. */
  async #await(what: GuestUiCall & { is: 'Turn' }, began: number) {
    this.#turn.waits = true
    try {
      const said = await this.#guest.callWaiting(what)
      if (this.ground.ends.aborted) return
      if (said.is !== 'Frame') throw new Ended('it did not show its page')
      const f = said[0], stale = this.#absorb(f), shows = () => { if (stale) this.#draw(); this.#follow(f) }
      if (!stale || !this.#holds_back(shows)) shows()
      this.turns.push(performance.now() - began)
    } catch (e) { if (e instanceof Later) this.#repeat(what, e); else if (!this.ground.ends.aborted) this.#end(e) } finally { this.#turn.waits = false; this.#busy = false }
    this.poke()
  }
  /** Once the part is there that it lacks. */
  #repeat(what: GuestUiCall & { is: 'Turn' }, e: Later) { this.#pokes = [...what.turn.pokes, ...this.#pokes]; this.#seen = null; this.#stand(e.part) }

  /** A part for the work, which waits for it. */
  async #bring(i: number, kit = false) {
    const rest = kit ? this.#style.rest! : this.#rest!, part = rest.parts[i]!
    void rest.load(i, 'high')
    await part.tried
    const lacks = !part.module
    // The page does without them then, and shows what it can.
    if (lacks) this.scouts?.failed('a part does not come')
    if (kit) { this.#work.tell({ part: i, of: await part.there, kit }); return }
    if (lacks) { this.#lacks++; if (!this.stands) told(this.#over, AWAY) }
    this.#work.tell({ part: i, of: await part.there })
    if (lacks && !--this.#lacks && !this.stands) told(this.#over, null)
  }
  /** The page stays as it is, and goes on with the same when what is missing is there. */
  #stand(part: number) {
    this.stands = true
    this.#hasBegun()
    const on = this.#over, rest = this.#guest.rest
    void rest?.load(part, 'high')
    // Nobody needs to read of what takes a moment only.
    const look = setInterval(() => told(on, rest?.parts[part]!.away ? AWAY : 'Loading…'), 400)
    void this.#guest.has(part).then(() => { clearInterval(look); told(on, null); this.stands = false; this.poke() }, e => { clearInterval(look); this.#stops(); told(on, e instanceof Error ? e.message : String(e)) })
  }

  #now(): bigint { return this.#still ?? BigInt(Math.round(this.#taken || !this.#late.is ? this.#clock + performance.now() - this.#mark : this.#clock)) }

  /** The next thing that the server did with this page, for the app to do as well. */
  #again(): boolean {
    for (let s = this.#late.next(); s; s = this.#late.next()) {
      this.#clock = s.now
      this.#mark = performance.now()
      if (!s.key) { this.#pokes.push({ is: 'Tick' }); return true }
      if (this.#came(s)) return true
    }
    return false
  }
  /** While the app runs already. Its timers are its own by then. */
  #heard() {
    for (let s = this.#late.next(); s; s = this.#late.next()) if (s.key && this.#came(s)) this.poke()
    // It stopped before it had everything.
    if (this.#late.over) for (const [key, work] of this.#served) { this.#served.delete(key); this.#ask(work, key) }
  }
  /** Whether the app has something to hear of it. */
  #came(s: Said): boolean {
    const work = this.#served.get(s.key)
    if (!work) { this.#late.keep(s); return false }
    this.#served.delete(s.key)
    if (s.here) { this.#ask(work, s.key); return false }
    const answer = bytes(s)
    if (answer) this.#pokes.push({ is: 'Worked', 0: answer })
    return answer !== null
  }
  #bytes(s: GuestUiSight): Uint8Array { const w = new Writer(); putGuestUiSight(w, s); return w.done() }

  /** Whether the page is to be shown anew. */
  #absorb(f: GuestUiFrame, dressed = false): boolean {
    if (f.page !== this.#number) this.#tree_is = 0n
    this.#number = f.page
    let parts = f.parts.length > 0
    if (f.names) this.#names = f.names
    if (f.tree_2) this.tree = readTree(f.tree_2, ...this.#names)
    // Only a part of it is another, as the rows of a list that is scrolled.
    else if (f.parts.length) {
      let tree = f.on === this.#tree_is ? this.tree : null
      for (const [, bytes] of f.parts) tree = tree && putIn(tree, readTree(bytes, ...this.#names))
      // It says all of it the next time.
      if (!tree) { this.#tree_is = 0n; this.#pokes.push({ is: 'Look' }); parts = false } else this.tree = tree
    }
    if (this.tree && (f.tree_2 || parts)) {
      this.#tree_is = f.number
      this.#up.clear()
      const walk = (n: Node, up: Node | null) => { if (n.uid) this.#up.set(n.uid, { node: n, up }); for (const k of n.kids) walk(k, n.uid ? n : up) }
      walk(this.tree, null)
    }
    if (dressed) { /* `#begins` did it. */ }
    else if (f.themes) this.#style.dress(f.themes)
    // An app that says nothing of its looks has those everybody begins with.
    else if (!this.#style.dressed) this.#style.dress(PLAIN)
    for (const [n, d] of f.drawings) this.#drawings.set(n, d)
    for (const [n, bytes] of f.belongings) this.#belongings.set(n, bytes)
    for (const [n, h] of f.courses) this.#courses.set(n, h)
    this.#easels = f.easels
    if (f.asks_gpu) this.#gpu.ask()
    this.#asksHeld = f.reads[0]
    this.#gpu.take(f.paintings)
    for (const kind of f.own_asks) this.#own.set(kind, hasOwn(kind))
    for (const [n, bytes] of f.photos) this.#photos.set(n, URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>])))
    const named = new Set(f.numbers)
    for (const all of [this.#drawings, this.#belongings, this.#courses]) for (const n of all.keys()) if (!named.has(n)) all.delete(n)
    for (const [n, url] of this.#photos) if (!named.has(n)) { URL.revokeObjectURL(url); this.#photos.delete(n) }
    const marks = new Set([...this.#drawings.values()].flatMap(d => d.marks.filter(m => m.is === 'Pixels')))
    for (const [m, url] of this.#pixels) if (!marks.has(m)) { setTimeout(() => URL.revokeObjectURL(url), LOADS); this.#pixels.delete(m) }
    this.#watched = [...new Set([...f.watch, ...f.lists])]
    this.#rowed = new Set(f.lists)
    return !!(f.tree_2 || parts || f.themes || f.drawings.length || f.photos.length)
  }
  /** The lists of classes in the tree with where each is, and what boxes lead to. */
  #lists(): { all: [Place, string][], gates: string[] } {
    const lists: [Place, string][] = [], gates: string[] = []
    const gather = (n: Node, at: Place) => {
      if (n.props.theme !== undefined) at = this.#style.within(at, text(n.props.theme))
      lists.push([at, text(n.props.class)])
      if (n.props.__zoom_to) gates.push(text(n.props.__zoom_to))
      if (n.props.runs !== undefined) for (const [classes] of items(n.props.runs)) lists.push([at, inLine(classes)])
      if (n.props.stretches) for (const look of new Set(readInks(text(n.props.value), text(n.props.stretches)).flatMap(l => l.looks.map(k => k[2])))) lists.push([at, look])
      for (const k of n.kids) gather(k, at)
    }
    gather(this.tree!, PAGE)
    return { all: lists, gates }
  }
  /** The elements that the tree is to be, and the texts in it that may have only so many lines. */
  #made(): { all: Spec[], clamped: bigint[] } {
    const clamped: bigint[] = []
    const context: Context = { clamped: uid => clamped.push(uid), drawings: this.#drawings, photo: n => this.#photos.get(n) ?? null, asset: s => this.assets.of(s), film: s => this.assets.film(s), pixels: m => this.#pixelsAt(m), href: to => hrefIn(this.#languages, to), place: PAGE, within: (at, names) => this.#style.within(at, names), worn: (at, c) => this.#style.worn(at, c), leaves: (at, c) => this.#style.leaves(at, c), glides: (at, c) => this.#style.glides(at, c), cuts: (at, c) => this.#style.cuts(at, c), waits: (at, c) => this.#style.waits(at, c), skipped: what => this.skipped.add(what), warns: why => { if (!this.skipped.has(why)) { this.skipped.add(why); console.warn(why) } } }
    return { all: page(this.tree!, context), clamped }
  }
  /** `made`: what `#made` said just before. */
  #draw(made?: { all: Spec[], clamped: bigint[] }) {
    if (!this.tree) return
    // Whether there is a GPU is known in a moment. What an app shows without one would be seen just for that long.
    if (this.#gpu.asked && !this.#written) {
      if (!this.#unseen) { this.#unseen = performance.now(); setTimeout(() => { if (this.#unseen) this.#draw() }, PATIENCE) }
      if (performance.now() - this.#unseen < PATIENCE - 1) return
    }
    this.#unseen = 0

    const { all: lists, gates } = this.#lists()
    this.#gates = gates
    this.#style.prepare(lists)
    const { all, clamped } = made ?? this.#made()
    const had = this.layers.focused
    const specs = (e: Element) => this.dom.specOf(e)
    this.#style.put(true)
    // It reads how the page is, and what changes before that the browser would reckon twice.
    this.#moves.before(this.tree, this.dom.at, specs)
    this.#style.put()
    this.dom.show(all)
    this.#waits.take()
    this.grown.look(this.dom.at, specs)
    this.#letters.look(this.dom.at, specs)
    this.moors.look(this.dom.at, specs)
    this.inks.look(this.dom.at, specs, (at, look) => this.#style.worn(at, look))
    this.#boxes.look(clamped.flatMap(uid => this.dom.at.get(uid) ?? []))
    this.#moves.after(this.dom.at, specs, this.dom.taken)
    this.#ends.look()
    this.#chosen.look()
    this.#waits.look()
    this.layers.look(this.tree, had, this.#asks.look(this.tree))
    this.aloud.look(this.tree, this.dom.taken)
    this.#embeds.look(this.tree)
    this.#owns.look(this.tree)
    this.#pulls.look(this.dom.at)
    this.#rewinds.look(this.tree, id => this.#asks.named(id))
    this.hauls.look(this.tree, this.#courses)
    this.drags.carries.look(this.tree)
    this.#gpu.look(this.tree, this.#easels)
    this.#isDrawn()
    if (this.#style.whole) this.#isStyled()
  }
  #pixelsAt(m: UiHostPixels): string {
    let url = this.#pixels.get(m)
    if (!url) this.#pixels.set(m, url = URL.createObjectURL(new Blob([file(m)], { type: 'image/bmp' })))
    return url
  }

  /** What the app wants besides being shown. */
  #follow(f: GuestUiFrame) {
    this.chords = f.chords
    clearTimeout(this.#timer)
    this.#due = f.due
    if (f.due !== null) this.#timer = setTimeout(() => this.poke({ is: 'Tick' }), Math.min(2 ** 31 - 1, Math.max(0, Number(f.due - this.#now()))))
    const wanted = new Set(f.jobs.map(j => j.key))
    for (const [key, timer] of this.#jobs) if (!wanted.has(key)) { clearTimeout(timer); this.#jobs.delete(key); this.#served.delete(key); for (const [id, of] of this.#waiting) if (of.key === key) { this.#waiting.delete(id); this.#work.tell({ stop: id }) } }
    for (const j of f.jobs) {
      if (this.#jobs.has(j.key) || j.lasts && this.#away) continue
      const said = this.#late.about(j.key)
      if (said || this.#late.does(j.key)) { this.#jobs.set(j.key, 0); this.#served.set(j.key, j.work); if (said) this.#came(said) }
      else this.#jobs.set(j.key, setTimeout(() => this.#ask(j.work, j.key, j.lasts, j.broke), Number(j.after) / 1e6))
    }
    for (const w of f.once) this.#ask(w, null)
    let beside = ''
    for (const w of f.wishes) {
      if (w.is === 'SizeLines' && !w[1].length && w[0].startsWith(COPIED_HTML)) { beside = w[0].slice(COPIED_HTML.length); continue }
      const html = beside
      beside = ''
      if (w.is === 'Copy') copies(w[0], html)
      else if (w.is === 'ScrollTo') this.#asks.scrollTo(w[0], w[1], w[2])
      else if (w.is === 'ScrollToRow') this.#toRow(w[0], w[1], f.lists)
      else if (w.is === 'Select') this.#asks.select(w[0], Number(w[1]), Number(w[2]))
      else if (w.is === 'Scroll') { const at = this.dom.at.get(w[0]), [e, start] = at && pageOf(at) || [at, 0]; if (e && this.#lies(e)) jump(e, () => e.scrollTo({ left: fromStart(e, w[1]), behavior: w[2] === 2 ? 'auto' : 'instant' })); else if (e) { const was = e.scrollTop; jump(e, () => e.scrollTo({ top: start + w[1], behavior: w[2] === 2 ? 'auto' : 'instant' })); this.#asks.went(w[0], e, w[2] === 2 ? start + w[1] : null, e.scrollTop - was); this.#rewinds.went(e, w[2] === 2) } }
      else if (w.is === 'Browse') this.#embeds.browse(this.#asks.named(w[0]), w[0], w[1])
      else if (w.is === 'Film') this.#embeds.film(this.#asks.named(w[0]), w[0], w[1])
      else if (w.is === 'Render') void render(this.ground.top, w[1], w[2], w[3], w[4]).then(got => this.poke({ is: 'Heard', 0: { is: 'Rendered', 0: w[0], 1: got } }))
      else if (w.is === 'SizeLines') { const all = sizes(this.ground.top, w[1]); queueMicrotask(() => this.poke({ is: 'Heard', 0: { is: 'Sized', 0: w[0], 1: all } })) }
      else if (w.is === 'HaulTo') this.hauls.goTo(w[0], w[1], w[2])
      else if (w.is === 'Tell') this.ground.tell(w[0])
      else if (w.is === 'Tone') this.#style.want(w[0])
      else if (w.is === 'ToFront') window.focus()
      else if (w.is === 'Feel') { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(8) }
      else this.skipped.add(`the wish ${w.is}`)
    }
    // Only while something would be lost: a browser keeps a page for the way back if nobody asks.
    if ((f.outside.holds !== null) !== this.#holds) { this.#holds = !this.#holds; if (this.#holds) addEventListener('beforeunload', hold, { signal: this.ground.ends }); else removeEventListener('beforeunload', hold) }
    this.#refuse(f.outside.keys)
    this.history.told(f.outside)
    for (const p of f.problems) console.warn(p)
  }

  /** No page hears of keys while another app is in front. Said once for each, as on a phone. */
  #refuse(keys: UiHostOwnKey[]) {
    const now = new Map(keys.map(k => [k.id, JSON.stringify(k.chord)]))
    for (const [id, chord] of now) if (this.#refused.get(id) !== chord) queueMicrotask(() => this.poke({ is: 'Heard', 0: { is: 'Key', 0: id, 1: 'Refused' } }))
    this.#refused = now
  }

  /** Only a list knows where its rows are; what merely scrolls has an end. */
  #toRow(id: string, to: UiHostRowGoal, lists: bigint[]) {
    const uid = this.#asks.named(id), e = uid === undefined ? undefined : this.dom.at.get(uid)
    if (uid === undefined || !e) console.warn(`nothing has the id "${id}" to scroll`)
    else if (lists.includes(uid)) this.poke({ is: 'Rows', 0: uid, 1: to })
    else if (to.is === 'End') this.#asks.toEnd(e)
    else console.warn(`"${id}" is no list, so it has no rows to scroll to`)
  }

  /** `broke`: it must not be asked twice, and this is done in its place if it was broken off. */
  #ask(work: Uint8Array, key: string | null, lasts = false, broke: Uint8Array | null = null) {
    this.#waiting.set(++this.#asked, { key, lasts, broke })
    this.#work.tell({ id: this.#asked, work, lasts, once: broke !== null })
  }
  /** Stops what the app wants for as long as it wants it, or of that only what lasts and can begin anew. If it has another turn it is asked, and it begins anew. What is done once, such as saving, goes on. */
  #stops(lasting = false) {
    for (const [id, { key, lasts, broke }] of this.#waiting) if (key !== null && (lasts && !broke || !lasting)) { this.#waiting.delete(id); this.#jobs.delete(key); this.#work.tell({ stop: id }) }
    this.#saying = this.#saying.filter(id => this.#waiting.has(id))
    if (!lasting) { for (const timer of this.#jobs.values()) clearTimeout(timer); this.#jobs.clear() }
  }
  /** The app waits for an answer that does not come any more, and does not know: so the user has to. */
  #failed(why: string) { console.error(why); told(this.#over, FAILED) }
  #worked(m: { id: number, said?: Uint8Array, again?: boolean, answer?: Uint8Array | null, failed?: string }) {
    // It was stopped, and answered before it heard that.
    if (!this.#waiting.has(m.id)) return
    if (m.said) { this.#saying.push(m.id); this.poke({ is: 'Worked', 0: m.said }); return }
    const { key, broke } = this.#waiting.get(m.id)!
    this.#waiting.delete(m.id)
    if (m.again && broke) { this.#ask(broke, key); return }
    // The app is asked what it wants now: the same from where it is by this time.
    if (m.again) { if (key !== null) this.#jobs.delete(key); this.poke({ is: 'Look' }); return }
    if (m.failed) this.#failed(`work ${key ?? ''}: ${m.failed}`)
    // Nobody wants the answer of a job that is no longer declared.
    else if (m.answer && (key === null || this.#jobs.has(key))) this.poke({ is: 'Worked', 0: m.answer })
  }

  /** A list that scrolls sideways: all that is told of its scroll counts from where it begins. */
  #lies(e: Element): boolean { return this.dom.specOf(e)?.node?.props.horizontal === true }
  #sight(): GuestUiSight {
    const seen = this.#watched.flatMap(uid => {
      const e = this.dom.at.get(uid)
      if (!e) return []
      const inner = e.clientHeight, page = this.#rowed.has(uid) && !e.classList.contains('scroll') ? pageOf(e) ?? [this.dom.root, boxIn(e, this.dom.root).y] as const : null
      const [s, start] = page ?? [e, 0], offset = this.#lies(e) ? fromStart(e, e.scrollLeft) : s.scrollTop - start
      // Without what a transform does to it, as the app reckons.
      const { width, height } = e instanceof HTMLElement ? sizeOf(e) : e.getBoundingClientRect()
      const seen = [{ uid, width, height, inner, offset, goal: null, smooth: false, end: e.scrollTop + inner >= e.scrollHeight - 1, near: isNear(e) }]
      // What it is seen through: PAGE_OF_LIST in guest/ui/line.blood.
      if (page) seen.push({ uid, width: -1, height: s.clientHeight, inner: Math.max(0, s.scrollHeight - s.clientHeight) - start, offset: -start, goal: null, smooth: false, end: false, near: false })
      return seen
    })
    const focus = this.layers.focused
    return { around: this.#around(), holds_boxes: true, seen, berths: this.hauls.berths(), selections: this.#selections.now(this.#id), gateways: this.#taken ? this.#gates : [], focus: focus ? this.way(focus).map(h => h.uid) : [], grip: this.drags.grip === null ? [] : this.way(this.drags.grip).map(h => h.uid),
      // Where it was written there was none, and the app is as it was there until it has done the same.
      knows_gpu: this.#gpu.known || this.#written && !this.#gpu.here, gpu: this.#taken ? this.#gpu.here : null,
      // A server knows of none, so neither does the app until it has done what was done there.
      own: this.#taken ? [...this.#own] : [] }
  }
  #around(): UiHostSurroundings {
    const by_touch = matchMedia('(pointer: coarse)').matches
    const root = this.dom.root
    return {
      width: root.clientWidth, height: root.clientHeight, safe: [0, 0, this.#keyboard.high, 0], platform: { os: 'Web', kind: by_touch ? (Math.min(screen.width, screen.height) < 600 ? 'Phone' : 'Tablet') : 'Desktop', version: { major: 0n, minor: 0n, patch: 0n }, build: 0n, desk: 'Unknown' },
      calm: matchMedia('(prefers-reduced-motion: reduce)').matches, strong: matchMedia('(prefers-contrast: more)').matches, text: this.#written && !this.#taken ? 1 : this.#size.times, by_touch,
      // A server does not know what the keys are called here and writes signs. They get their names as soon as the app has the page.
      keycaps: this.#written && !this.#taken || /Mac|iPhone|iPad/.test(navigator.userAgent) ? 'Signs' : 'Words',
      holding: this.#written && !this.#taken ? NOBODY : this.#holding, screens: [], keyboard: this.#keyboard.high ? 0 : null, keys_room: null, buttons: 0, buttons_after: 0, bars: false, heads: false, sent: 0n, count: 0n,
    }
  }

  #end(e: unknown) {
    console.error(e)
    clearTimeout(this.#timer)
    // What work said last did not come to the app, and nothing will.
    this.#stops()
    this.#isDrawn()
    ended(e instanceof Error ? e.message : String(e), this.ground.whole ? document.body : this.ground.top)
  }
}

/** What work.ts says. */
export type Told = { id: number, said?: Uint8Array, again?: boolean, answer?: Uint8Array | null, failed?: string } | { keeps: true } | { wants: number, kit?: boolean } | Scouted

const FAILED = 'Something this page was doing has failed and does not go on. Load the page again.'
const OLD = 'This browser is too old for this page: some of it may be missing or look wrong. It takes Safari 18, Chrome 116, Edge 116, Firefox 128 or a later one.'
const AWAY = 'A part of this app is not loaded yet, and there is no connection. It goes on when there is one.'
/** Over the page, which stays. Nothing takes it away. */
function told(on: HTMLElement, what: string | null) {
  let said = on.querySelector<HTMLElement>('#told')
  if (what === null) { said?.remove(); return }
  if (!said) {
    said = document.createElement('p')
    said.id = 'told'
    said.role = 'status'
    said.style.cssText = `position:${on === document.body ? 'fixed' : 'absolute'};inset:auto 0 0 0;margin:0;padding:12px;background:#333;color:#fff;z-index:2147483647`
    on.append(said)
  }
  if (said.textContent !== what) said.textContent = what
}

/** Says so where nobody can miss it. */
export function ended(why: string, on: HTMLElement) {
  const said = document.createElement('p')
  said.id = 'ended'
  said.role = 'alert'
  said.style.cssText = `position:${on === document.body ? 'fixed' : 'absolute'};inset:auto 0 0 0;margin:0;padding:12px;background:#b00020;color:#fff;z-index:2147483647`
  said.textContent = `This page has ended: ${why}`
  on.querySelector('#ended')?.remove()
  on.append(said)
}

/** From right to left a browser counts below 0. */
/** `COPIED_HTML` of guest/ui/line.blood, where it says why: what comes behind it goes along with the copy that is the very next wish. */
const COPIED_HTML = '\u0001guest_ui copies as HTML\n'
function copies(text: string, html: string) {
  const plain = () => { navigator.clipboard.writeText(text).catch(() => {}) }
  if (!html || !navigator.clipboard.write || typeof ClipboardItem === 'undefined') return plain()
  navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]).catch(plain)
}

const fromStart = (e: Element, x: number) => getComputedStyle(e).direction === 'rtl' ? -x : x
/** With the parts of a pixel that `offsetWidth` leaves out. */
function sizeOf(e: HTMLElement): { width: number, height: number } {
  const box = e.getBoundingClientRect()
  return Math.abs(box.width - e.offsetWidth) < 1 && Math.abs(box.height - e.offsetHeight) < 1 ? box : { width: e.offsetWidth, height: e.offsetHeight }
}
