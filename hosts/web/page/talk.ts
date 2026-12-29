// For a web page that an app shows: what the page and the app say to each other. docs/WEB_PAGES.md has what goes over the wire. Only Apple's systems have it so far.
//
//   const app = connect(KIND, said => { … }, () => app.say(…))      // KIND: kinds.gen.ts, from `scripts/web.py types`
//   if (!app.here) { … }                                            // in a browser, or in a frame
//   app.say({ is: 'Picked', 0: 7 })

import { Reader, Writer } from '../ui/src/bytes.ts'
import type { Kind } from '../ui/src/own.ts'
export type { Kind, Reader, Writer }

/** `sent`: it is on its way, and no more than that. An app that did not name this website, or has other types, or stopped listening because too much was said, tells the page nothing. */
export type Went = 'sent' | 'no app' | 'too long'
export interface App<Said> {
  /** Whether this page is in an app that can hear pages at all. */
  readonly here: boolean
  say(what: Said): Went
}

/** Bytes of one message: `MOST_SAID` in ui/engine/host/talk.blood. */
export const LONGEST = 1_048_576

/** How a text gets to the app, or null without one. An app hears a page, and none of its frames. */
function way(): ((text: string) => void) | null {
  if (window.top !== window) return null
  const blood = (globalThis as { webkit?: { messageHandlers?: { blood?: { postMessage(text: string): unknown } } } }).webkit?.messageHandlers?.blood
  return blood ? text => { void blood.postMessage(text) } : null
}

const PIECE = 0x8000
function base64(all: Uint8Array): string {
  let out = ''
  for (let i = 0; i < all.length; i += PIECE) out += String.fromCharCode(...all.subarray(i, i + PIECE))
  return btoa(out)
}
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')

let connected = false
/** Once in a page. `heard` gets what the app says, one after the other. `opened` is called each time the app has this page as a new one, which knows nothing of it: at the beginning, and when the user
 *  came back to it. That is the place to say how things are now. */
export function connect<Look, Said>(kind: Kind<Look, Said>, heard: (what: Look) => void, opened?: () => void): App<Said> {
  if (connected) throw new Error('this page is connected already')
  connected = true
  const post = way()
  /** While the page is back and the app has not heard so yet: what is said then goes after that. */
  let mine = '', waits: string[] | null = null
  const open = () => {
    const now = mine = key()
    Object.assign(globalThis, { bloodApp: { key: now, heard(text: string) {
      // The app waits until this is done.
      setTimeout(() => {
        // Said to the page as it was before the user went away.
        if (mine !== now) return
        let what: Look
        try {
          const r = new Reader(Uint8Array.from(atob(text), c => c.charCodeAt(0)))
          what = kind.look(r)
          r.done()
        } catch (e) { console.error(`what the app said is no ${kind.name}`, e); return }
        heard(what)
      }, 0)
    } } })
    post!(`open ${kind.name}#${kind.shape} ${now}`)
  }
  if (post) {
    open()
    // Not before the caller has what this returns.
    if (opened) { const first = mine; setTimeout(() => { if (mine === first) opened() }, 0) }
    // Before all others that listen for it, for they may say something.
    addEventListener('pageshow', e => {
      if (!e.persisted) return
      waits = []
      mine = ''
      // The app may hear of this before it hears that the page is another one, and would take it for a word of the old one.
      setTimeout(() => {
        open()
        const late = waits ?? []
        waits = null
        try { opened?.() } finally { for (const text of late) post(`say ${mine} ${text}`) }
      }, 0)
    }, { capture: true })
  }
  return {
    here: post !== null,
    say(what) {
      if (!post) return 'no app'
      const w = new Writer()
      kind.said(w, what)
      const bytes = w.done()
      if (bytes.length > LONGEST) return 'too long'
      const text = base64(bytes)
      if (waits) waits.push(text); else post(`say ${mine} ${text}`)
      return 'sent'
    },
  }
}
