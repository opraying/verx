// An app in somebody else's page: `<script type="module" src="https://…/blood_app.js">` and then, as often as one likes,
//
//     <blood-app at="/story/3" style="height: 600px"></blood-app>
//
// `src` is the folder of the app if it is not that of the script, `app` its file if that is not `app.wasm`, and `at` where it is opened; written anew, it goes there. The size is
// the page's to say. Where the app is, the element tells with the event `here`: `{ url, title }`. The address of the page and its title stay as they are.
// `data` is what the page gives the app (`Ui.from_page`), and the event `said` has in `detail` what the app tells the page (`Todo.to_page`): docs/WEB_EMBED.md.
import { again, type Early, keep } from './early.ts'
import { type Inside, inside } from './ground.ts'
import { memory } from './history.ts'
import { type Marks, UNMARKED } from './marks.ts'
import { ended, type Page } from './page.ts'
import { start } from './start.ts'

/** Whether the app has a server that writes its pages: scripts/web.py says it. */
declare const SERVED: boolean
/** Of the files beside this script, which has no page of its own to say them. */
declare const MARKS: Marks
const PART = 'application/vnd.blood.part'
/** Longer than anybody has something to say, either way. */
const MOST = 1 << 20

class BloodApp extends HTMLElement {
  static observedAttributes = ['at', 'data']
  #ends: AbortController | null = null
  #data: string | null = null
  #gives = false
  /** From the script of part.blood, which may have been here first: a field of the class would empty it. */
  declare ui_early?: Early
  page: Page | null = null

  /** What the page gives the app: anything that is JSON. The app hears of it whenever it is another one, and once it is there. */
  get data(): unknown { return this.#data === null ? null : JSON.parse(this.#data) }
  set data(value: unknown) {
    const json = JSON.stringify(value) as string | undefined
    if (json === undefined) throw new TypeError('the data of <blood-app> has to be JSON')
    if (json.length > MOST) throw new RangeError(`the data of <blood-app> is too long: ${json.length} characters, and ${MOST} are the most`)
    if (json === this.#data) return
    this.#data = json
    this.#give()
  }
  /** Of several at once the app hears the last. */
  #give() {
    if (this.#gives || !this.page) return
    this.#gives = true
    queueMicrotask(() => { this.#gives = false; if (this.#data !== null) this.page?.poke({ is: 'Heard', 0: { is: 'Given', 0: this.#data } }) })
  }
  #said(json: string) {
    if (json.length > MOST) { console.error(`the app tells its page ${json.length} characters, and ${MOST} are the most`); return }
    let detail: unknown
    try { detail = JSON.parse(json) } catch { console.error('the app tells its page what is not JSON: ' + json.slice(0, 80)); return }
    queueMicrotask(() => this.dispatchEvent(new CustomEvent('said', { detail, bubbles: true })))
  }

  connectedCallback() {
    // It was only moved to another place in the page.
    if (this.#ends) return
    // Somebody gave it before this script was there.
    if (Object.hasOwn(this, 'data')) { const early = this.data; delete (this as { data?: unknown }).data; this.data = early }
    const ends = this.#ends = new AbortController(), ground = inside(this, ends.signal, json => this.#said(json)), files = new URL((this.getAttribute('src') ?? '.').replace(/\/?$/, '/'), this.hasAttribute('src') ? document.baseURI : import.meta.url)
    const at = this.getAttribute('at') ?? '/', asks = new AbortController()
    if (SERVED && !ground.late) void this.#ask(new URL(at.replace(/^\/+/, ''), files), ground, AbortSignal.any([asks.signal, ends.signal]))
    // Once the app is there it shows itself sooner than any server.
    start(() => { asks.abort(); return ground }, files, this.getAttribute('app') ?? 'app.wasm', memory(at, here => this.dispatchEvent(new CustomEvent('here', { detail: here, bubbles: true }))), '/', this.hasAttribute('src') ? UNMARKED : MARKS).then(({ page }) => {
      this.page = page
      void page.styled.then(() => ground.taken())
      const now = this.getAttribute('at')
      if (now && now !== at) page.history.open(now)
      void page.drawn.then(() => { const early = this.ui_early; delete this.ui_early; again(early) })
      this.#give()
    }).catch(e => { if (!ends.signal.aborted) { console.error(e); ended(e instanceof Error ? e.message : String(e), ground.top) } })
  }
  /** What the server of the app writes for this place, to be seen while the app is on its way. Without it nothing is missing but that. */
  async #ask(url: URL, ground: Inside, signal: AbortSignal) {
    try {
      const { width, height } = this.getBoundingClientRect()
      const got = await fetch(url, { signal, headers: { Accept: `${PART}; width=${Math.round(width)}; height=${Math.round(height)}` } })
      if (!got.headers.get('content-type')?.startsWith(PART)) return
      const part = await got.text()
      signal.throwIfAborted()
      if (ground.put(part)) this.ui_early = keep(ground.tree as ShadowRoot)
    } catch (e) { if (!signal.aborted) console.warn('the server of the app wrote nothing for this place', e) }
  }
  disconnectedCallback() {
    queueMicrotask(() => { if (!this.isConnected) { this.#ends?.abort(); this.#ends = null; this.page = null } })
  }
  attributeChangedCallback(name: string, _was: string | null, now: string | null) {
    if (now === null) return
    if (name === 'at') { this.page?.history.open(now); return }
    try { this.data = JSON.parse(now) } catch (e) { console.error('the attribute data of <blood-app> has to be JSON', e) }
  }
}
if (!customElements.get('blood-app')) customElements.define('blood-app', BloodApp)
