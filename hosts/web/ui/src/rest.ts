// The parts of a Wasm that `scripts/web/split.mjs` divided: one for each page of the app that has code of its own, and one with what ran on none. They are loaded after the first, that of the
// address before all others, and every guest made of the first gets them. What happens if a guest wants something of one that is not there is in guest.ts.

import { compiled } from './stalls.ts'
import type { Thread } from './thread.ts'

/** The part with this number is wanted and not there. The guest is as it was before it was called, and may be called with the same again once it has it. */
export class Later extends Error {
  readonly part: number
  constructor(part: number) { super('a part of the app is not loaded'); this.part = part }
}

/** `parts`: the address each is for, or all of those that share it, null for the one with the rest. `marks`: what is in the file of each, as in marks.ts. `groups`: the parts that a function is in. */
interface Told { id: string, parts: Array<string | string[] | null>, marks?: string[], groups: number[][] }
class Part {
  module: WebAssembly.Module | null = null
  readonly there: Promise<WebAssembly.Module>
  /** There, or tried once in vain. */
  readonly tried: Promise<void>
  /** Whether the last try did not bring it. */
  away = false
  begun = false
  has!: (module: WebAssembly.Module) => void
  missed!: () => void
  constructor() {
    this.there = new Promise(done => { this.has = m => { this.module ??= m; done(this.module) } })
    this.tried = new Promise(done => { this.missed = done; void this.there.then(() => done()) })
  }
}
export async function brought(url: string, priority: 'high' | 'low', tries = 2): Promise<WebAssembly.Module> {
  try {
    const got = await fetch(url, { priority })
    if (!got.ok) throw new Error(String(got.status))
    return await compiled(got)
  } catch (e) {
    // It fails now and then where the page before was left while it loaded the same file, and does not a second time.
    if (tries === 1) throw e
    return brought(url, priority, tries - 1)
  }
}
/** What a thread that loads says. */
interface Loaded { brought: string, of: WebAssembly.Module | null }
const known = new Map<string, Rest>()

