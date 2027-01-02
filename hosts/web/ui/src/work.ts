// The work of an app, on another thread: in guests of their own, so that one piece may wait for an answer while others go on.
import { Anew, Guest } from './guest.ts'
import { brought, Rest } from './rest.ts'
import { formats } from './formats.ts'
import { prefer } from './languages.ts'
import { locationElsewhere } from './location.ts'
import { microphone, playersElsewhere, soundsElsewhere } from './sounds.ts'
import { padsElsewhere } from './pads.ts'
import { earElsewhere, readerElsewhere } from './spoken.ts'
import { clipboardElsewhere, files, panelsElsewhere } from './given.ts'
import { noticesElsewhere } from './notices.ts'
import type { Scouted, Who } from './scout.ts'
import { requests, requestsElsewhere } from './requests.ts'
import { store, storeElsewhere } from './store.ts'
import { folderOf } from './marks.ts'
import { chance, device, outwardElsewhere, photosElsewhere, time } from './answers.ts'
import { answersClipboardClipboard, answersDeviceDevice, answersFilePanelFilePanels, answersFilePanelFiles, answersFormatsFormats, answersFxStoreStore, answersGuestClockTime, answersGuestHttpRequests, answersGuestRandomChance, answersGuestUiPages, answersLocationLocator, answersNoticesNotices, answersOutwardOutward, answersPadsPads, answersPhotoPanelPhotoPanels, answersPlayingPlayers, answersSoundsMicrophone, answersSoundsSounds, answersSpokenEar, answersSpokenReader } from './wire.gen.ts'

/** Where what a guest says before it is done goes: to the page, for the work it does now. */
interface Says { to: (msg: Uint8Array) => Promise<boolean> }
interface Worker { guest: Guest, asks: ReturnType<typeof requests>, says: Says }
/** As many as a native host has threads for it, and as many of those that last. What does not fit waits, in order. */
const MOST = 4
/** Work that lasts, in a browser where Wasm cannot stand still: after so many answers, or bytes of them, it begins anew from what the app has. Ten times as many if it said nothing yet, for then it
 *  may not have come to it. */
const MOST_HEARD = 1000, MOST_HEARD_BYTES = 1 << 22
/** What must not be asked twice is told all of it again for much longer, for the user loses the answer. Then it is over: by so many answers each new word takes 10 ms and more. */
const MOST_ONCE = 10_000
interface Lane { going: number, waiting: Array<{ id: number, work: Uint8Array, once?: boolean }> }
const usual: Lane = { going: 0, waiting: [] }, lasting: Lane = { going: 0, waiting: [] }
let module: WebAssembly.Module, rest: Rest | null = null
/** The folder of the app: at another site than the page if that is somebody else's. */
const { files: here } = folderOf(import.meta.url)
const idle: Worker[] = [], busy = new Map<number, { stop(): void }>()
/** Who waits for the page to have what they said, by the number of their work. */
const said = new Map<number, (has: boolean) => void>()
function heard(id: number, has: boolean) { const done = said.get(id); said.delete(id); done?.(has) }

const answers = (asks: Worker['asks'], says: Says) => [
  ...answersGuestUiPages({ call: () => ({ is: 'Worked', 0: null }), say: msg => says.to(msg) }),
  // Only a page can ask the browser not to throw it away when the disk gets full.
  ...answersFxStoreStore(store(here.origin === location.origin ? here.pathname : here.href, () => self.postMessage({ keeps: true }))),
  ...answersGuestHttpRequests(asks), ...answersGuestRandomChance(chance), ...answersGuestClockTime(time),
  ...answersFilePanelFiles(files()), ...answersClipboardClipboard(clipboardElsewhere()), ...answersFilePanelFilePanels(panelsElsewhere()), ...answersPhotoPanelPhotoPanels(photosElsewhere()), ...answersNoticesNotices(noticesElsewhere()), ...answersOutwardOutward(outwardElsewhere()), ...answersLocationLocator(locationElsewhere()), ...answersFormatsFormats(formats),
  ...answersSoundsSounds(soundsElsewhere()), ...answersSoundsMicrophone(microphone()), ...answersPlayingPlayers(playersElsewhere()), ...answersPadsPads(padsElsewhere()), ...answersSpokenReader(readerElsewhere()), ...answersSpokenEar(earElsewhere()),
  ...answersDeviceDevice(device),
]

async function start(): Promise<Worker> {
  const asks = requests(), says: Says = { to: async () => false }
  return { guest: await Guest.start(module, rest, answers(asks, says), true), asks, says }
}

