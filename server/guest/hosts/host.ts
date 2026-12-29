// What Cloudflare, Node and Bun have in common: a request goes into the Wasm as bytes, and what it asks for in the middle is answered here. Which abilities it gets is said by
// whoever calls `serve`, for each request.
import { Reader, type Answers } from '../../../hosts/web/ui/src/bytes.ts'
import { door, say, type Ability } from './abilities.ts'

interface Exports { memory: WebAssembly.Memory, guest_needs(): void, guest_call(n: number): void, __wasm_call_ctors?(): void }
type Calls = (n: number) => Promise<void>
// Not among the types of TypeScript yet.
const { Suspending, promising } = WebAssembly as unknown as { Suspending: new (f: (...a: number[]) => number | Promise<number>) => WebAssembly.ImportValue, promising: (f: (n: number) => void) => Calls }

/** How much memory an instance may have and still be used again, and how many wait for that. How large a body may be, the Wasm says. */
const MOST = { kept: 16 << 20, idle: 16 }

/** One instance answers one request at a time: what it has on its stack in memory would be written over by a second. */
class Instance {
  #exports!: Exports
  #call!: Calls
  #ask: Uint8Array = new Uint8Array()
  /** What it asked for in the middle: it takes that at once. */
  #put: Uint8Array | null = null
  #given: Uint8Array | null = null
  /** Of this request, and of none between two. */
  #answers = new Map<bigint, Answers>()

