// A thread of the page, which is there for good or says that it is not. One failure on the way to its script is not the end of it, as with all else of an app: start.ts.

/** Tried so often. */
const TRIES = 4
/** A browser starts none from another site, but one of the page's own may load it from there. */
function made(url: URL): Worker {
  if (url.origin === location.origin) return new Worker(url, { type: 'module' })
  const own = URL.createObjectURL(new Blob([`import ${JSON.stringify(url.href)}`], { type: 'text/javascript' })), w = new Worker(own, { type: 'module' })
  // It is read by the time that it says something, and an app without work costs these few bytes.
  w.addEventListener('message', () => URL.revokeObjectURL(own), { once: true })
  return w
}

export class Thread<Heard extends object> {
  readonly #url: URL
  heard: (m: Heard) => void = () => {}
  failed: (why: string) => void = () => {}
  /** What it was told before it said that it is there: another one has to hear that too. */
  #told: unknown[] | null = []
  #worker!: Worker
  #tried = 0
  #isReady!: () => void
  /** Once it hears. */
  readonly ready = new Promise<void>(done => { this.#isReady = done })
  #over = false
  constructor(url: URL) { this.#url = url; this.#start() }
  #start() {
    const w = this.#worker = made(this.#url)
    w.onmessage = (e: MessageEvent<Heard | { ready: true }>) => { if ('ready' in e.data) { this.#told = null; this.#isReady() } else this.heard(e.data) }
    w.onerror = e => {
      // One that ran and failed says why, and would do so again.
      if (!this.#told || e.message || ++this.#tried === TRIES) { this.failed(e.message || 'it does not start'); return }
      w.terminate()
      setTimeout(() => { if (this.#over) return; this.#start(); for (const m of this.#told!) this.#worker.postMessage(m) }, 250 * 2 ** this.#tried)
    }
  }
  tell(m: unknown) { this.#told?.push(m); this.#worker.postMessage(m) }
  end() { this.#over = true; this.#worker.terminate() }
}
