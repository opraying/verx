// The abilities that a request may get. Each is made anew for each request.
import { Failed, type Answers } from '../../../hosts/web/ui/src/bytes.ts'
import { answersDatabaseDatabase, answersGuestClockTime, answersGuestEnvBound, answersGuestRandomChance, type SqlBatchOut, type SqlError, type SqlVal } from '../../../hosts/web/ui/src/wire.gen.ts'

/** `end` is called when the request is over, also if it went wrong. */
export interface Ability { answers: Answers[], end?(): void | Promise<void> }

const hidden = new Set<string>()
/** For a log. It has no value of a secret in it, wherever the text comes from: a database, for one, repeats what it was asked. */
export function say(text: string) {
  for (const h of [...hidden].sort((a, b) => b.length - a.length)) text = text.replaceAll(h, '***')
  console.error(text)
}

export type Cell = null | number | bigint | string | Uint8Array | ArrayBuffer | number[]
export type Param = null | number | bigint | string | Uint8Array
export interface Rows { columns: string[], rows: Cell[][], changes: number }
/** `rows`: whether they are asked for. If not, `changes` is. */
export interface Statement { sql: string, params: Param[], rows: boolean }
/** A transaction that is open. It is over with one of the last two, unless `commit` fails: then it is still there to be rolled back. */
export interface Open { run(s: Statement): Rows | Promise<Rows>, commit(): void | Promise<void>, rollback(): void | Promise<void> }
/** What keeps the data. It has `begin`, or `batch`, or both. */
export interface Engine {
  name: string
  /** Whether whole numbers come and go as `bigint`. If not, one above 2^53 may not be what was stored, so it fails. */
  exact: boolean
  run(s: Statement): Rows | Promise<Rows>
  begin?(): Open | Promise<Open>
  /** All or none. */
  batch?(all: Statement[]): Promise<Rows[]>
  /** What to do instead where there is no `begin`. */
  instead?: string
}

/** All or none, whichever way the engine has for it. */
export async function together(engine: Engine, all: Statement[]): Promise<Rows[]> {
  if (engine.batch) return engine.batch(all)
  if (!engine.begin) throw new Error(`${engine.name} cannot do several things as one`)
  const tx = await engine.begin()
  try {
    const said: Rows[] = []
    for (const s of all) said.push(await tx.run(s))
    await tx.commit()
    return said
  } catch (e) { await undo(tx); throw e }
}
const undo = async (tx: Open) => { try { await tx.rollback() } catch (e) { say(String(e)) } }

/**
 * `database.Database`. A transaction that is open for longer than `limit` milliseconds is rolled back: all others wait for it, and Cloudflare would end the object after 30 seconds,
 * without a word to the app.
 */
export function database(engine: Engine, limit = 3000): Ability {
  let why = '', last = 0n, late = 0n, open: { id: bigint, tx: Open, timer: ReturnType<typeof setTimeout> } | null = null
  const LATE = `a transaction was open for more than ${limit} ms and is rolled back: nothing in it may wait for the network`
  const fails = (is: Exclude<SqlError['is'], 'Syntax' | 'MigrationMismatch'>, text: string): never => { why = text; throw new Failed<SqlError>({ is }) }
  const wrong = (e: unknown): never => {
    if (e instanceof Failed) throw e
    const text = String((e as Error)?.message ?? e)
    say(text)
    return fails(/UNIQUE/i.test(text) ? 'UniqueViolation' : /FOREIGN KEY/i.test(text) ? 'ForeignKeyViolation' : /constraint/i.test(text) ? 'Constraint' : /locked|busy/i.test(text) ? 'Busy' : 'Internal', text)
  }
  const sent = (x: SqlVal): Param => {
    switch (x.is) {
      case 'Null': return null
      case 'Bool': return engine.exact ? BigInt(x[0]) : Number(x[0])
      case 'Int': return engine.exact ? x[0] : Number.isSafeInteger(Number(x[0])) ? Number(x[0]) : fails('Usage', `${engine.name} takes no whole number above 2^53: keep it as text`)
      case 'Ext': return fails('Usage', 'a value of another kind of database')
      default: return x[0]
    }
  }
  const got = (x: Cell): SqlVal => {
    if (x === null) return { is: 'Null' }
    if (typeof x === 'string') return { is: 'Text', 0: x }
    if (typeof x === 'bigint') return { is: 'Int', 0: x }
    if (typeof x !== 'number') return { is: 'Bytes', 0: new Uint8Array(x) }
    if (engine.exact || !Number.isInteger(x)) return { is: 'Real', 0: x }
    return Number.isSafeInteger(x) ? { is: 'Int', 0: BigInt(x) } : fails('Decode', `${engine.name} gives whole numbers above 2^53 as something near them: keep it as text`)
  }
  const out = (kind: string, r: Rows): SqlBatchOut => kind === 'Exec' ? { is: 'Exec', changes: BigInt(r.changes) } : { is: 'Rows', rows: { columns: r.columns, items: r.rows.map(vals => ({ vals: vals.map(got) })) } }
  const none = () => fails('Usage', engine.instead ?? `${engine.name} has no transactions`)
  const mine = (id: bigint) => open?.id === id ? open.tx : id === late ? fails('Timeout', LATE) : fails('Transaction', 'this transaction is over')
  const close = () => { clearTimeout(open?.timer); open = null }
  return {
    answers: answersDatabaseDatabase({
      dialect: () => 'Sqlite',
      async run(tx, kind, sql, params) {
        // The same as with SQLite in a program: who has a transaction and asks past it waits for himself.
        if (tx.is === 'Auto' && open) return fails('Busy', 'there is a transaction, and this is asked outside of it')
        try { const s = { sql, params: params.map(sent), rows: kind !== 'Exec' }; return out(kind, await (tx.is === 'In' ? mine(tx[0]) : engine).run(s)) } catch (e) { return wrong(e) }
      },
      async together(ops) {
        if (open) return fails('Busy', 'there is a transaction, and this is asked outside of it')
        try {
          const all = ops.map(o => ({ sql: o.sql, params: o.params.map(sent), rows: o.kind !== 'Exec' }))
          if (!all.length) return []
          return (await together(engine, all)).map((r, i) => out(ops[i]!.kind, r))
        } catch (e) { return wrong(e) }
      },
      exec_script: () => fails('Usage', 'the tables are made by whoever runs this, not by a request'),
      async begin() {
        if (!engine.begin) return none()
        if (open) return fails('Busy', 'there is a transaction already')
        try {
          const tx = await engine.begin(), id = ++last
          open = { id, tx, timer: setTimeout(() => { late = id; open = null; say(LATE); void undo(tx) }, limit) }
          return id
        } catch (e) { return wrong(e) }
      },
      async commit(id) {
        const tx = mine(id)
        clearTimeout(open!.timer)
        try { await tx.commit(); open = null } catch (e) { wrong(e) }
      },
      async rollback(id) {
        if (id === late) return
        const tx = mine(id)
        close()
        try { await tx.rollback() } catch (e) { wrong(e) }
      },
      about: () => ({ engine: engine.name, version: '', can: [], added: [] }),
      why: () => why,
    }),
    async end() { if (open) { const { tx } = open; close(); say('a request ended with its transaction open: it is rolled back'); await undo(tx) } },
  }
}

