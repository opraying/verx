// Where a page was written beforehand, the app comes to know it on another thread: what a guest runs for the first time a browser compiles just then (Chrome), and to do that on the thread of
// the page would keep it from hearing anybody for as long. The first turns are asked of guests that work.ts makes there, one of the app and one of `web_kit`. Then all that they are, which is
// their memory and a few numbers, comes here into guests of the same modules, and they go on as if they had always been here.
import type { Guest, Left } from './guest.ts'
import type { Thread } from './thread.ts'

export type Who = 'app' | 'kit'
/** What work.ts says of them. */
export interface Scouted { scouted: number, answer?: Uint8Array, left?: Left, failed?: string }

/** So long the thread may take to begin, in milliseconds. It may be that its script does not come. */
const PATIENCE = 1500

export class Scouts {
  readonly #by: Thread<any>
  #asked = 0
  readonly #waits = new Map<number, [(m: Scouted) => void, (e: Error) => void]>()
  /** Why they did not do it, if they did not. */
  why = ''
  readonly #begins: Promise<void>
  /** `app`: whether that begins there too, and not only `web_kit`. */
  constructor(by: Thread<any>, app: boolean) {
    this.#by = by
    if (app) by.tell({ origin: performance.timeOrigin })
    this.#begins = new Promise((done, not) => { setTimeout(() => not(new Error('the thread takes too long')), PATIENCE); void by.ready.then(done) })
    this.#begins.catch(() => {})
  }
  /** The module of `web_kit`, and a part of it. */
  kit(kit: WebAssembly.Module, url: string) { this.#by.tell({ kit, url }) }
  part(part: number, of: WebAssembly.Module) { this.#by.tell({ part, of, kit: true }) }
  heard(m: Scouted) {
    const [well, badly] = this.#waits.get(m.scouted) ?? []
    this.#waits.delete(m.scouted)
    if (m.failed !== undefined) badly?.(new Error(m.failed)); else well?.(m)
  }
  #over: string | null = null
  /** They are not to be asked again: the thread is no more, or waits for what does not come. */
  failed(why: string) { this.#over = why; for (const [, badly] of this.#waits.values()) badly(new Error(why)); this.#waits.clear() }
  async ask(who: Who, bytes: Uint8Array | null): Promise<Scouted> {
    if (!this.#asked) await this.#begins
    if (this.#over !== null) throw new Error(this.#over)
    const n = ++this.#asked
    return new Promise((well, badly) => { this.#waits.set(n, [well, badly]); this.#by.tell({ scout: n, who, bytes }) })
  }
}

/** Who is asked elsewhere as long as it is `away`. */
export interface Asked { readonly away: boolean, call(bytes: Uint8Array): Promise<Uint8Array>, home(): Promise<void> }
/** One of the two. */
export class Scout implements Asked {
  readonly #all: Scouts
  readonly #who: Who
  readonly #guest: Guest
  readonly #did: Uint8Array[] = []
  away = true
  constructor(all: Scouts, who: Who, guest: Guest) { this.#all = all; this.#who = who; this.#guest = guest }

  async call(bytes: Uint8Array): Promise<Uint8Array> {
    if (this.away) try {
      const { answer } = await this.#all.ask(this.#who, bytes)
      this.#did.push(bytes)
      return answer!
    } catch (e) { this.#here(e) }
    return this.#guest.raw(bytes)
  }
  /** The one here does the same once more: it asks the same and is told the same. */
  #here(e: unknown) {
    this.#all.why ||= e instanceof Error ? e.message : String(e)
    this.away = false
    for (const bytes of this.#did) this.#guest.raw(bytes)
  }
  /** From here on it is asked here. */
  async home() {
    if (!this.away) return
    try {
      const { left } = await this.#all.ask(this.#who, null)
      // What ran there may be in parts that are still on their way to this one.
      await this.#guest.whole(left!.parts)
      this.#guest.enter(left!)
      this.away = false
    } catch (e) { this.#here(e) }
  }
}
