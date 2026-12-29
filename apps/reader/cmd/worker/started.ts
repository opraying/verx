// What Node and Bun have in common before they listen.
import { say } from '../../../../server/guest/hosts/abilities.ts'

/** The Wasm, the port and the file with what was heard. Ends the program if it cannot listen there. */
export function started() {
  const { READER_PORT: port = '8080', READER_DB: db } = process.env
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) { say(`READER_PORT is a number from 1 to 65535, not ${JSON.stringify(port)}`); process.exit(1) }
  if (!db) say('READER_DB names no file: what was heard is only in memory, and gone when this ends')
  // `verx pack` puts the Wasm beside this.
  return { wasm: process.argv[2] ?? new URL('./app.wasm', import.meta.url), port: Number(port), db: db || ':memory:' }
}
