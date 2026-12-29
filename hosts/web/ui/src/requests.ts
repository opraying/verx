// Requests of an app, as `guest_http.Requests` has them, sent by the browser. For work, which may wait.
//
// Other than on a computer: the browser follows redirects itself, has its own cookies and its own cache, undoes `Content-Encoding`, does not let some headers be set
// (`Host`, `Cookie`, ...), and shows an answer of another site only if that site allows it (CORS). It does not say why no answer came.
import { Failed } from './bytes.ts'
import type { GuestHttpAsk, GuestHttpCame, GuestHttpFailure, GuestHttpRequests, HttpClientHeader, HttpRequestError, HttpTimeoutPhase } from './wire.gen.ts'

/** As `MOST_OPEN` and `PIECE` of guest/http/host.blood. */
const MOST_OPEN = 64, PIECE = 1 << 20
/** What a body is if the app does not say it. */
const TYPES = { Empty: '', Bytes: 'application/octet-stream', Text: 'text/plain; charset=utf-8', Json: 'application/json' }

const failed = (ask: Pick<GuestHttpAsk, 'method' | 'url'>, kind: HttpRequestError) => new Failed<GuestHttpFailure>({ why: { is: 'Request', method: ask.method, url: ask.url, kind } })
class Late extends Error { readonly phase: HttpTimeoutPhase; constructor(phase: HttpTimeoutPhase) { super(phase); this.phase = phase } }