async function perform(id: number, work: Uint8Array, lane: Lane, once = false) {
  lane.going++
  let stopped = false, told = false, asks: Worker['asks'] | undefined
  const stop = new Promise<never>((_, not) => busy.set(id, { stop: () => { stopped = true; heard(id, false); asks?.end(); not(new Error('stopped')) } }))
  stop.catch(() => {})
  try {
    const w = idle.pop() ?? await start()
    asks = w.asks
    if (stopped) { idle.push(w); return }
    w.says.to = msg => stopped ? Promise.resolve(false) : new Promise(done => { said.set(id, has => { told ||= has; done(has) }); self.postMessage({ id, said: msg }) })
    const answer = await Promise.race([w.guest.work(work, once ? (n, size) => n >= MOST_ONCE || size >= MOST_HEARD_BYTES : lane === lasting ? (n, size) => Math.max(n / MOST_HEARD, size / MOST_HEARD_BYTES) >= (told ? 1 : 10) : undefined), stop])
    // What it left open is closed.
    asks.end()
    idle.push(w)
    self.postMessage({ id, answer })
  } catch (e) {
    // It is not used again, and the next piece of work gets a new one.
    asks?.end()
    if (!stopped) self.postMessage(e instanceof Anew ? { id, again: true } : { id, failed: String(e) })
  } finally { busy.delete(id); lane.going--; next() }
}
function next() { for (const lane of [usual, lasting]) while (lane.going < MOST && lane.waiting.length) { const { id, work, once } = lane.waiting.shift()!; void perform(id, work, lane, once) } }

/** The guests that begin for the page and go there: `scout.ts`. */
const scouts: Partial<Record<Who, { rest: Rest | null, guest: Promise<Guest> }>> = {}
let turn: Promise<unknown> = Promise.resolve(), kitRest: Rest | null = null
function scout(origin: number) {
  // The clock of the page began at another time than that of this thread, and it is the page's that the app goes on with.
  const by = (performance.timeOrigin - origin) * 1000
  const own = [...answersGuestUiPages({ call: () => ({ is: 'Worked', 0: null }), say: () => false }), ...answersGuestRandomChance(chance), ...answersFormatsFormats(formats), ...answersFxStoreStore(storeElsewhere()), ...answersGuestHttpRequests(requestsElsewhere()), ...answersDeviceDevice(device),
    ...answersGuestClockTime({ ...time, now: () => BigInt(Math.round(performance.now() * 1000 + by)) * 1000n, sleep: () => { throw new Error('it takes time') } })]
  // What only the page can answer ends it here, and the page does it all itself.
  scouts.app = { rest, guest: Guest.start(module, rest, own, true, true) }
  scouts.app.guest.catch(() => {})
}
function scoutKit(kit: WebAssembly.Module, url: string) {
  kitRest = Rest.of(kit, url, '')
  if (kitRest) kitRest.asks = part => self.postMessage({ wants: part, kit: true })
  scouts.kit = { rest: kitRest, guest: Guest.start(kit, kitRest, [], true) }
  scouts.kit.guest.catch(() => {})
}
async function ask(n: number, who: Who, bytes: Uint8Array | null) {
  const say = (m: Scouted, all: Transferable[] = []) => self.postMessage(m, { transfer: all })
  try {
    const { rest, guest } = scouts[who]!, g = await guest
    if (bytes) { const answer = await g.rawWaiting(bytes); say({ scouted: n, answer }, [answer.buffer]); return }
    const left = g.leave(rest?.parts.flatMap((p, i) => p.module ? [i] : []) ?? [])
    say({ scouted: n, left }, [left.memory.buffer])
    delete scouts[who]
  } catch (e) { say({ scouted: n, failed: e instanceof Error ? e.message : String(e) }) }
}

self.onmessage = (e: MessageEvent<{ origin: number } | { kit: WebAssembly.Module, url: string } | { scout: number, who: Who, bytes: Uint8Array | null } | { module: WebAssembly.Module, url: string, goal: string, reads: string } | { part: number, of: WebAssembly.Module, kit?: boolean } | { bring: string, priority: 'high' | 'low' } | { id: number, work: Uint8Array, lasts: boolean, once?: boolean } | { stop: number } | { heard: number }>) => {
  const m = e.data
  if ('module' in m) { module = m.module; prefer(m.reads); rest = Rest.of(module, m.url, m.goal); if (rest) rest.asks = part => self.postMessage({ wants: part }); return }
  if ('bring' in m) { brought(m.bring, m.priority).catch(() => null).then(of => self.postMessage({ brought: m.bring, of })); return }
  if ('origin' in m) { scout(m.origin); return }
  // A part says it too, of which half it is.
  if ('url' in m) { scoutKit(m.kit, m.url); return }
  if ('scout' in m) { turn = turn.then(() => ask(m.scout, m.who, m.bytes)); return }
  if ('part' in m) { (m.kit ? kitRest : rest)?.parts[m.part]!.has(m.of); return }
  if ('stop' in m) {
    for (const { waiting } of [usual, lasting]) { const at = waiting.findIndex(w => w.id === m.stop); if (at >= 0) { waiting.splice(at, 1); return } }
    busy.get(m.stop)?.stop()
    return
  }
  if ('heard' in m) { heard(m.heard, true); return }
  (m.lasts ? lasting : usual).waiting.push(m)
  next()
}
// All of this was read: thread.ts.
self.postMessage({ ready: true })
