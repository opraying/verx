// What a page answers by itself. What takes time is answered in work.ts.
import type { Assets } from './assets.ts'
import { Failed, type Answers } from './bytes.ts'
import { safeUrl } from './element.ts'
import { active, clipboard, filesAtOnce, panels, type Turn } from './given.ts'
import { photos } from './photos.ts'
import { notices } from './notices.ts'
import { formats } from './formats.ts'
import { location } from './location.ts'
import { microphone, players, sounds } from './sounds.ts'
import { pads } from './pads.ts'
import { ear, reader } from './spoken.ts'
import { requestsElsewhere } from './requests.ts'
import { storeElsewhere } from './store.ts'
import { answersClipboardClipboard, answersDeviceDevice, answersFilePanelFilePanels, answersFilePanelFiles, answersFormatsFormats, answersFxStoreStore, answersGuestClockTime, answersGuestHttpRequests, answersGuestRandomChance, answersGuestUiPages, answersLocationLocator, answersNoticesNotices, answersOutwardOutward, answersPadsPads, answersPhotoPanelPhotoPanels, answersPlayingPlayers, answersSoundsMicrophone, answersSoundsSounds, answersSpokenEar, answersSpokenReader, type DeviceDevice, type GuestClockTime, type GuestRandomChance, type OutwardHanded, type OutwardOutward, type PhotoPanelPhotoPanels, type TroubleTrouble } from './wire.gen.ts'

/** No more at once, here and in guest/random. */
const MOST_BYTES = 65536n
export const chance: GuestRandomChance = { bytes: n => n > MOST_BYTES ? null : crypto.getRandomValues(new Uint8Array(Number(n))) }

/** For the page and for work. Everything is in nanoseconds. Only work can sleep: on the thread of the page it is refused, as all that takes time. */
export const time: GuestClockTime = {
  now: () => BigInt(Math.round(performance.now() * 1000)) * 1000n,
  wall: () => BigInt(Date.now()) * 1_000_000n,
  zone: at => { const by = new Date(Number(at / 1_000_000n)).getTimezoneOffset(); return Number.isNaN(by) ? null : BigInt(by * -60) },
  sleep: ns => new Promise(done => setTimeout(done, Number(ns / 1_000_000n))),
}

export const device: DeviceDevice = {
  power: () => ({ battery: null, saving: false, heat: 'Usual' }),
  network: () => ({ way: 'Other', metered: false, works: navigator.onLine }),
  about: () => ({ maker: '', model: '', system: navigator.userAgent, version: '' }),
}

/** Browsers share nothing of a kind they do not know. */
const kindOf = (name: string) => ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', html: 'text/html' })[name.slice(name.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream'

const locks = new Map<bigint, Promise<WakeLockSentinel>>()
let last = 0n
/** What was shared last. */
let given: { number: bigint, answer: OutwardHanded } | null = null
const no = (kind: TroubleTrouble['kind'], why: string) => new Failed<TroubleTrouble>({ kind, why })
const outward = (turn: Turn): OutwardOutward => ({
  open(address) {
    const to = safeUrl(address)
    if (!to || !/^(https?|mailto|tel):/i.test(to)) return false
    if (!active()) { console.warn('an address can only be opened when the user presses something, chooses from a menu or types a shortcut'); return false }
    window.open(to, '_blank', 'noopener')
    return true
  },
  show: () => false,
  share(what) {
    if (!navigator.share) throw no('Missing', 'This browser has no menu for sharing')
    // The browser gives a page the bytes of a file, never where it is.
    if (what.files.length) throw no('Missing', 'A page can only share files that it made')
    const files = what.made.map(m => new File([new Uint8Array(m.bytes)], m.name, { type: kindOf(m.name) }))
    const data: ShareData = { ...what.title && { title: what.title }, ...what.text && { text: what.text }, ...what.address && { url: what.address }, ...files.length && { files } }
    if (!what.text && !what.address && !files.length) throw no('Failed', 'There is nothing to share')
    if (navigator.canShare && !navigator.canShare(data)) throw no('Missing', 'This browser does not share that')
    const now: NonNullable<typeof given> = { number: ++last, answer: { is: 'Waiting' } }
    given = now
    navigator.share(data).then(
      () => { now.answer = { is: 'Taken', 0: '' }; turn.ring('outward.shared') },
      (e: unknown) => { now.answer = { is: 'Not', 0: e instanceof DOMException && e.name === 'AbortError' ? { kind: 'Cancelled', why: 'It was left without an answer' } : { kind: 'Failed', why: String(e) } }; turn.ring('outward.shared') })
    return now.number
  },
  shared: number => given?.number === number ? given.answer : { is: 'Over' },
  end_share(number) { if (given?.number === number) given = null },
  stay_awake() {
    if (!('wakeLock' in navigator)) return null
    const lock = navigator.wakeLock.request('screen')
    lock.catch(() => {})
    locks.set(++last, lock)
    return last
  },
  may_sleep(number) { locks.get(number)?.then(l => l.release()).catch(() => {}); locks.delete(number) },
})

/** Only the page has a window to open something from. Work hears that it did not, and goes on. */
export const outwardElsewhere = (): OutwardOutward => ({ open: () => false, show: () => false, share() { throw no('Missing', 'Only the page can share, and not work') }, shared: () => ({ is: 'Over' }), end_share() {}, stay_awake: () => null, may_sleep() {} })

/** Only the page has a window to open one from. */
export const photosElsewhere = (): PhotoPanelPhotoPanels => { const none = (): never => { throw no('Missing', 'Only the page can ask for photos, and not work') }; return { choose: none, take: none, can_take: () => false, answer: () => ({ is: 'Over' }), end() {} } }

export const answers = (turn: Turn, assets: Assets): Answers[] => [...answersGuestUiPages({ call: () => ({ is: 'Worked', 0: null }), say: () => false }), ...answersDeviceDevice(device), ...answersOutwardOutward(outward(turn)), ...answersGuestRandomChance(chance), ...answersGuestClockTime(time), ...answersClipboardClipboard(clipboard(turn)), ...answersFilePanelFilePanels(panels(turn)), ...answersFilePanelFiles(filesAtOnce()), ...answersPhotoPanelPhotoPanels(photos(turn)), ...answersNoticesNotices(notices(turn)), ...answersLocationLocator(location(turn)), ...answersFormatsFormats(formats), ...answersSoundsSounds(sounds(turn, assets)), ...answersSoundsMicrophone(microphone()), ...answersPadsPads(pads(turn)), ...answersPlayingPlayers(players(turn)), ...answersSpokenReader(reader(turn)), ...answersSpokenEar(ear(turn)), ...answersFxStoreStore(storeElsewhere()), ...answersGuestHttpRequests(requestsElsewhere())]