  constructor(module: WebAssembly.Module) {
    const see = (at: number, n: number) => new Uint8Array(this.#exports.memory.buffer, at >>> 0, n >>> 0)
    const answer = (b: Uint8Array) => { this.#put = b.length ? b : null; return b.length }
    const env = {
      host_ask: new Suspending((at, n, beside, m) => {
        const r = new Reader(see(at!, n!).slice()), id = r.u64(), op = this.#answers.get(id)
        if (!op) throw new Error('it asks for ' + id.toString(16) + ', which it was not given')
        const said = op.answer(r, see(beside!, m!).slice())
        return said instanceof Promise ? said.then(answer) : answer(said)
      }),
      // The request itself waits: a layer around the app may ask for something before that is read.
      host_take: (at: number, n: number) => { const b = this.#put ?? this.#ask; if (n >>> 0 !== b.length) throw new Error('it takes another number of bytes than there are'); see(at, n).set(b); this.#put = null },
      host_give: (at: number, n: number) => { this.#given = see(at, n).slice() },
    }
    this.#exports = new WebAssembly.Instance(module, { env }).exports as unknown as Exports
    this.#call = promising(this.#exports.guest_call)
    this.#exports.__wasm_call_ctors?.()
  }
  async run(ask: Uint8Array, answers: Answers[]): Promise<Uint8Array> {
    this.#answers = new Map(answers.map(a => [a.id, a]))
    this.#ask = ask
    this.#put = null
    this.#given = null
    await this.#call(ask.length)
    this.#answers.clear()
    if (!this.#given) throw new Error('it did not answer')
    return this.#given
  }
  get small() { return this.#exports.memory.buffer.byteLength <= MOST.kept }
}

const utf8 = new TextEncoder()

/** The body, or null as soon as it is known to be larger than `most`. What is left of it stays where it is: to cancel it would close the connection in Node, and nobody would hear why. */
async function taken(request: Request, most: number): Promise<Uint8Array[] | null> {
  if (Number(request.headers.get('content-length')) > most) return null
  const parts: Uint8Array[] = []
  if (!request.body) return parts
  const from = request.body.getReader()
  for (let n = 0; ;) {
    const { done, value } = await from.read()
    if (done) return parts
    n += value.length
    if (n > most) return from.releaseLock(), null
    parts.push(value)
  }
}

/** The request as HTTP/1.1 writes it. The host has taken it apart and undone what was done to its body, so what says how that was sent is left out. */
async function written(request: Request, most: number): Promise<Uint8Array | null> {
  const url = new URL(request.url), body = await taken(request, most)
  if (!body) return null
  const length = body.reduce((n, part) => n + part.length, 0)
  let head = `${request.method} ${url.pathname}${url.search} HTTP/1.1\r\nhost: ${url.host}\r\n`
  request.headers.forEach((value, name) => { if (!LEFT_OUT.has(name)) head += `${name}: ${value}\r\n` })
  if (length) head += `content-length: ${length}\r\n`
  const start = utf8.encode(head + '\r\n'), all = new Uint8Array(4 + start.length + length)
  new DataView(all.buffer).setUint32(0, start.length + length, true)
  all.set(start, 4)
  let at = 4 + start.length
  for (const part of body) { all.set(part, at); at += part.length }
  return all
}
const LEFT_OUT = new Set(['host', 'connection', 'content-length', 'transfer-encoding', 'content-encoding', 'expect', 'upgrade', 'keep-alive', 'te', 'trailer'])

function read(bytes: Uint8Array, method: string): Response {
  const r = new Reader(bytes), status = r.u16(), kind = r.str(), more = r.str(), body = r.bytes()
  r.done()
  const headers = new Headers()
  if (kind) headers.set('content-type', kind)
  for (const line of more.split('\r\n')) { const at = line.indexOf(':'); if (at > 0) headers.append(line.slice(0, at), line.slice(at + 1).trim()) }
  // A Response refuses a body here.
  const none = status === 204 || status === 205 || status === 304 || method === 'HEAD'
  return new Response(none ? null : body as BodyInit, { status, headers })
}

/** What it answers to a question with nothing in it: the largest body that any of its routes takes. */
function largest(bytes: Uint8Array): number { const r = new Reader(bytes), most = Number(r.u64()); r.done(); return most }

/** What the entry gives will not do: not all that the Wasm asks for, or something that cannot be. */
export class Lacks extends Error {}

/** What the Wasm says that it asks for: `verx` writes that into it. One without it is taken as it is, and fails when it asks. */
function needed(module: WebAssembly.Module): { name: string, id: bigint }[] {
  const [section] = WebAssembly.Module.customSections(module, 'blood.needs')
  if (!section) return []
  const r = new Reader(new Uint8Array(section)), all = r.many(() => ({ name: r.str(), id: r.u64() }))
  r.done()
  return all
}
function compare(needs: { name: string, id: bigint }[], abilities: Ability[]) {
  const service = (name: string) => name.slice(0, name.lastIndexOf('.'))
  const given = abilities.flatMap(a => a.answers), ids = new Set(given.map(a => a.id)), names = new Set(given.map(a => service(a.name)))
  const lacking = [...new Set(needs.filter(n => !ids.has(n.id)).map(n => service(n.name)))]
  const none = lacking.filter(s => !names.has(s)), other = lacking.filter(s => names.has(s)), said: string[] = []
  if (none.length) said.push(`the Wasm asks for ${none.join(', ')}, which the entry does not give it`)
  if (other.length) said.push(`the Wasm asks for another version of ${other.join(', ')}: build it and the entry from the same sources`)
  if (said.length) throw new Lacks(said.join('; '))
}

const trials = new WeakSet<Request>()
/** For Node and Bun, before they listen. Only the entry knows what it gives to a request, so it gets one that comes from here, and `serve` only compares. */
export async function complete(answer: (r: Request) => Promise<Response>): Promise<void> {
  const trial = new Request('http://localhost/')
  trials.add(trial)
  // An entry may stumble over it for reasons of its own. Then the first real request is compared.
  try { await answer(trial) } catch (e) { if (e instanceof Lacks) throw e }
}

/** What answers requests. `abilities` are those of this one request. The first one is not answered unless they are all that the Wasm asks for. */
export function serve(module: WebAssembly.Module): (request: Request, abilities: Ability[]) => Promise<Response> {
  const idle: Instance[] = [], needs = needed(module)
  let fits = false, most: number | null = null
  /** Null if it went wrong, which is in the log then. */
  const run = async <A>(ask: Uint8Array, abilities: Ability[], read: (said: Uint8Array) => A): Promise<A | null> => {
    const one = idle.pop() ?? new Instance(module)
    try {
      const said = read(await one.run(ask, abilities.flatMap(a => a.answers)))
      // Only one that came to its end is used again: another may have anything in its memory.
      if (one.small && idle.length < MOST.idle) idle.push(one)
      return said
    } catch (e) {
      say(String((e as Error)?.stack ?? e))
      return null
    }
  }
  const answered = async (request: Request, abilities: Ability[]) => {
    // Once, and not before there is a request: a layer around the app may ask for something, and only a request has abilities.
    most ??= await run(new Uint8Array(), abilities, largest)
    if (most === null) return new Response(null, { status: 500 })
    const ask = await written(request, most)
    if (!ask) return new Response(null, { status: 413 })
    return await run(ask, abilities, b => read(b, request.method)) ?? new Response(null, { status: 500 })
  }
  return async (request, abilities) => {
    const trial = trials.has(request)
    try {
      if (!fits) { compare(needs, abilities); fits = true }
      return trial ? new Response(null, { status: 204 }) : await answered(request, abilities)
    } catch (e) {
      if (trial || !(e instanceof Lacks)) throw e
      say(e.message)
      return new Response(null, { status: 500 })
    } finally {
      // However it ended, nothing of it stays open.
      for (const a of abilities) await a.end?.()
    }
  }
}

/** How many requests are answered at once, and for how many milliseconds the next one waits before it is told 503. */
export interface Few { at_once?: number, wait?: number }
/** For Node and Bun: each request that is being answered has an instance of its own, and up to the largest body that the Wasm takes. Cloudflare sees to this itself. */
export function few(answer: (r: Request) => Promise<Response>, { at_once = 64, wait = 5000 }: Few = {}) {
  const { take, give, shut } = door(at_once, wait)
  let held = 0, done = () => {}
  return {
    async answer(request: Request): Promise<Response> {
      if (!await take()) return new Response(null, { status: 503, headers: { 'retry-after': '1' } })
      held++
      try { return await answer(request) } finally { give(); if (!--held) done() }
    },
    /** From now on nobody is let in, and who waits is told 503. It is over when all that were let in are done, also those whose client has gone. */
    end: () => { shut(); return new Promise<void>(over => { if (held) done = over; else over() }) },
  }
}
