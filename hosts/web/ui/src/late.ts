// What a server says after a page that it sent: how the jobs of the page came out. The script that hears it, and changes the page until the app is here, is in
// ui/html/document.blood.

export interface Said { key: string, now: number, here: boolean, answer: string | null, more: string[], /** Where the bytes of the answer are, if they are not in the page. */ file?: string | null, bytes?: Uint8Array }
export interface Heard { keys: string[], said: Said[], over: boolean, taken: boolean, hear: (() => void) | null }

export class Late {
  readonly #from: Heard | undefined
  #at = 0
  constructor(from: Heard | undefined) { this.#from = from }
  /** Said before the app asked for it. */
  readonly #early = new Map<string, Said>()
  /** Nothing more comes. A page that ends without its last word was cut off; where the browser does not even say that it ended, the page itself stops waiting. */
  get over(): boolean { return !this.#from || this.#from.over || document.readyState !== 'loading' }
  /** Whether a server has gone on with this page. */
  get is(): boolean { return this.#from !== undefined }

  /** From here on the server changes nothing any more, and `hear` is told instead. */
  take(hear: () => void) {
    if (!this.#from) return
    this.#from.taken = true
    this.#from.hear = hear
    if (!this.over) document.addEventListener('DOMContentLoaded', hear, { once: true })
  }
  /** The next thing it said, in its order. */
  next(): Said | undefined { return this.#from?.said[this.#at++] ?? (this.#at = this.#from?.said.length ?? 0, undefined) }
  keep(s: Said) { this.#early.set(s.key, s) }
  /** What it said about this job, once. */
  about(key: string): Said | undefined { const s = this.#early.get(key); this.#early.delete(key); return s }
  /** Whether what the server says about this job is still to be read here. */
  does(key: string): boolean {
    const from = this.#from, said = from?.said.findLastIndex(s => s.key === key) ?? -1
    return said < 0 ? !!from?.keys.includes(key) && !this.over : said >= this.#at
  }
}
export const bytes = (s: Said): Uint8Array | null => s.bytes ?? (s.answer === null ? null : Uint8Array.from(atob(s.answer), c => c.charCodeAt(0)))

/** Reads the answers that lie beside the page. One that does not come is as if nobody had known it: the app asks for it by itself. */
export async function filed(from: Heard | undefined): Promise<void> {
  if (!from) return
  const gone = new Set<Said>()
  await Promise.all(from.said.map(async s => {
    if (!s.file) return
    const got = await fetch(s.file).catch(() => null)
    if (got?.ok) s.bytes = new Uint8Array(await got.arrayBuffer()); else gone.add(s)
  }))
  if (gone.size) from.said = from.said.filter(s => !gone.has(s))
}
