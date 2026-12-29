// What only Node has.
import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { DatabaseSync } from 'node:sqlite'
import type { Socket } from 'node:net'
import { few } from './host.ts'
import { begins, closed_last, ended_by_signals, type Limits } from './process.ts'
import { connection, type Cell, type Engine } from './abilities.ts'

/** `tables` is run on it once. `listen` closes it when the program is told to end. */
export function sqlite(path: string, tables: string): Engine {
  const db = new DatabaseSync(path)
  db.exec('pragma foreign_keys = on; pragma busy_timeout = 5000')
  db.exec(tables)
  closed_last(() => db.close())
  return connection('SQLite', ({ sql, params, rows }) => {
    const one = db.prepare(sql), columns = one.columns().map(c => c.name)
    one.setReadBigInts(true)
    if (!rows) return { columns, rows: [], changes: Number(one.run(...params).changes) }
    one.setReturnArrays(true)
    return { columns, rows: one.all(...params) as unknown as Cell[][], changes: 0 }
  })
}

/** Only this machine reaches it: a proxy that does the TLS stands before it, see docs/SERVERS.md. */
export async function listen(port: number, answer: (r: Request) => Promise<Response>, limits: Limits = {}) {
  await begins(answer)
  const some = few(answer, limits)
  // How many requests each connection waits for. Node counts one that has not sent anything yet as busy, and would wait for it.
  const busy = new Map<Socket, number>()
  let ending = false
  const server = createServer(async (q, s) => {
    const on = q.socket
    busy.set(on, (busy.get(on) ?? 0) + 1)
    s.once('close', () => {
      const n = busy.get(on)
      if (n === undefined) return
      busy.set(on, n - 1)
      if (ending && n === 1) on.destroySoon()
    })
    try {
      const headers = new Headers()
      for (let i = 0; i < q.rawHeaders.length; i += 2) headers.append(q.rawHeaders[i]!, q.rawHeaders[i + 1]!)
      const body = q.method === 'GET' || q.method === 'HEAD' ? null : Readable.toWeb(q)
      const said = await some.answer(new Request(new URL(q.url!, 'http://' + (q.headers.host ?? 'localhost')), { method: q.method!, headers, body: body as never, duplex: 'half' } as RequestInit))
      const bytes = new Uint8Array(await said.arrayBuffer())
      // Or it was answered before all of it was there: the rest is not wanted.
      if (ending || !q.complete) s.setHeader('connection', 'close')
      s.writeHead(said.status, [...said.headers].flat())
      s.end(bytes)
    } catch { s.writeHead(400).end() }
  })
  server.on('connection', on => { busy.set(on, 0); on.once('close', () => busy.delete(on)) })
  ended_by_signals(() => {
    ending = true
    const all = new Promise<void>(done => server.close(() => done()))
    for (const [on, n] of busy) if (!n) on.destroySoon()
    return Promise.all([all, some.end()])
  }, limits.drain)
  return server.listen(port, '127.0.0.1')
}
