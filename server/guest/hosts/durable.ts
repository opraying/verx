// The SQLite of a Durable Object of Cloudflare, with transactions.
//
// It refuses the word `begin` and wants a function that does all of it. `transactionSync` is not for us: its function has to end at once, and one that waits is committed as it
// stands, whatever comes after. `transaction` takes one that waits, so ours stands still from `begin` to `commit`, and the request goes on beside it. Until it is over, the object
// takes no other request and nothing that others wait for. After 30 seconds Cloudflare ends the object, and nothing of the transaction is left:
// `database` in `abilities.ts` ends it long before that.
import type { Cell, Engine, Open, Statement } from './abilities.ts'

export interface Storage {
  sql: { exec(sql: string, ...params: unknown[]): { columnNames: string[], raw(): Iterable<unknown[]> } }
  transaction(f: (tx: { rollback(): void }) => Promise<void>): Promise<void>
}

export function durable(storage: Storage): Engine {
  const run = (s: Statement) => {
    const c = storage.sql.exec(s.sql, ...s.params), rows = [...c.raw()] as Cell[][]
    // What it counts itself as written has the entries of the indexes in it.
    return { columns: c.columnNames, rows, changes: s.rows ? 0 : Number([...storage.sql.exec('select changes()').raw()][0]![0]) }
  }
  return {
    name: 'Durable Object', exact: false, run,
    async begin(): Promise<Open> {
      let begun!: () => void, end!: (keep: boolean) => void
      const there = new Promise<void>(done => { begun = done }), how = new Promise<boolean>(done => { end = done })
      const over = storage.transaction(async tx => { begun(); if (!await how) tx.rollback() })
      // It is looked at in `commit` and `rollback`, which may never come.
      over.catch(() => {})
      await Promise.race([there, over])
      return { run, commit() { end(true); return over }, rollback() { end(false); return over } }
    },
  }
}
