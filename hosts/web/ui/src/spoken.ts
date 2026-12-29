// The browser reads aloud, and writes down what it hears.
import type { Turn } from './given.ts'
import type { SpokenAloud, SpokenEar, SpokenHeard, SpokenReader, TroubleTrouble } from './wire.gen.ts'

const READ = 'spoken.read', HEARD = 'spoken.heard'
const trouble = (kind: TroubleTrouble['kind'], why: string): TroubleTrouble => ({ kind, why })
const SILENT: SpokenAloud = { is: 'Silent' }
/** The voices that Chrome fetches for it fall silent after a quarter of a minute, in the middle of a word. */
const MOST = 200
/** Browsers know their voices a moment after they are first asked. */
const VOICES = 1000

/** In parts that are read one after the other, at the ends of sentences where there are any. */
export function partsOf(text: string, language: string): string[] {
  const out: string[] = []
  for (const { segment } of new Intl.Segmenter(language || undefined, { granularity: 'sentence' }).segment(text)) {
    let rest = segment
    if (out.length && out.at(-1)!.length + rest.length <= MOST) { out[out.length - 1] += rest; continue }
    while (rest.length > MOST) { const at = rest.lastIndexOf(' ', MOST), to = at > 0 ? at + 1 : MOST; out.push(rest.slice(0, to)); rest = rest.slice(to) }
    out.push(rest)
  }
  return out.filter(p => p.trim())
}

/** "" if the language is none. */
const tagOf = (language: string): string => { if (!language) return navigator.language; try { return Intl.getCanonicalLocales(language)[0] ?? '' } catch { return '' } }

export function reader(turn: Turn): SpokenReader {
  let state = SILENT, mine = {}
  // Chrome forgets one that nobody holds, and never says that it is through.
  let held: SpeechSynthesisUtterance[] = []
  const say = (s: SpokenAloud) => { if (s.is === state.is && s.is !== 'Not') return; state = s; turn.ring(READ) }
  const end = () => { mine = {}; if (held.length) speechSynthesis.cancel(); held = []; state = SILENT }
  turn.ends.addEventListener('abort', end)
  return {
    read(text, language, pace) {
      end()
      if (!('speechSynthesis' in window)) { state = { is: 'Not', 0: trouble('Missing', 'This browser does not read aloud') }; return }
      const parts = partsOf(text, tagOf(language)), own = mine
      if (!parts.length) return
      state = { is: 'Preparing' }
      const begin = () => {
        if (mine !== own) return
        const lang = tagOf(language), base = lang.split('-')[0]!.toLowerCase(), voices = speechSynthesis.getVoices()
        if (voices.length && language && !voices.some(v => v.lang.toLowerCase().split(/[-_]/)[0] === base)) { say({ is: 'Not', 0: trouble('Missing', `There is no voice for ${language}`) }); return }
        held = parts.map((part, i) => {
          const u = new SpeechSynthesisUtterance(part)
          u.lang = lang
          u.rate = Math.min(10, Math.max(0.1, pace))
          u.onstart = () => { if (mine === own) say({ is: 'Reading' }) }
          u.onend = () => { if (mine === own && i === parts.length - 1) { held = []; say(SILENT) } }
          u.onerror = e => {
            if (mine !== own) return
            const [kind, why] = e.error === 'not-allowed' ? ['NotNow', 'A browser reads nothing aloud before the user has pressed something in the page'] as const
              : e.error === 'language-unavailable' || e.error === 'voice-unavailable' || e.error === 'synthesis-unavailable' ? ['Missing', 'There is no voice for it'] as const : ['Failed', e.error] as const
            // The parts after it are not to be heard either.
            end()
            say({ is: 'Not', 0: trouble(kind, why) })
          }
          return u
        })
        for (const u of held) speechSynthesis.speak(u)
      }
      if (speechSynthesis.getVoices().length) { begin(); return }
      const wait = setTimeout(begin, VOICES)
      speechSynthesis.addEventListener('voiceschanged', () => { clearTimeout(wait); begin() }, { once: true })
    },
    end,
    now: () => state,
  }
}

/** Not in the types: only some browsers have it, and most under another name. */
interface Recognition extends EventTarget {
  lang: string, continuous: boolean, interimResults: boolean, processLocally?: boolean
  start(): void, stop(): void, abort(): void
}
type Results = Event & { results: ArrayLike<ArrayLike<{ transcript: string }>> }
const WRONG: Record<string, TroubleTrouble> = {
  'not-allowed': trouble('Refused', 'The user does not let this page hear'), 'service-not-allowed': trouble('Refused', 'This browser does not let a page have speech written down'),
  'audio-capture': trouble('Missing', 'There is no microphone'), 'language-not-supported': trouble('Missing', 'The browser does not know this language'), network: trouble('NotNow', 'The browser writes it down only with a connection'),
}

export function ear(turn: Turn): SpokenEar {
  let all: SpokenHeard[] = [], now: Recognition | null = null, later = 0
  const tell = (h: SpokenHeard) => {
    // Words are always all of them: the last ones are enough.
    if (h.is === 'Words' && all.at(-1)?.is === 'Words') all.pop()
    all.push(h)
    turn.ring(HEARD)
  }
  const end = () => { const old = now; clearTimeout(later); now = null; all = []; old?.abort() }
  // The turn that asks for it is still going on: what it hears comes after that.
  const not = (why: TroubleTrouble) => { later = setTimeout(() => tell({ is: 'Over', 0: why })) }
  turn.ends.addEventListener('abort', end)
  return {
    listen(language, alone) {
      end()
      const { SpeechRecognition, webkitSpeechRecognition } = window as unknown as Record<string, (new () => Recognition) | undefined>, Made = SpeechRecognition ?? webkitSpeechRecognition
      if (!Made) { not(trouble('Missing', 'This browser does not write down what is said')); return }
      const r = new Made()
      if (alone) {
        if (!('processLocally' in r)) { not(trouble('Missing', 'This browser may send what is said elsewhere to have it written down')); return }
        r.processLocally = true
      }
      now = r
      r.lang = tagOf(language)
      r.continuous = r.interimResults = true
      let why: TroubleTrouble | null = null
      const on = (what: string, f: (e: Event) => void) => r.addEventListener(what, e => { if (now === r) f(e) })
      on('start', () => tell({ is: 'Began' }))
      on('result', e => tell({ is: 'Words', 0: Array.from((e as Results).results, x => x[0]?.transcript ?? '').join('').trim() }))
      // Nobody spoke: that is no mistake.
      on('error', e => { const { error } = e as Event & { error: string }; if (error !== 'no-speech' && error !== 'aborted') why = WRONG[error] ?? trouble('Failed', error) })
      on('end', () => { now = null; tell({ is: 'Over', 0: why }) })
      try { r.start() } catch (e) { now = null; not(trouble('Failed', e instanceof Error ? e.message : String(e))) }
    },
    stop() { now?.stop() },
    end,
    hear() { const was = all; all = []; return was },
  }
}

/** Only the page is heard, and hears. */
export const readerElsewhere = (): SpokenReader => ({ read() {}, end() {}, now: () => ({ is: 'Not', 0: trouble('Missing', 'Only the page can read aloud, and not work') }) })
export const earElsewhere = (): SpokenEar => ({ listen() {}, stop() {}, end() {}, hear: () => [{ is: 'Over', 0: trouble('Missing', 'Only the page can hear, and not work') }] })