/** Lets `n` in at once. The others wait in a row, and who waited for `wait` milliseconds gets false. After `shut` all of them do, at once, and whoever comes later. */
export function door(n: number, wait: number) {
  let free = n, over = false
  const waiting = new Set<(may: boolean) => void>()
  return {
    take: () => over ? false : free > 0 ? (free--, true) : new Promise<boolean>(done => {
      const go = (may: boolean) => { clearTimeout(late); waiting.delete(go); done(may) }
      const late = setTimeout(() => go(false), wait)
      waiting.add(go)
    }),
    give() { const [next] = waiting; if (next) next(true); else free++ },
    shut() { over = true; for (const go of [...waiting]) go(false) },
  }
}

/** For one connection that answers at once, in Node and Bun: while a request has a transaction, the others wait, for they would be in it. */
export function connection(name: string, run: (s: Statement) => Rows, wait = 5000): Engine {
  const one = door(1, wait), give = one.give
  const take = async () => { if (!await one.take()) throw new Error('the database is busy') }
  const say = (sql: string) => { run({ sql, params: [], rows: false }) }
  return {
    name, exact: true,
    async run(s) { await take(); try { return run(s) } finally { give() } },
    async begin() {
      await take()
      try { say('begin immediate') } catch (e) { give(); throw e }
      return { run, commit() { say('commit'); give() }, rollback() { try { say('rollback') } finally { give() } } }
    },
  }
}

/** `std.sys.Random`, by `guest_random`. */
export const random = (): Ability => ({ answers: answersGuestRandomChance({ bytes: n => n > 65536n ? null : crypto.getRandomValues(new Uint8Array(Number(n))) }) })

/** `std.sys.Clock`, by `guest_clock`. */
export const clock = (): Ability => ({
  answers: answersGuestClockTime({
    now: () => BigInt(Math.round(performance.now() * 1e6)),
    wall: () => BigInt(Date.now()) * 1_000_000n,
    zone: at => BigInt(new Date(Number(at / 1_000_000n)).getTimezoneOffset() * -60),
    // A timer takes no more than 2^31 ms.
    async sleep(ns) { for (let ms = Number(ns) / 1e6; ms > 0; ms -= 2 ** 31 - 1) await new Promise(done => setTimeout(done, Math.min(ms, 2 ** 31 - 1))) },
  }),
})

/** `std.sys.Env`, by `guest_env`: what `from` has under these names. A request that asks for another gets nothing. The value of a secret is in no log of ours. */
export function environment(from: Record<string, unknown>, settings: string[], secrets: string[]): Ability {
  const has = new Map<string, string>()
  for (const name of [...settings, ...secrets]) { const v = from[name]; if (typeof v === 'string') { has.set(name, v); if (v && secrets.includes(name)) hidden.add(v) } }
  return { answers: answersGuestEnvBound({ value: name => has.get(name) ?? null }) }
}
