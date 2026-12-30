// The work of an app, on another thread: in guests of their own, so that one piece may wait for an answer while others go on.
import { Guest } from './guest.ts'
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
import { chance, device, outwardElsewhere, photoPanels, time } from './answers.ts'
import { answersClipboardClipboard, answersDeviceDevice, answersFilePanelFilePanels, answersFilePanelFiles, answersFormatsFormats, answersFxStoreStore, answersGuestClockTime, answersGuestHttpRequests, answersGuestRandomChance, answersGuestUiPages, answersLocationLocator, answersNoticesNotices, answersOutwardOutward, answersPadsPads, answersPhotoPanelPhotoPanels, answersPlayingPlayers, answersSoundsMicrophone, answersSoundsSounds, answersSpokenEar, answersSpokenReader } from './wire.gen.ts'

interface Worker { guest: Guest, asks: ReturnType<typeof requests> }
/** As many as a native host has threads for it. What does not fit waits, in order. */
const MOST = 4
let module: WebAssembly.Module, rest: Rest | null = null
/** The folder of the app: at another site than the page if that is somebody else's. */
const { files: here } = folderOf(import.meta.url)
const idle: Worker[] = [], waiting: Array<{ id: number, work: Uint8Array }> = [], busy = new Map<number, { stop(): void }>()

const answers = (asks: Worker['asks']) => [
  ...answersGuestUiPages({ call: () => ({ is: 'Worked', 0: null }) }),
  // Only a page can ask the browser not to throw it away when the disk gets full.
  ...answersFxStoreStore(store(here.origin === location.origin ? here.pathname : here.href, () => self.postMessage({ keeps: true }))),
  ...answersGuestHttpRequests(asks), ...answersGuestRandomChance(chance), ...answersGuestClockTime(time),
  ...answersFilePanelFiles(files()), ...answersClipboardClipboard(clipboardElsewhere()), ...answersFilePanelFilePanels(panelsElsewhere()), ...answersPhotoPanelPhotoPanels(photoPanels()), ...answersNoticesNotices(noticesElsewhere()), ...answersOutwardOutward(outwardElsewhere()), ...answersLocationLocator(locationElsewhere()), ...answersFormatsFormats(formats),
  ...answersSoundsSounds(soundsElsewhere()), ...answersSoundsMicrophone(microphone()), ...answersPlayingPlayers(playersElsewhere()), ...answersPadsPads(padsElsewhere()), ...answersSpokenReader(readerElsewhere()), ...answersSpokenEar(earElsewhere()),
  ...answersDeviceDevice(device),
]

async function start(): Promise<Worker> {
  const asks = requests()
  return { guest: await Guest.start(module, rest, answers(asks), true), asks }
}

async function perform(id: number, work: Uint8Array) {
  let stopped = false, asks: Worker['asks'] | undefined
  const stop = new Promise<never>((_, not) => busy.set(id, { stop: () => { stopped = true; asks?.end(); not(new Error('stopped')) } }))
  stop.catch(() => {})
  try {
    const w = idle.pop() ?? await start()
    asks = w.asks
    if (stopped) { idle.push(w); return }
    const answer = await Promise.race([w.guest.work(work), stop])
    // What it left open is closed.
    asks.end()
    idle.push(w)
    self.postMessage({ id, answer })
  } catch (e) {
    // It is not used again, and the next piece of work gets a new one.
    asks?.end()
    if (!stopped) self.postMessage({ id, failed: String(e) })
  } finally { busy.delete(id); next() }
}
function next() { while (busy.size < MOST && waiting.length) { const { id, work } = waiting.shift()!; void perform(id, work) } }

/** The guests that begin for the page and go there: `scout.ts`. */
let scouts: Record<Who, { rest: Rest | null, guest: Promise<Guest> }> | null = null, turn: Promise<unknown> = Promise.resolve(), kitRest: Rest | null = null
function scout(kit: WebAssembly.Module, url: string, origin: number) {
  // The clock of the page began at another time than that of this thread, and it is the page's that the app goes on with.
  const by = (performance.timeOrigin - origin) * 1000
  kitRest = Rest.of(kit, url, '')
  if (kitRest) kitRest.asks = part => self.postMessage({ wants: part, kit: true })
  const own = [...answersGuestUiPages({ call: () => ({ is: 'Worked', 0: null }) }), ...answersGuestRandomChance(chance), ...answersFormatsFormats(formats), ...answersFxStoreStore(storeElsewhere()), ...answersGuestHttpRequests(requestsElsewhere()), ...answersDeviceDevice(device),
    ...answersGuestClockTime({ ...time, now: () => BigInt(Math.round(performance.now() * 1000 + by)) * 1000n, sleep: () => { throw new Error('it takes time') } })]
  // What only the page can answer ends it here, and the page does it all itself.
  scouts = { app: { rest, guest: Guest.start(module, rest, own, true, true) }, kit: { rest: kitRest, guest: Guest.start(kit, kitRest, [], true) } }
  for (const s of Object.values(scouts)) s.guest.catch(() => {})
}
async function ask(n: number, who: Who, bytes: Uint8Array | null) {
  const say = (m: Scouted, all: Transferable[] = []) => self.postMessage(m, { transfer: all })
  try {
    const { rest, guest } = scouts![who], g = await guest
    if (bytes) { const answer = await g.rawWaiting(bytes); say({ scouted: n, answer }, [answer.buffer]); return }
    const left = g.leave(rest?.parts.flatMap((p, i) => p.module ? [i] : []) ?? [])
    say({ scouted: n, left }, [left.memory.buffer])
    delete (scouts as Partial<typeof scouts>)![who]
  } catch (e) { say({ scouted: n, failed: e instanceof Error ? e.message : String(e) }) }
}

self.onmessage = (e: MessageEvent<{ kit: WebAssembly.Module, url: string, origin: number } | { scout: number, who: Who, bytes: Uint8Array | null } | { module: WebAssembly.Module, url: string, goal: string, reads: string } | { part: number, of: WebAssembly.Module, kit?: boolean } | { bring: string, priority: 'high' | 'low' } | { id: number, work: Uint8Array } | { stop: number }>) => {
  const m = e.data
  if ('module' in m) { module = m.module; prefer(m.reads); rest = Rest.of(module, m.url, m.goal); if (rest) rest.asks = part => self.postMessage({ wants: part }); return }
  if ('bring' in m) { brought(m.bring, m.priority).catch(() => null).then(of => self.postMessage({ brought: m.bring, of })); return }
  if ('origin' in m) { scout(m.kit, m.url, m.origin); return }
  if ('scout' in m) { turn = turn.then(() => ask(m.scout, m.who, m.bytes)); return }
  if ('part' in m) { (m.kit ? kitRest : rest)?.parts[m.part]!.has(m.of); return }
  if ('stop' in m) {
    const at = waiting.findIndex(w => w.id === m.stop)
    if (at >= 0) waiting.splice(at, 1); else busy.get(m.stop)?.stop()
    return
  }
  waiting.push(m)
  next()
}
// All of this was read: thread.ts.
self.postMessage({ ready: true })
