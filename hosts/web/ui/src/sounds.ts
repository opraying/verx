// Sounds that the browser plays, what it shows of them, and its keys for them.
import type { Assets } from './assets.ts'
import type { Turn } from './given.ts'
import type { PlayingPlayers, PlayingWish, SoundsMicrophone, SoundsNow, SoundsSounds, SoundsState, SoundsUse, TroubleTrouble } from './wire.gen.ts'

const CHANGED = 'sounds.changed', WISHED = 'playing.wished'
const not = (kind: TroubleTrouble['kind'], why: string): SoundsState => ({ is: 'Not', 0: { kind, why } })
const CLOSED: SoundsNow = { state: not('Missing', 'It was closed'), at: 0, length: 0 }

interface Sound { e: HTMLAudioElement, use: SoundsUse, wants: boolean, wrong: SoundsState | null }

export function sounds(turn: Turn, assets: Assets): SoundsSounds {
  const all = new Map<bigint, Sound>()
  let last = 0n
  const close = (id: bigint) => { const s = all.get(id); all.delete(id); if (s) { s.e.pause(); s.e.removeAttribute('src'); s.e.load() } }
  turn.ends.addEventListener('abort', () => { for (const id of [...all.keys()]) close(id) })
  return {
    open(place, use) {
      const id = ++last, e = new Audio(), s: Sound = { e, use, wants: false, wrong: null }
      all.set(id, s)
      // What is heard of one that was closed meanwhile is of no use to anybody.
      const on = (what: string, f: () => void) => e.addEventListener(what, () => { if (all.get(id) === s) f() })
      const ring = () => turn.ring(CHANGED)
      e.addEventListener('canplay', () => { if (all.get(id) === s) ring() }, { once: true })
      on('ended', () => { s.wants = false; ring() })
      // Not by the app: the headphones were pulled out, or another app plays.
      on('pause', () => { if (s.wants && !e.ended) { s.wants = false; ring() } })
      on('play', () => { if (!s.wants) { s.wants = true; ring() } })
      on('error', () => {
        s.wants = false
        s.wrong = e.error?.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED ? not('Missing', 'There is no sound that this browser can play') : not('Failed', e.error?.message || 'The sound broke off')
        ring()
      })
      const own = assets.medium(place)
      if (own) { e.preload = 'auto'; e.src = own.src } else if (place.startsWith('asset:')) s.wrong = not('Missing', `The app has no sound ${place.slice(6)}`)
      else if (/^(https?:|blob:|data:audio\/)/i.test(place)) { e.preload = 'auto'; e.src = place } else s.wrong = not('Missing', 'A page can only play what the user gave it, and what has an address')
      return { id }
    },
    play({ id }) {
      const s = all.get(id)
      if (!s || s.wrong?.is === 'Not' && s.wrong[0].kind !== 'NotNow') return
      s.wrong = null
      s.wants = true
      // Whether others go on meanwhile. Only Safari can be told.
      const session = (navigator as { audioSession?: { type: string } }).audioSession
      if (session) session.type = s.use === 'Music' ? 'playback' : 'ambient'
      s.e.play().catch((e: unknown) => {
        // It was stopped or closed before it began, or its file is wrong, which is told by itself.
        if (all.get(id) !== s || !(e instanceof DOMException) || e.name !== 'NotAllowedError') return
        s.wants = false
        s.wrong = not('NotNow', 'A browser plays nothing before the user has pressed something in the page')
        turn.ring(CHANGED)
      })
    },
    pause({ id }) { const s = all.get(id); if (s) { s.wants = false; s.e.pause() } },
    go_to({ id }, seconds) { const s = all.get(id); if (s) s.e.currentTime = Math.max(0, seconds) },
    set_level({ id }, level) { const s = all.get(id); if (s) s.e.volume = Math.min(1, Math.max(0, level)) },
    now({ id }) {
      const s = all.get(id)
      if (!s) return CLOSED
      const { e } = s, length = Number.isFinite(e.duration) ? e.duration : 0
      const state: SoundsState = s.wrong ?? (e.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ? { is: 'Loading' } : e.ended ? { is: 'Ended' } : { is: s.wants ? 'Playing' : 'Paused' })
      return { state, at: e.currentTime, length }
    },
    close: ({ id }) => close(id),
  }
}

/** It records into a file at a path, and a page has none. */
export function microphone(): SoundsMicrophone {
  let asked = false
  return { start() { asked = true }, pause() {}, go_on() {}, stop() { asked = false; return 0 }, end() { asked = false },
    now: () => asked ? { is: 'Not', 0: { kind: 'Missing', why: 'A page has no files of its own to record into' } } : { is: 'Idle' } }
}

const ACTIONS = ['play', 'pause', 'nexttrack', 'previoustrack', 'seekto'] as const
/** Browsers show it only while the page is heard. */
export function players(turn: Turn): PlayingPlayers {
  const session = 'mediaSession' in navigator ? navigator.mediaSession : null
  let all: PlayingWish[] = []
  const take = (action: typeof ACTIONS[number], f: ((d: MediaSessionActionDetails) => PlayingWish | null) | null) => {
    // One that the browser does not know is an error to it.
    try { session?.setActionHandler(action, f && (d => { const w = f(d); if (w) { all.push(w); turn.ring(WISHED) } })) } catch {}
  }
  const end = () => {
    all = []
    for (const a of ACTIONS) take(a, null)
    if (session) { session.metadata = null; session.playbackState = 'none'; session.setPositionState?.() }
  }
  let used = false
  turn.ends.addEventListener('abort', () => { if (used) end() })
  return {
    listen(in_a_row) {
      used = true
      take('play', () => ({ is: 'Play' }))
      take('pause', () => ({ is: 'Pause' }))
      take('nexttrack', in_a_row ? () => ({ is: 'Next' }) : null)
      take('previoustrack', in_a_row ? () => ({ is: 'Previous' }) : null)
      take('seekto', d => d.seekTime === undefined ? null : { is: 'GoTo', 0: d.seekTime })
    },
    show(t, at, moving) {
      if (!session) return
      used = true
      session.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: t.album })
      session.playbackState = moving ? 'playing' : 'paused'
      session.setPositionState?.(t.length > 0 ? { duration: t.length, position: Math.min(t.length, Math.max(0, at)), playbackRate: 1 } : undefined)
    },
    wishes() { const now = all; all = []; return now },
    end,
  }
}

/** Only the page is heard. */
export const soundsElsewhere = (): SoundsSounds => ({ open: () => ({ id: 0n }), play() {}, pause() {}, go_to() {}, set_level() {}, now: () => ({ state: not('Missing', 'Only the page can play sounds, and not work'), at: 0, length: 0 }), close() {} })
export const playersElsewhere = (): PlayingPlayers => ({ listen() {}, show() {}, wishes: () => [], end() {} })
