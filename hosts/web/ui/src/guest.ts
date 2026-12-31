// One instance of a guest: three functions in, two out. It knows neither the page nor a service.
import { again } from './again.ts'
import { type Answers, Reader, Writer } from './bytes.ts'
import { globalsOf, kept, Later, type Rest } from './rest.ts'
import { putGuestUiCall, putWebKitAsk, takeGuestUiSaid, takeWebKitSaid, type GuestUiCall, type GuestUiSaid, type WebKitAsk, type WebKitSaid } from './wire.gen.ts'

/** The guest did what no guest may, or trapped. It is never called again. */
export class Ended extends Error {}

const MOST = { question: 16 << 20, answer: 64 << 20, memory: 1 << 30 }
// Not among the types of TypeScript yet.
const { Suspending, promising } = WebAssembly as unknown as { Suspending: new (f: (...a: number[]) => number | Promise<number>) => WebAssembly.ImportValue, promising: (f: (n: number) => void) => (n: number) => Promise<void> }
/** Whether Wasm can stand still for an answer here (JSPI). Not every browser has that: Safari has it since 27, Firefox since 153. See `#repeating`. */
const STANDS = !!Suspending && !!promising
const HOST = ['host_ask', 'host_take', 'host_give', 'host_rest']
/** What was asked is not answered yet, and the guest cannot stand still for it. */
/** See `Guest.work`. */
export class Anew extends Error {}
class Waits extends Error {
  readonly said: Promise<Uint8Array>
  readonly mark: number
  constructor(said: Promise<Uint8Array>, mark: number) { super('it waits for an answer'); this.said = said; this.mark = mark }
}
/** Tells one question from another. */
const markOf = (...all: Uint8Array[]) => { let h = 0x811c9dc5; for (const bytes of all) { for (const b of bytes) h = Math.imul(h ^ b, 0x01000193); h = Math.imul(h ^ bytes.length, 0x01000193) } return h }
/** `host_ask` on the thread of the page. A browser lets no function that may wait be called where nothing can, even if it answers at once, and only for frames of Wasm
 *  between the two. So this asks `now`, and only for its -1 `later`, which waits. */
const EITHER = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 13, 2, 96, 4, 127, 127, 127, 127, 1, 127, 96, 0, 1, 127, 2, 23, 2, 3, 104, 111, 115, 3, 110, 111, 119, 0, 0, 3, 104, 111, 115, 5, 108, 97, 116, 101, 114, 0, 1, 3, 2, 1, 0, 7, 7, 1, 3, 97, 115, 107, 0, 2,
  10, 27, 1, 25, 0, 32, 0, 32, 1, 32, 2, 32, 3, 16, 0, 34, 0, 65, 127, 70, 4, 127, 16, 1, 5, 32, 0, 11, 11])
/** All that a guest is, for another one of the same module: `scout.ts`. `parts`: those of its Wasm that it has. */
export interface Left { memory: Uint8Array, size: number, globals: [string, unknown][], parts: number[] }
const A_PAGE = 65536
interface Exports { memory: WebAssembly.Memory, guest_needs(): void, guest_call(n: number): void, __wasm_call_ctors?(): void }

