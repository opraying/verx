// `blobs.Blobs`: pieces of bytes under a name. In Cloudflare's R2; a folder is in folder.ts. The limits are those of data/blobs/blobs.blood.
import { Failed } from '../../../hosts/web/ui/src/bytes.ts'
import { answersBlobsBlobs, type BlobsBlobs, type BlobsError, type BlobsInfo, type BlobsOnly } from '../../../hosts/web/ui/src/wire.gen.ts'
import { say, type Ability } from './abilities.ts'

const MOST = 8_388_608, KEY = 1024, PAGE = 1000
const utf8 = new TextEncoder()
export const no = (e: BlobsError): never => { throw new Failed<BlobsError>(e) }
const good = (key: string) => { if (!key || utf8.encode(key).length > KEY) no({ is: 'BadKey' }) }
const least = (a: bigint, b: number) => Number(a < BigInt(b) ? a : b)

/** Asks first what each of them has to ask, and says in `BlobsError` what went wrong: `why` knows the words of whoever keeps it. */
export function checked(why: (text: string) => BlobsError | null, s: BlobsBlobs): Ability {
  const tried = async <T>(f: () => T | Promise<T>): Promise<T> => {
    try { return await f() } catch (e) {
      if (e instanceof Failed) throw e
      const text = String((e as Error)?.message ?? e)
      say(text)
      return no(why(text) ?? { is: 'Other', text })
    }
  }
  return {
    answers: answersBlobsBlobs({
      head(key) { good(key); return tried(() => s.head(key)) },
      read(key, from, most) { good(key); return tried(() => s.read(key, from, BigInt(least(most, MOST)))) },
      write(key, kind, only, bytes) {
        good(key)
        if (!/^[\x20-\x7e]{1,255}$/.test(kind)) no({ is: 'BadKind' })
        if (bytes.length > MOST) no({ is: 'TooLarge', most: BigInt(MOST) })
        return tried(() => s.write(key, kind, only, bytes))
      },
      remove(key) { good(key); return tried(() => s.remove(key)) },
      list: (prefix, after, most) => tried(() => s.list(prefix, after, BigInt(Math.max(least(most, PAGE), 1)))),
    }),
  }
}

interface Kept { key: string, size: number, etag: string, uploaded: Date, httpMetadata?: { contentType?: string } }
interface Listed { objects: Kept[], truncated: boolean, cursor?: string }
export interface R2 {
  head(key: string): Promise<Kept | null>
  get(key: string, o: { range: { offset: number, length: number } }): Promise<(Kept & { arrayBuffer(): Promise<ArrayBuffer> }) | null>
  /** Null if `onlyIf` is not so. */
  put(key: string, value: Uint8Array, o: { httpMetadata: { contentType: string }, onlyIf?: Headers | { etagMatches: string } }): Promise<Kept | null>
  delete(key: string): Promise<void>
  list(o: { prefix?: string, limit: number, startAfter?: string, cursor?: string, include: 'httpMetadata'[] }): Promise<Listed>
}
const info = (o: Kept): BlobsInfo => ({ key: o.key, kind: o.httpMetadata?.contentType || 'application/octet-stream', size: BigInt(o.size), version: o.etag, at: BigInt(o.uploaded.getTime()) })
/** R2 looks and writes in one, so of two that ask at once one is let. A version comes from whoever asks, and `*` is any for R2: what is no etag is the version of none. */
const only_if = (only: BlobsOnly) => only.is === 'Same' ? /^[0-9a-f]+(-[0-9]+)?$/i.test(only.version) ? { etagMatches: only.version } : no({ is: 'Changed' }) : only.is === 'Absent' ? new Headers({ 'if-none-match': '*' }) : undefined

/** Cloudflare's R2. Its numbers for what goes wrong stand at the end of its words. */
export const r2 = (bucket: R2): Ability => checked(text => /\(10058\)$/.test(text) ? { is: 'Busy' } : /\(10020\)$/.test(text) ? { is: 'BadKey' } : null, {
  async head(key) { const o = await bucket.head(key); return o && info(o) },
  async read(key, from, most) {
    // It fails for a piece of no length, and for one that begins at the end or after it, and not always in the same words: then there is nothing to read.
    let why: unknown
    if (most > 0n && from <= BigInt(Number.MAX_SAFE_INTEGER)) try {
      const o = await bucket.get(key, { range: { offset: Number(from), length: Number(most) } })
      return o && { info: info(o), bytes: new Uint8Array(await o.arrayBuffer()) }
    } catch (e) { why = e }
    const o = await bucket.head(key)
    if (o && why && from < BigInt(o.size)) throw why
    return o && { info: info(o), bytes: new Uint8Array() }
  },
  async write(key, kind, only, bytes) {
    const onlyIf = only_if(only), o = await bucket.put(key, bytes, { httpMetadata: { contentType: kind }, ...onlyIf && { onlyIf } })
    return o ? { ...info(o), kind } : no({ is: 'Changed' })
  },
  remove: key => bucket.delete(key),
  async list(prefix, after, most) {
    const items: BlobsInfo[] = []
    // With the kinds in it, it may give fewer at once than there are and were asked for.
    for (let cursor: string | undefined; ;) {
      const page = await bucket.list({ prefix, limit: Number(most) - items.length, include: ['httpMetadata'], ...cursor ? { cursor } : after ? { startAfter: after } : {} })
      items.push(...page.objects.map(info))
      if (!page.truncated || items.length >= Number(most)) return { items, more: page.truncated }
      cursor = page.cursor
    }
  },
})
