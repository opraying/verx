// What Node and Bun have in common: the program ends when it is told to, and nothing is lost by that.
import { say } from './abilities.ts'
import { complete, type Few } from './host.ts'

/** `drain`: for how many milliseconds those that are being answered may still take when the program is told to end, as `drain_ms` in server/serving. */
export interface Limits extends Few { drain?: number }

const servers: { stop(): Promise<unknown>, drain: number }[] = [], bases: (() => void)[] = []

/** Ends the program if the entry does not give the Wasm all that it asks for. */
export async function begins(answer: (r: Request) => Promise<Response>) {
  try { await complete(answer) } catch (e) { say((e as Error).message); process.exit(1) }
}

/** Closed when the servers are, and not before: a request may be writing to it. */
export const closed_last = (close: () => void) => { bases.push(close) }

/** From now on SIGTERM and SIGINT end the program by `stop`, which takes nothing new and is over when nothing is left to do. A second signal ends it on the spot. */
export function ended_by_signals(stop: () => Promise<unknown>, drain = 5000) {
  servers.push({ stop, drain })
  if (servers.length > 1) return
  let told = false
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]] as const) process.on(signal, () => {
    if (told) process.exit(code)
    told = true
    void end()
  })
}

async function end() {
  let code = 0
  const failed = (e: unknown) => { code = 1; say(String((e as Error)?.stack ?? e)) }
  await Promise.all(servers.map(async ({ stop, drain }) => {
    const late = new Promise<boolean>(done => setTimeout(done, drain, true))
    try { if (await Promise.race([stop(), late]) === true) say(`not all was done after ${drain} ms: the program ends without the rest`) } catch (e) { failed(e) }
  }))
  // A transaction that is still open is rolled back by this. From here to the exit nothing else gets its turn.
  for (const close of bases) try { close() } catch (e) { failed(e) }
  process.exit(code)
}