export class Guest {
  #exports!: Exports
  readonly #answers: Map<bigint, Answers>
  #needs = new Set<bigint>()
  /** What the guest is about to take, and what it gave. */
  #put: Uint8Array | null = null
  #given: Uint8Array | null = null
  #over = false
  readonly #waits: boolean
  /** On the thread of the page: this call may wait, and for what it does. */
  #may = false
  #awaited: Promise<Uint8Array> | null = null
  /** What was answered so far in a call that is made again for each answer that takes time, and how many of these it has asked for this time. */
  #run: { said: Array<{ mark: number, answer: Uint8Array }>, at: number } | null = null
  /** For tests: how often it was called, how often it asked, and how many bytes went over for both. */
  readonly did = { calls: 0, asks: 0, bytes: 0 }
  /** How much memory it has, in bytes: it never gives any back. */
  get size(): number { return this.#exports.memory.buffer.byteLength }
  /** Nobody waits for what the next call answers, so it ends with `Later` rather than have the page stand still for a part. */
  patient = false
  /** Until it has all parts. */
  rest: Rest | null = null
  /** When it has each part. It fails if that is of another build. */
  #has: Promise<void>[] = []

  /** `lacking`: it may want what is not answered here, and ends only if it asks for that. `rest` if the module is only the first part. `waits`: an answer may take time, and the guest stands still for it. Not on the thread of the page: if it wants another
   *  part there, everything stands still until that is loaded, for the browser has to know at once what became of a key or a link. If it cannot be loaded, the call ends with `Later`. */
  static async start(module: WebAssembly.Module, rest: Rest | null, answers: Answers[], waits = false, lacking = false): Promise<Guest> {
    const g = new Guest(answers, waits)
    await g.#begin(module, rest, lacking)
    return g
  }
  private constructor(answers: Answers[], waits: boolean) {
    this.#waits = waits
    this.#answers = new Map(answers.map(a => [a.id, a]))
  }
  async #begin(module: WebAssembly.Module, rest: Rest | null, lacking: boolean) {
    for (const i of WebAssembly.Module.imports(module)) if (i.module !== 'env' || !HOST.includes(i.name)) throw new Ended(`it wants ${i.module}.${i.name}`)
    const all = () => this.#exports as unknown as WebAssembly.Exports
    const ask = (at = 0, n = 0, beside = 0, m = 0) => { this.did.asks++; this.did.bytes += (n >>> 0) + (m >>> 0); return this.#ask(at >>> 0, n >>> 0, beside >>> 0, m >>> 0) }
    const env: WebAssembly.ModuleImports = {
      host_ask: !STANDS ? ask : this.#waits ? new Suspending(ask) : new WebAssembly.Instance(new WebAssembly.Module(EITHER), { hos: { now: ask, later: new Suspending(async () => { this.#put = await this.#awaited!; return this.#put.length }) } }).exports.ask as WebAssembly.ImportValue,
      host_take: (at: number, n: number) => {
        if (!this.#put || n >>> 0 !== this.#put.length) throw new Ended('it takes another number of bytes than there are')
        this.#see(at >>> 0, n >>> 0).set(this.#put)
        this.did.bytes += this.#put.length
        this.#put = null
      },
      host_give: (at: number, n: number) => { this.did.bytes += n >>> 0; this.#given = this.#see(at >>> 0, n >>> 0).slice() },
      // It has no answer: what is given back is dropped.
      host_rest: this.#waits && STANDS ? new Suspending(async group => {
        const i = rest!.pick(group!)
        void rest!.load(i, 'high')
        await this.#has[i]
        return 0
      }) : (group: number) => {
        const i = rest!.pick(group)
        if ((this.patient || this.#waits) && !rest!.parts[i]!.module) throw new Later(i)
        const part = rest!.now(i)
        // One of another build: `has` says so.
        let to
        try { to = rest!.given(all(), env, part) } catch { throw new Later(i) }
        new WebAssembly.Instance(part, to)
      },
    }
    // Chrome makes no large one at once on the thread of the page.
    // There may be no room while the browser still has the memory of pages that were left, and there is some soon after.
    this.#exports = (await again(() => WebAssembly.instantiate(module, { env }), e => e instanceof RangeError)).exports as unknown as Exports
    this.rest = rest
    if (rest) {
      // They have no state of their own: if one was put to this guest meanwhile, a second time does no harm.
      this.#has = rest.parts.map(p => p.there.then(async part => { await WebAssembly.instantiate(part, rest.given(all(), env, part)) }))
      Promise.all(this.#has).then(() => { this.rest = null }, () => {})
      // Those that are there already come before the first call.
      await Promise.allSettled(this.#has.filter((_, i) => rest.parts[i]!.module))
    }
    this.#exports.__wasm_call_ctors?.()
    this.#exports.guest_needs()
    // The section says which operations the code asks for; without it the guest lists whole services.
    const section = WebAssembly.Module.customSections(module, 'blood.needs')[0]
    const ops = new Reader(section ? new Uint8Array(section) : this.#given!)
    const lacks: string[] = []
    ops.many(() => { const name = ops.str(), id = ops.u64(); this.#needs.add(id); if (!this.#answers.has(id)) lacks.push(name) })
    if (lacks.length && !lacking) throw new Ended(`this page cannot do ${lacks.join(', ')}, or only another version of it: build the app and ui_web.js together`)
  }

  has(part: number): Promise<void> { return this.#has[part]! }

  #see(at: number, n: number): Uint8Array {
    const all = this.#exports.memory.buffer
    if (all.byteLength > MOST.memory) throw new Ended('it takes too much memory')
    if (at + n > all.byteLength) throw new Ended('an address outside of its memory')
    return new Uint8Array(all, at, n)
  }

  #ask(at: number, n: number, beside: number, m: number): number | Promise<number> {
    if (n > MOST.question || m > MOST.answer) throw new Ended('a question that is too large')
    const asked = this.#see(at, n).slice(), besides = this.#see(beside, m).slice(), run = this.#run, mark = run ? markOf(asked, besides) : 0
    const had = run?.said[run.at]
    if (had) {
      if (had.mark !== mark) throw new Ended('it asked for something else when it was called again')
      run!.at++
      this.#put = had.answer
      return had.answer.length
    }
    const r = new Reader(asked)
    const id = r.u64()
    const op = this.#needs.has(id) ? this.#answers.get(id) : undefined
    if (!op) throw new Ended(`it asks for ${id.toString(16)}, which it did not say it needs`)
    const said = op.answer(r, besides)
    // On the thread of the page nothing can wait: what takes time is work, and that is done elsewhere.
    if (said instanceof Promise) {
      if (run) throw new Waits(said, mark)
      if (this.#may && STANDS) { this.#awaited = said; return -1 }
      if (!this.#waits) throw new Ended(`${op.name} takes time and can only be asked for in work`)
      return said.then(b => { this.#put = b; return b.length })
    }
    if (run) { run.said.push({ mark, answer: said }); run.at++ }
    this.#put = said
    return said.length
  }

  /** Calls the guest where Wasm cannot stand still. When an answer takes time the call is given up, the guest gets back all that it was before, and once the answer is there it is called
   *  with the same again and hears at once what it was told already. Nothing is done twice, for a guest reaches the world only by `host_ask`, the clock and chance too. It costs the time
   *  of the guest again for each such answer: a long answer that is read in many pieces is slower here. */
  async #repeating(bytes: Uint8Array, enough?: (answers: number, bytes: number) => boolean): Promise<void> {
    let size = 0
    const back = kept(this.#exports as unknown as WebAssembly.Exports), run = this.#run = { said: [] as Array<{ mark: number, answer: Uint8Array }>, at: 0 }
    try {
      for (;;) {
        run.at = 0
        this.#put = bytes
        this.#given = null
        try { this.#exports.guest_call(bytes.length); return } catch (e) {
          if (e instanceof Waits) {
            back()
            const answer = await e.said
            run.said.push({ mark: e.mark, answer })
            if (enough?.(run.said.length, size += answer.length)) throw new Anew()
          }
          else if (e instanceof Later && this.#waits) { back(); void this.rest?.load(e.part, 'high'); await this.#has[e.part] }
          else throw e
        }
      }
    } finally { this.#run = null }
  }

  #call(bytes: Uint8Array): Reader {
    if (this.#over) throw new Ended('it has ended')
    // Until it answers it counts as ended: if it traps, what it was in the middle of is lost.
    this.#over = true
    this.#put = bytes
    this.#given = null
    this.did.calls++
    const back = this.rest && kept(this.#exports as unknown as WebAssembly.Exports)
    try { this.#exports.guest_call(bytes.length) } catch (e) {
      if (e instanceof Later && back) { back(); this.#over = false }
      throw e
    }
    if (!this.#given) throw new Ended('it did not answer')
    this.#over = false
    return new Reader(this.#given)
  }
  /** For `scout.ts`: a call and its answer as bytes. */
  raw(bytes: Uint8Array): Uint8Array { return this.#call(bytes).all }
  /** The same on another thread, where answers and parts may take time. */
  async rawWaiting(bytes: Uint8Array): Promise<Uint8Array> {
    if (this.#over) throw new Ended('it has ended')
    this.#over = true
    this.#put = bytes
    this.#given = null
    await (STANDS ? promising(this.#exports.guest_call)(bytes.length) : this.#repeating(bytes))
    if (!this.#given) throw new Ended('it did not answer')
    this.#over = false
    return this.#given
  }
  /** What another one needs to go on as this one, which is not called again. */
  leave(parts: number[]): Left {
    this.#over = true
    const all = new Uint8Array(this.#exports.memory.buffer)
    // Nobody has to carry what it asked for and did not use.
    let end = all.length
    for (; end > 0; end -= A_PAGE) if (all.subarray(end - A_PAGE, end).some(b => b !== 0)) break
    return { memory: all.slice(0, end), size: all.length, globals: globalsOf(this.#exports as unknown as WebAssembly.Exports).map(([name, g]) => [name, g.value]), parts }
  }
  enter({ memory, size, globals }: Left) {
    const own = this.#exports.memory, lacks = size - own.buffer.byteLength
    if (lacks > 0) own.grow(lacks / A_PAGE)
    const now = new Uint8Array(own.buffer)
    now.set(memory)
    now.fill(0, memory.length)
    const said = new Map(globals)
    for (const [name, g] of globalsOf(this.#exports as unknown as WebAssembly.Exports)) if (g.value !== said.get(name)) g.value = said.get(name)
  }
  /** Once it has these parts. */
  async whole(parts: number[]) { const rest = this.rest; if (rest) await Promise.all(parts.map(i => { void rest.load(i, 'high'); return this.#has[i] })) }
  /** For an app. */
  call(what: GuestUiCall): GuestUiSaid { const w = new Writer(); putGuestUiCall(w, what); const r = this.#call(w.done()), said = takeGuestUiSaid(r); r.done(); return said }
  /** Whether the app has this operation in it. */
  wants(op: string): boolean { return [...this.#needs].some(id => this.#answers.get(id)!.name === op) }
  /** The same where answers may take time: the page has to leave it alone until then. */
  async callWaiting(what: GuestUiCall): Promise<GuestUiSaid> {
    if (this.#over) throw new Ended('it has ended')
    const w = new Writer()
    putGuestUiCall(w, what)
    this.#over = true
    this.#put = w.done()
    this.#given = null
    this.#may = true
    this.did.calls++
    const back = this.rest && kept(this.#exports as unknown as WebAssembly.Exports)
    try { await (STANDS ? promising(this.#exports.guest_call)(this.#put.length) : this.#repeating(this.#put)) } catch (e) {
      if (e instanceof Later && back) { back(); this.#over = false }
      throw e
    } finally { this.#may = false }
    if (!this.#given) throw new Ended('it did not answer')
    this.#over = false
    const r = new Reader(this.#given), said = takeGuestUiSaid(r)
    r.done()
    return said
  }
  /** Work, where answers may take time. One after the other. Where Wasm cannot stand still, `enough` says when it has heard so much that it is better begun anew than told all of it again
   *  for each answer: then this fails with `Anew`. */
  async work(bytes: Uint8Array, enough?: (answers: number, bytes: number) => boolean): Promise<Uint8Array | null> {
    if (this.#over) throw new Ended('it has ended')
    this.#over = true
    const w = new Writer()
    putGuestUiCall(w, { is: 'Work', 0: bytes })
    this.#put = w.done()
    this.#given = null
    await (STANDS ? promising(this.#exports.guest_call)(this.#put.length) : this.#repeating(this.#put, enough))
    if (!this.#given) throw new Ended('it did not answer')
    this.#over = false
    const r = new Reader(this.#given), said = takeGuestUiSaid(r)
    r.done()
    if (said.is !== 'Worked') throw new Ended('it answered work with a page')
    return said[0]
  }
  /** For `web_kit`. */
  kit(what: WebKitAsk): WebKitSaid { const w = new Writer(); putWebKitAsk(w, what); const r = this.#call(w.done()), said = takeWebKitSaid(r); r.done(); return said }
}
