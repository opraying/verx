// `cached.Cached`: what may be old, and may be gone. In Cloudflare's KV, or in the table that `Cached.Table` has too. The limits are those of data/cached/cached.blood, and so is the SQL
// that of data/cached/table.blood: a program and Node may take turns with one file.
import { Failed } from '../../../hosts/web/ui/src/bytes.ts'
import { answersCachedCached, type CachedCached, type CachedError } from '../../../hosts/web/ui/src/wire.gen.ts'
import { say, together, type Ability, type Engine } from './abilities.ts'

const MOST = 8_388_608, LEAST = 60, KEY = 512, CENTURY = 3_153_600_000
const utf8 = new TextEncoder()
const no = (e: CachedError): never => { throw new Failed<CachedError>(e) }
const good = (key: string) => { if (!key || key === '.' || key === '..' || utf8.encode(key).length > KEY) no({ is: 'BadKey' }) }

/** `busy`: what the words of a failure look like if it is only for now. */
function kept(busy: RegExp, s: { get(key: string): Promise<Uint8Array | null>, put(key: string, seconds: number, bytes: Uint8Array): Promise<unknown>, forget(key: string): Promise<unknown> }): Ability {
  const tried = async <T>(f: () => Promise<T>): Promise<T> => {
    try { return await f() } catch (e) {
      if (e instanceof Failed) throw e
      const text = String((e as Error)?.message ?? e)
      say(text)
      return no(busy.test(text) ? { is: 'Busy' } : { is: 'Other', text })
    }
  }
  const all: CachedCached = {
    get(key) { good(key); return tried(() => s.get(key)) },
    put(key, seconds, bytes) {
      good(key)
      if (seconds < LEAST) no({ is: 'TooShort', least: BigInt(LEAST) })
      if (bytes.length > MOST) no({ is: 'TooLarge', most: BigInt(MOST) })
      return tried(async () => { await s.put(key, seconds > CENTURY ? CENTURY : Number(seconds), bytes) })
    },
    forget(key) { good(key); return tried(async () => { await s.forget(key) }) },
  }
  return { answers: answersCachedCached(all) }
}

export interface KV { get(key: string, as: 'arrayBuffer'): Promise<ArrayBuffer | null>, put(key: string, value: Uint8Array, o: { expirationTtl: number }): Promise<void>, delete(key: string): Promise<void> }
/** Cloudflare's KV. How much there is in all, and what that costs, is up to the account. */
export const kv = (space: KV): Ability => kept(/failed: 429\b/, {
  async get(key) { const there = await space.get(key, 'arrayBuffer'); return there && new Uint8Array(there) },
  put: (key, seconds, bytes) => space.put(key, bytes, { expirationTtl: seconds }),
  forget: key => space.delete(key),
})

/** What `table` needs, to be made by whoever makes the other tables. */
export const TABLE = 'create table if not exists cached (key text primary key not null, until integer not null, size integer not null, bytes blob not null); create index if not exists cached_until on cached (until, size)'
/** How much there may be at once, as `cached.Room`. `now` is in milliseconds, for a test. */
export interface Room { entries?: number, bytes?: number, now?(): number }
/** For Node and Bun. Not in a Durable Object: there it would get into a transaction that is open. */
export function table(engine: Engine, { entries = 10_000, bytes: most = 134_217_728, now = Date.now }: Room = {}): Ability {
  const whole = (n: number) => engine.exact ? BigInt(n) : n, at = () => Math.floor(now() / 1000)
  return kept(/locked|busy/i, {
    async get(key) {
      const { rows: [row] } = await engine.run({ sql: 'select bytes from cached where key = ? and until > ?', params: [key, whole(at())], rows: true })
      return row ? new Uint8Array(row[0] as Uint8Array) : null
    },
    async put(key, seconds, bytes) {
      const size = utf8.encode(key).length + bytes.length, t = at()
      if (size > most) no({ is: 'TooLarge', most: BigInt(most) })
      await together(engine, [
        { sql: 'insert into cached (key, until, size, bytes) values (?, ?, ?, ?) on conflict (key) do update set until = excluded.until, size = excluded.size, bytes = excluded.bytes', params: [key, whole(t + seconds), whole(size), bytes], rows: false },
        { sql: 'delete from cached where key in (select key from cached where until <= ? limit 100)', params: [whole(t)], rows: false },
        { sql: 'delete from cached where rowid in (select rowid from (select rowid, row_number() over w as n, sum(size) over w as total from cached window w as (order by until desc, size desc, rowid desc rows unbounded preceding)) where n > ? or total > ?)', params: [whole(entries), whole(most)], rows: false },
      ])
    },
    async forget(key) { await engine.run({ sql: 'delete from cached where key = ?', params: [key], rows: false }) },
  })
}