/** Ends a request when something takes longer than it may. 0 is as long as it likes. */
class Watch {
  readonly #stop = new AbortController()
  readonly signal = this.#stop.signal
  #timers = new Map<HttpTimeoutPhase, ReturnType<typeof setTimeout>>()
  start(phase: HttpTimeoutPhase, ms: bigint) { this.rest(phase); if (ms) this.#timers.set(phase, setTimeout(() => this.#stop.abort(new Late(phase)), Math.min(Number(ms), 2 ** 31 - 1))) }
  rest(phase: HttpTimeoutPhase) { clearTimeout(this.#timers.get(phase)); this.#timers.delete(phase) }
  end(why?: unknown) { for (const t of this.#timers.values()) clearTimeout(t); this.#timers.clear(); if (why !== undefined) this.#stop.abort(why) }
}

interface Open { ask: GuestHttpAsk, watch: Watch, from: ReadableStreamDefaultReader<Uint8Array> | null, rest: Uint8Array | null }

function headersOf(ask: GuestHttpAsk): Headers {
  const out = new Headers()
  // One byte is one letter here. The app looked at names and values already.
  for (const h of ask.headers) out.append(h.name, String.fromCharCode(...h.value))
  if (TYPES[ask.kind] && !out.has('content-type')) out.set('content-type', TYPES[ask.kind])
  return out
}
function told(from: Headers): HttpClientHeader[] {
  // The body is unpacked by now, and as long as it is then.
  const packed = from.has('content-encoding')
  return [...from].filter(([name]) => !packed || name !== 'content-encoding' && name !== 'content-length').map(([name, value]) => ({ name, value: Uint8Array.from(value, c => c.charCodeAt(0)) }))
}

/** For one guest: what it left open ends with it. */
export function requests(): GuestHttpRequests & { end(): void } {
  const open = new Map<bigint, Open>(), going = new Set<Watch>()
  let last = 0n

  const why = (ask: GuestHttpAsk, e: unknown, watch: Watch, reading: boolean) => {
    const by: unknown = watch.signal.aborted ? watch.signal.reason : e
    if (by instanceof Late) return failed(ask, { is: 'Timeout', phase: by.phase })
    if (watch.signal.aborted) return failed(ask, { is: 'Cancelled' })
    const detail = e instanceof Error ? e.message : String(e)
    if (reading) return failed(ask, { is: 'BodyRead', detail })
    return failed(ask, navigator.onLine ? { is: 'Transport', detail: `${detail}: nobody answered there, or that site does not let this one see its answers` } : { is: 'Connect', detail: 'this device is offline' })
  }
  const begin = async (ask: GuestHttpAsk, body: Uint8Array): Promise<[Response, Open]> => {
    let url: URL
    // One that begins with / is at the site the app is from.
    try { url = new URL(ask.url, /^\/(?!\/)/.test(ask.url) ? new URL(import.meta.url).origin : undefined) } catch { throw failed(ask, { is: 'InvalidUrl', detail: ask.url }) }
    // What the user gave the page has an address of its own.
    const given = url.protocol === 'blob:' && url.origin === new URL(import.meta.url).origin && ask.method === 'Get'
    if (!/^https?:$/.test(url.protocol) && !given) throw failed(ask, { is: 'InvalidUrl', detail: `${url.protocol} is no protocol for this` })
    if (url.username || url.password) throw failed(ask, { is: 'InvalidUrl', detail: 'a browser sends no name and password of an address' })
    if (ask.method === 'Connect' || ask.method === 'Trace') throw failed(ask, { is: 'Transport', detail: `a browser does not send ${ask.method}` })
    if (body.length && (ask.method === 'Get' || ask.method === 'Head')) throw failed(ask, { is: 'Transport', detail: `a browser sends no body with ${ask.method}` })
    const watch = new Watch(), { connect_ms, headers_ms, total_ms } = ask.timeout
    going.add(watch)
    watch.start('Total', total_ms)
    // Nobody tells when the connection is there, so both have their time together.
    watch.start('Header', connect_ms && headers_ms && connect_ms + headers_ms)
    try {
      const got = await fetch(url, { method: ask.method.toUpperCase(), headers: headersOf(ask), signal: watch.signal, ...(ask.kind === 'Empty' ? {} : { body: body as Uint8Array<ArrayBuffer> }) })
      watch.rest('Header')
      return [got, { ask, watch, from: got.body?.getReader() ?? null, rest: null }]
    } catch (e) { going.delete(watch); watch.end(); throw why(ask, e, watch, false) }
  }
  /** Something of the body, or null at its end. */
  const next = async (o: Open): Promise<Uint8Array | null> => {
    if (!o.from) return null
    o.watch.start('Idle', o.ask.timeout.idle_ms)
    try {
      const { value, done } = await o.from.read()
      return done ? null : value
    } catch (e) { throw why(o.ask, e, o.watch, true) } finally { o.watch.rest('Idle') }
  }
  const leave = (o: Open) => { going.delete(o.watch); o.watch.end('closed') }

  const whole = async (ask: GuestHttpAsk, body: Uint8Array): Promise<GuestHttpCame> => {
    try {
      const [got, o] = await begin(ask, body), parts: Uint8Array[] = []
      let size = 0
      try {
        for (let part; (part = await next(o));) {
          size += part.length
          if (size > ask.most) return { is: 'Not', 0: { why: { is: 'Response', method: ask.method, url: ask.url, status: got.status, headers: told(got.headers), body: new Uint8Array(), kind: { is: 'BodyTooLarge', seen: BigInt(size), max: ask.most } } } }
          parts.push(part)
        }
      } finally { leave(o) }
      const all = new Uint8Array(size)
      let at = 0
      for (const p of parts) { all.set(p, at); at += p.length }
      return { is: 'Whole', 0: { status: got.status, headers: told(got.headers), body: all, method: ask.method, url: got.url || ask.url } }
    } catch (e) { if (e instanceof Failed) return { is: 'Not', 0: e.value }; throw e }
  }
  const gone = () => failed({ method: 'Get', url: '' }, { is: 'BodyRead', detail: 'this answer is closed' })

  return {
    async open(ask, body) {
      if (open.size >= MOST_OPEN) throw failed(ask, { is: 'Transport', detail: `${MOST_OPEN} answers are open already` })
      const [got, o] = await begin(ask, body)
      open.set(++last, o)
      return { status: got.status, headers: told(got.headers), body: last }
    },
    async read(body, most) {
      const o = open.get(body)
      if (!o) throw gone()
      const all = o.rest ?? await next(o)
      if (!all) return { data: new Uint8Array(), done: true }
      const n = Math.min(all.length, PIECE, Number(most))
      o.rest = n < all.length ? all.subarray(n) : null
      return { data: all.subarray(0, n), done: false }
    },
    async close(body) { const o = open.get(body); if (!o) throw gone(); open.delete(body); leave(o) },
    async all(asks, at_once) {
      const out: GuestHttpCame[] = new Array(asks.length)
      let n = 0
      const one = async () => { while (n < asks.length) { const i = n++; out[i] = await whole(...asks[i]!) } }
      await Promise.all(Array.from({ length: Math.max(1, Math.min(asks.length, Number(at_once))) }, one))
      return out
    },
    end() { for (const w of going) w.end('ended'); going.clear(); open.clear() },
  }
}

/** For the thread of the page, which cannot wait. */
export function requestsElsewhere(): GuestHttpRequests {
  const no = (): never => { throw new Error('a request can only be made in work, not while the page is made') }
  return { open: no, read: no, close: no, all: no }
}
