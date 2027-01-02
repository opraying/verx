// A browser now and then never answers what it was asked, and says nothing of it. So whatever a page waits for while it begins has a name here, for whoever looks at one that does nothing:
// `[...ui_waits]` in its console. If there is no `ui_waits`, this script never ran.

/** So long until it is said aloud, in milliseconds. It may still come, as over a slow line. */
const MOST = 30_000
/** So often the bytes are found to be there, every half second, until they are compiled another way. Counted and not by the clock: on a thread that is busy nothing else gets on either. */
const LOOKS = 8

const now = new Set<string>()
Object.assign(globalThis, { ui_waits: now })

/** `ends`: nobody waits for it after that. */
export async function waited<T>(what: string, p: Promise<T>, ends?: AbortSignal): Promise<T> {
  now.add(what)
  const late = setTimeout(() => { if (!ends?.aborted) console.warn(`the app does not go on: it has waited ${MOST / 1000} s for ${what}`) }, MOST)
  try { return await p } finally { clearTimeout(late); now.delete(what) }
}

/** What a file is, as fast as it comes. If the browser has all of it and still says nothing, it is read and compiled once more in another way, and whichever is first counts. */
export function compiled(got: Response): Promise<WebAssembly.Module> {
  const name = got.url.replace(/[?#].*|.*\//g, '')
  return waited(name, new Promise((done, not) => {
    let seen = 0
    const over = () => clearInterval(looks), looks = setInterval(() => {
      // A browser lists a file once it has come to its end, whoever asked for it.
      if (!performance.getEntriesByName(got.url).some(e => (e as PerformanceResourceTiming).responseEnd > 0) || ++seen < LOOKS) return
      over()
      console.info(`${name} is here and not compiled: it is tried another way`)
      waited(`the bytes of ${name}`, fetch(got.url).then(async again => { if (again.ok) done(await WebAssembly.compile(await again.arrayBuffer())) })).catch(() => {})
    }, 500)
    WebAssembly.compileStreaming(got).then(done, not).finally(over)
  }))
}