export class Rest {
  readonly #url: string
  readonly #told: Told
  readonly parts: Part[]
  /** The address in the app that is shown, or that it is about to go to. */
  goal: string
  /** On the thread of the work: asks the page for a part, which has it or loads it for both. */
  asks: ((i: number) => void) | null = null
  /** A thread that loads and nothing else. While the page stands still for a part it cannot take in what it loads itself, and the browser gives the same file to nobody else until
   *  that is done: it would stand for 20 seconds. */
  #loader: Thread<Loaded> | null = null
  readonly #brought = new Map<string, (module: WebAssembly.Module | null) => void>()
  loading = false
  loads(by: Thread<Loaded>) {
    this.loading = true
    this.#loader = by
    by.heard = m => { this.#brought.get(m.brought)?.(m.of); this.#brought.delete(m.brought) }
    // Then the page does it itself, and what was asked for is tried again.
    by.failed = () => { this.#loader = null; for (const done of this.#brought.values()) done(null); this.#brought.clear() }
  }
  async #bring(url: string, priority: 'high' | 'low'): Promise<WebAssembly.Module> {
    if (!this.#loader) return brought(url, priority)
    const module = await new Promise<WebAssembly.Module | null>(done => { this.#brought.set(url, done); this.#loader!.tell({ bring: url, priority }) })
    if (!module) throw new Error('it did not come')
    return module
  }

  /** Those that belong to `module` and lie beside it, if it was divided. */
  static of(module: WebAssembly.Module, url: string, goal: string): Rest | null {
    const said = WebAssembly.Module.customSections(module, 'blood.rest')[0]
    if (!said) return null
    const had = known.get(url) ?? new Rest(url, JSON.parse(new TextDecoder().decode(said)) as Told, goal)
    known.set(url, had)
    return had
  }
  private constructor(url: string, told: Told, goal: string) { this.#url = url; this.#told = told; this.goal = goal; this.parts = told.parts.map(() => new Part()) }

  #name(i: number): string { const mark = this.#told.marks?.[i]; return this.#url.replace(/\.wasm(\?.*)?$/, `.${i}.wasm${mark ? '?v=' + mark : ''}`) }
  /** How well a part is for `goal`: 0 not at all. `/story/7` is like `/story/3`. */
  #fits(i: number): number {
    const cut = (s: string) => s.replace(/[?#].*/, '').split('/').slice(1), of = this.#told.parts[i]
    if (of === null || of === undefined) return 0
    return Math.max(...(typeof of === 'string' ? [of] : of).map(one => {
      if (one === this.goal) return 1000
      const a = cut(one), b = cut(this.goal), same = a.filter((s, n) => s === b[n]).length
      return a.length !== b.length ? 0 : same === a.length ? 500 : same
    }))
  }
  #best(of: number[]): number { return of.reduce((a, b) => this.#fits(b) > this.#fits(a) ? b : a) }
  /** The one with a function that somebody stands for: that of the page if it is in there. */
  pick(group: number): number { return this.#best(this.#told.groups[group]!) }

  /** Waits for the part of the page that is opened, or until it is known that it does not come now. */
  async page() {
    if (!this.parts.length) return
    const i = this.#best(this.parts.map((_, i) => i))
    if (!this.#fits(i)) return
    void this.load(i, 'high')
    await this.parts[i]!.tried
  }
  /** All that are missing, one after the other: first what no page needed when it was opened, for that is what is pressed next. */
  async all() { for (let i = this.parts.length - 1; i >= 0; i--) await this.load(i, 'low'); this.#loader?.end(); this.#loader = null }
  /** Again and again if the network is away. */
  async load(i: number, priority: 'high' | 'low') {
    const p = this.parts[i]!
    if (p.begun) { await p.there; return }
    p.begun = true
    if (this.asks) { this.asks(i); await p.there; return }
    for (let wait = 500; !p.module; wait = Math.min(wait * 2, 30000)) {
      try {
        p.has(await this.#bring(this.#name(i), priority))
      } catch {
        p.away = true
        p.missed()
        await new Promise<void>(done => { const go = () => { removeEventListener('online', go); clearTimeout(timer); done() }, timer = setTimeout(go, wait); addEventListener('online', go) })
      }
    }
  }
  /** At once: the page stands still for it. What is on its way already the browser does not ask for a second time. */
  now(i: number): WebAssembly.Module {
    const p = this.parts[i]!
    if (p.module) return p.module
    const ask = new XMLHttpRequest()
    ask.open('GET', this.#name(i), false)
    // The only way to bytes without waiting that the thread of a page has.
    ask.overrideMimeType('text/plain; charset=x-user-defined')
    try { ask.send() } catch { throw new Later(i) }
    if (ask.status !== 200) throw new Later(i)
    const all = ask.responseText, bytes = new Uint8Array(all.length)
    for (let n = 0; n < all.length; n++) bytes[n] = all.charCodeAt(n)
    p.has(new WebAssembly.Module(bytes))
    return p.module!
  }

  /** What a part gets of an instance of the first. Its imports have the name of the first that it was made with. */
  given(exports: WebAssembly.Exports, env: WebAssembly.ModuleImports, part: WebAssembly.Module): WebAssembly.Imports {
    const { id } = this.#told
    if (WebAssembly.Module.imports(part).some(i => i.module !== 'env' && i.module !== id)) throw new Error('There is a new version of this app. Load the page again.')
    return { env, [id]: exports }
  }
}

/** `scripts/web/split.mjs` gives them these names, in an app that is not divided as well. The place in its stack is one of them. */
export function globalsOf(exports: WebAssembly.Exports): [string, WebAssembly.Global][] {
  if (!('rest.g0' in exports)) throw new Error('this app was built for another ui_web.js: build it again')
  return Object.entries(exports).filter(([name]) => /^rest\.g\d+$/.test(name)).map(([name, g]) => [name, g as WebAssembly.Global])
}
/** All that a call changes in a guest. The table only changes when a part comes. */
export function kept(exports: WebAssembly.Exports): () => void {
  const memory = exports.memory as WebAssembly.Memory, was = new Uint8Array(memory.buffer).slice()
  const globals = globalsOf(exports).map(([, g]) => [g, g.value] as const)
  return () => {
    // It may have grown, and cannot shrink. What is new is as empty as the guest finds it when it asks for more.
    const now = new Uint8Array(memory.buffer)
    now.set(was)
    now.fill(0, was.length)
    // One that did not change may be one that cannot.
    for (const [g, value] of globals) if (g.value !== value) g.value = value
  }
}
