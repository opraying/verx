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
import { requests } from './requests.ts'
import { store } from './store.ts'
import { chance, outwardElsewhere, time } from './answers.ts'
import { answersClipboardClipboard, answersDeviceDevice, answersFilePanelFilePanels, answersFilePanelFiles, answersFormatsFormats, answersFxStoreStore, answersGuestClockTime, answersGuestHttpRequests, answersGuestRandomChance, answersGuestUiPages, answersLocationLocator, answersNoticesNotices, answersOutwardOutward, answersPadsPads, answersPlayingPlayers, answersSoundsMicrophone, answersSoundsSounds, answersSpokenEar, answersSpokenReader } from './wire.gen.ts'

interface Worker { guest: Guest, asks: ReturnType<typeof requests> }
/** As many as a native host has threads for it. What does not fit waits, in order. */
const MOST = 4
let module: WebAssembly.Module, rest: Rest | null = null
/** The folder of the app: at another site than the page if that is somebody else's. */
const here = new URL('.', import.meta.url)
const idle: Worker[] = [], waiting: Array<{ id: number, work: Uint8Array }> = [], busy = new Map<number, { stop(): void }>()

const answers = (asks: Worker['asks']) => [
  ...answersGuestUiPages({ call: () => ({ is: 'Worked', 0: null }) }),
  // Only a page can ask the browser not to throw it away when the disk gets full.
  ...answersFxStoreStore(store(here.origin === location.origin ? here.pathname : here.href, () => self.postMessage({ keeps: true }))),
  ...answersGuestHttpRequests(asks), ...answersGuestRandomChance(chance), ...answersGuestClockTime(time),
  ...answersFilePanelFiles(files()), ...answersClipboardClipboard(clipboardElsewhere()), ...answersFilePanelFilePanels(panelsElsewhere()), ...answersNoticesNotices(noticesElsewhere()), ...answersOutwardOutward(outwardElsewhere()), ...answersLocationLocator(locationElsewhere()), ...answersFormatsFormats(formats),
  ...answersSoundsSounds(soundsElsewhere()), ...answersSoundsMicrophone(microphone()), ...answersPlayingPlayers(playersElsewhere()), ...answersPadsPads(padsElsewhere()), ...answersSpokenReader(readerElsewhere()), ...answersSpokenEar(earElsewhere()),
  ...answersDeviceDevice({ power: () => ({ battery: null, saving: false, heat: 'Usual' }), network: () => ({ way: 'Other', metered: false, works: navigator.onLine }), about: () => ({ maker: '', model: '', system: navigator.userAgent, version: '' }) }),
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

self.onmessage = (e: MessageEvent<{ module: WebAssembly.Module, url: string, goal: string, reads: string } | { part: number, of: WebAssembly.Module } | { bring: string, priority: 'high' | 'low' } | { id: number, work: Uint8Array } | { stop: number }>) => {
  const m = e.data
  if ('module' in m) { module = m.module; prefer(m.reads); rest = Rest.of(module, m.url, m.goal); if (rest) rest.asks = part => self.postMessage({ wants: part }); return }
  if ('bring' in m) { brought(m.bring, m.priority).catch(() => null).then(of => self.postMessage({ brought: m.bring, of })); return }
  if ('part' in m) { rest?.parts[m.part]!.has(m.of); return }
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
