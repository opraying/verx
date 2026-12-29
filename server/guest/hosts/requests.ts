// `http.Client`, by `guest_http`: what a server asks others, only where the entry says. Other than the one for a browser (hosts/web/ui/src/requests.ts) it goes nowhere else, and follows
// nothing: a 3xx is an answer like any other. The headers are those that the app gives, and what the host adds of its own; of the request that is being answered none gets here.
import { Failed } from '../../../hosts/web/ui/src/bytes.ts'
import { answersGuestHttpRequests, type GuestHttpAsk, type GuestHttpCame, type GuestHttpFailure, type HttpClientHeader, type HttpRequestError, type HttpTimeoutPhase } from '../../../hosts/web/ui/src/wire.gen.ts'
import type { Ability } from './abilities.ts'
import { Lacks } from './host.ts'

/** How long one may take and how large its answer may be, unpacked, whatever the app says. The other two are as in guest/http/host.blood. */
const MOST = { ms: 8000, body: 8 << 20, open: 64, piece: 1 << 20 }
/** What a body is if the app does not say it. */
const TYPES = { Empty: '', Bytes: 'application/octet-stream', Text: 'text/plain; charset=utf-8', Json: 'application/json' }

const failed = ({ method, url }: Pick<GuestHttpAsk, 'method' | 'url'>, kind: HttpRequestError) => new Failed<GuestHttpFailure>({ why: { is: 'Request', method, url, kind } })
const least = (ms: bigint) => ms ? Math.min(Number(ms), MOST.ms) : MOST.ms

/** The address, if it is one of those. */
function allowed(ask: GuestHttpAsk, to: Set<string>): URL {
  let url: URL
  try { url = new URL(ask.url) } catch { throw failed(ask, { is: 'InvalidUrl', detail: 'this is no address' }) }
  if (url.protocol !== 'https:') throw failed(ask, { is: 'Insecure' })
  if (!to.has(url.origin)) throw failed(ask, { is: 'InvalidUrl', detail: `${url.origin} is not among those that the entry names` })
  if (url.username || url.password) throw failed(ask, { is: 'InvalidUrl', detail: 'a name and a password do not belong in an address' })
  // It would name another site than the address does.
  if (ask.headers.some(h => h.name.toLowerCase() === 'host')) throw failed(ask, { is: 'Transport', detail: 'the address says which host it is' })
  return url
}
function sent(ask: GuestHttpAsk): Headers {
  const out = new Headers()
  // One byte is one letter here.
  for (const h of ask.headers) out.append(h.name, String.fromCharCode(...h.value))
  if (TYPES[ask.kind] && !out.has('content-type')) out.set('content-type', TYPES[ask.kind])
  return out
}
function got(from: Headers): HttpClientHeader[] {
  // The body is unpacked by now, and as long as it is then.
  const packed = from.has('content-encoding')
  return [...from].filter(([name]) => !packed || name !== 'content-encoding' && name !== 'content-length').map(([name, value]) => ({ name, value: Uint8Array.from(value, c => c.charCodeAt(0)) }))
}

