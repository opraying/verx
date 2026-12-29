// Cloudflare's D1. It has no transaction over several questions, only `batch`.
import type { Cell, Engine, Rows, Statement } from './abilities.ts'

interface Bound { raw(o: { columnNames: true }): Promise<unknown[][]>, run(): Promise<Result> }
interface Result { results?: Array<Record<string, unknown>>, meta: { changes: number } }
export interface D1 { prepare(sql: string): { bind(...a: unknown[]): Bound }, batch(all: Bound[]): Promise<Result[]> }

export function d1(db: D1): Engine {
  const bound = (s: Statement) => db.prepare(s.sql).bind(...s.params)
  return {
    name: 'D1', exact: false,
    instead: 'D1 has no transaction that stays open. To change several things as one, use sql.batch(), which is Database.together. What reads first and then decides what to write belongs in the SQLite of a Durable Object',
    async run(s) {
      if (!s.rows) return { columns: [], rows: [], changes: (await bound(s).run()).meta.changes }
      const [columns, ...rows] = await bound(s).raw({ columnNames: true })
      return { columns: (columns ?? []) as string[], rows: rows as Cell[][], changes: 0 }
    },
    // Here D1 gives rows by name: of two columns with the same one, the last is left.
    async batch(all) {
      return (await db.batch(all.map(bound))).map((r): Rows => {
        const rows = r.results ?? [], columns = Object.keys(rows[0] ?? {})
        return { columns, rows: rows.map(x => columns.map(c => x[c] as Cell)), changes: r.meta.changes }
      })
    },
  }
}
