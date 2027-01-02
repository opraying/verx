// The `web_kit` of a page that begins without it: `beforehand.ts`. It is loaded once the page goes, or as soon as something is wanted that nobody said before. What a guest runs for the first
// time a browser compiles just then, so it begins on the thread of the work, as in scout.ts, and comes here warm.
import { Guest } from './guest.ts'
import { brought, Rest } from './rest.ts'
import { Scout, type Asked, type Scouts } from './scout.ts'
import { Thread } from './thread.ts'

/** Several of the same app on one page load it once. */
const known = new Map<string, { module: Promise<WebAssembly.Module>, missed: Promise<void> }>()
/** Again and again if the network is away. `missed`: once it failed. */
function loaded(url: string, priority: 'high' | 'low') {
  let misses = () => {}
  const missed = new Promise<void>(done => { misses = done })
  const module = (async () => {
    for (let wait = 500; ; wait = Math.min(wait * 2, 30000)) try { return await brought(url, priority) } catch {
      misses()
      await new Promise<void>(done => { const go = () => { removeEventListener('online', go); clearTimeout(timer); done() }, timer = setTimeout(go, wait); addEventListener('online', go) })
    }
  })()
  return { module, missed }
}

export class Dresser implements Asked {
  readonly #url: URL
  readonly #work: URL
  readonly #goal: string
  readonly #scouts: Scouts
  #scout: Scout | null = null
  #made: Guest | null = null
  /** Once it is here to be asked. */
  guest: Guest | null = null
  rest: Rest | null = null
  #coming: Promise<void> | null = null
  /** It was tried, and does not come for now. It is asked for again and again. */
  readonly missed: Promise<void>
  #isMissed!: () => void

  constructor(url: URL, goal: string, work: URL, scouts: Scouts) {
    this.#url = url
    this.#goal = goal
    this.#work = work
    this.#scouts = scouts
    this.missed = new Promise(done => { this.#isMissed = done })
  }

  bring(priority: 'high' | 'low'): Promise<void> { return this.#coming ??= this.#bring(priority) }
  async #bring(priority: 'high' | 'low') {
    const had = known.get(this.#url.href) ?? loaded(this.#url.href, priority)
    known.set(this.#url.href, had)
    void had.missed.then(this.#isMissed)
    const module = await had.module
    const rest = this.rest = Rest.of(module, this.#url.href, this.#goal)
    if (rest && !rest.loading) rest.loads(new Thread(this.#work))
    await rest?.page()
    this.#made = await Guest.start(module, rest, [])
    this.#scouts.kit(module, this.#url.href)
    rest?.parts.forEach((part, i) => { if (part.module) this.#scouts.part(i, part.module) })
    this.#scout = new Scout(this.#scouts, 'kit', this.#made)
  }

  get away(): boolean { return this.#scout?.away ?? false }
  async call(bytes: Uint8Array): Promise<Uint8Array> { await this.bring('high'); return this.#scout!.call(bytes) }
  /** If nobody asked it, it has nothing to bring. */
  async home() {
    if (!this.#scout) return
    await this.#scout.home()
    this.guest = this.#made
  }
}