/** One request and its answer, until `end`. */
class Asked {
  status = 0
  headers: HttpClientHeader[] = []
  #from: ReadableStreamDefaultReader<Uint8Array> | null = null
  #rest: Uint8Array | null = null
  #seen = 0
  #late: HttpTimeoutPhase | null = null
  readonly #ask: GuestHttpAsk
  readonly #stop = new AbortController()
  readonly #total: ReturnType<typeof setTimeout>
  constructor(ask: GuestHttpAsk) { this.#ask = ask; this.#total = this.#limit('Total', least(ask.timeout.total_ms)) }

  #limit(phase: HttpTimeoutPhase, ms: number) { return setTimeout(() => { this.#late ??= phase; this.end() }, ms) }
  async #within<T>(phase: HttpTimeoutPhase, ms: number, is: 'Transport' | 'BodyRead', f: () => Promise<T>): Promise<T> {
    const timer = this.#limit(phase, ms)
    const late = () => this.#late && failed(this.#ask, { is: 'Timeout', phase: this.#late })
    try {
      const x = await f()
      // What is broken off may also look like an end.
      if (this.#late) throw late()
      return x
    } catch (e) {
      this.end()
      throw late() ?? failed(this.#ask, { is, detail: String((e as Error)?.cause ?? e) })
    } finally { clearTimeout(timer) }
  }

  async begin(to: URL, body: Uint8Array) {
    const { connect_ms, headers_ms } = this.#ask.timeout
    // Nobody tells when the connection is there, so both have their time together.
    await this.#within('Header', least(connect_ms && headers_ms && connect_ms + headers_ms), 'Transport', async () => {
      const r = await fetch(to, { method: this.#ask.method.toUpperCase(), headers: sent(this.#ask), redirect: 'manual', signal: this.#stop.signal, ...this.#ask.kind !== 'Empty' && { body: body as Uint8Array<ArrayBuffer> } })
      this.status = r.status
      this.headers = got(r.headers)
      this.#from = r.body?.getReader() ?? null
    })
  }
  /** Something of the body, of so many bytes at most, or null at its end. What `content-length` says counts for nothing. */
  async next(most: number): Promise<Uint8Array | null> {
    let all = this.#rest
    if (!all) {
      const from = this.#from
      if (!from) return null
      const { value, done } = await this.#within('Idle', least(this.#ask.timeout.idle_ms), 'BodyRead', () => from.read())
      if (done) return null
      all = value
      this.#seen += all.length
      const max = Math.min(Number(this.#ask.most), MOST.body)
      if (this.#seen > max) {
        this.end()
        const { method, url } = this.#ask
        throw new Failed<GuestHttpFailure>({ why: { is: 'Response', method, url, status: this.status, headers: this.headers, body: new Uint8Array(), kind: { is: 'BodyTooLarge', seen: BigInt(this.#seen), max: BigInt(max) } } })
      }
    }
    const n = Math.min(all.length, most)
    this.#rest = n < all.length ? all.subarray(n) : null
    return all.subarray(0, n)
  }
  /** Breaks off what is not there yet. */
  end() { clearTimeout(this.#total); this.#stop.abort(); this.#from?.cancel().catch(() => {}) }
}

/** `to`: the origins that may be asked, such as `https://hn.algolia.com`. Each is https, and stands for itself alone. */
export function requests({ to }: { to: string[] }): Ability {
  for (const o of to) if (!URL.canParse(o) || !o.startsWith('https://') || new URL(o).origin !== o || o.includes('*')) throw new Lacks(`requests: ${o} is not an origin such as https://example.com`)
  const may = new Set(to), open = new Map<bigint, Asked>()
  let last = 0n

  const begun = async (ask: GuestHttpAsk, body: Uint8Array) => { const url = allowed(ask, may), one = new Asked(ask); await one.begin(url, body); return one }
  const whole = async (ask: GuestHttpAsk, body: Uint8Array): Promise<GuestHttpCame> => {
    try {
      const one = await begun(ask, body), parts: Uint8Array[] = []
      try { for (let part; (part = await one.next(MOST.piece));) parts.push(part) } finally { one.end() }
      return { is: 'Whole', 0: { status: one.status, headers: one.headers, body: new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer()), method: ask.method, url: ask.url } }
    } catch (e) { if (e instanceof Failed) return { is: 'Not', 0: e.value }; throw e }
  }
  const there = (body: bigint) => { const one = open.get(body); if (!one) throw failed({ method: 'Get', url: '' }, { is: 'BodyRead', detail: 'this answer is closed' }); return one }

  return {
    answers: answersGuestHttpRequests({
      async open(ask, body) {
        if (open.size >= MOST.open) throw failed(ask, { is: 'Transport', detail: `${MOST.open} answers are open already` })
        const one = await begun(ask, body)
        open.set(++last, one)
        return { status: one.status, headers: one.headers, body: last }
      },
      async read(body, most) { const data = await there(body).next(Math.min(Number(most), MOST.piece)); return { data: data ?? new Uint8Array(), done: !data } },
      close(body) { there(body).end(); open.delete(body) },
      async all(asks, at_once) {
        const out: GuestHttpCame[] = []
        let n = 0
        const some = async () => { while (n < asks.length) { const i = n++; out[i] = await whole(...asks[i]!) } }
        await Promise.all(Array.from({ length: Math.max(1, Math.min(asks.length, Number(at_once), MOST.open)) }, some))
        return out
      },
    }),
    // The app stands still while it is answered, so only what it left open is under way.
    end() { for (const one of open.values()) one.end(); open.clear() },
  }
}
