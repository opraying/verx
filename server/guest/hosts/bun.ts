// What only Bun has.
import { Database } from 'bun:sqlite'
import { few } from './host.ts'
import { begins, closed_last, ended_by_signals, type Limits } from './process.ts'
import { connection, type Cell, type Engine } from './abilities.ts'

/** `tables` is run on it once. `listen` closes it when the program is told to end. */
export function sqlite(path: string, tables: string): Engine {
  const db = new Database(path, { create: true, readwrite: true, safeIntegers: true })
  db.exec('pragma foreign_keys = on; pragma busy_timeout = 5000')
  db.exec(tables)
  closed_last(() => db.close())
  return connection('SQLite', ({ sql, params, rows }) => {
    const one = db.query(sql)
    if (!rows) return { columns: [], rows: [], changes: Number(one.run(...params).changes) }
    return { columns: one.columnNames, rows: one.values(...params) as Cell[][], changes: 0 }
  })
}

/** For how many seconds nothing may come on a connection. */
const QUIET = 10

/** Only this machine reaches it: a proxy that does the TLS stands before it, see docs/SERVERS.md. */
export async function listen(port: number, answer: (r: Request) => Promise<Response>, limits: Limits = {}) {
  await begins(answer)
  const some = few(answer, limits), server = Bun.serve({
    port, hostname: '127.0.0.1',
    // Bun cuts a connection on which nothing comes for a while, also one that only waits for its answer. How long an answer may take the limits say; whoever stops in the middle of
    // a body, or asks nothing more, is still cut, and gives its place back. Once all of a body is there Bun counts no more by itself: a POST in e2e/hosts/hosts/ask.mjs watches over that. What is said here holds for the connection,
    // not only for this request.
    fetch: async (r, it) => {
      it.timeout(r, r.body ? Math.min(255, Math.ceil((limits.wait ?? 5000) / 1000) + QUIET) : 0)
      try { return await some.answer(r) } finally { it.timeout(r, QUIET) }
    },
  })
  // It closes the connections that wait for nothing, and the others when they have their answer.
  ended_by_signals(() => Promise.all([server.stop(), some.end()]), limits.drain)
  return server
}
