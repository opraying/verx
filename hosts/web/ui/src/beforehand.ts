// What `web_kit` said while the app was built, so that the first page needs nobody to ask: `scripts/web/split.mjs` opens every kind of page then, and puts what was asked and answered into
// the Wasm of the app, what several pages ask into the first file and the rest into that of the page. The same themes and the same classes always get the same rules, so there is only to tell
// whether the themes are the same, by all that the app says of them, and whether `web_kit` is. If not nothing of it counts.
import { type Marks } from './marks.ts'
import type { WebKitSaid } from './wire.gen.ts'

type Worn = Extract<WebKitSaid, { is: 'Worn' }>[0][number]
/** `mark`: that of the `web_kit.wasm` which said it, as in marks.ts. `worn`: in which part of the page, whether that is dark or light for itself, the classes, and then what `Worn` has. */
interface Told { mark: string, dresses: Record<string, { css: string, worn: [number, boolean | null, string, string, string, string[]][] }> }

/** Which themes they are, by the bytes the app says them with. Nobody who would want to deceive has a say in them. */
export function dressOf(bytes: Uint8Array): string {
  let a = 0x811c9dc5, b = 0x9747b28c
  for (const x of bytes) { a = Math.imul(a ^ x, 0x01000193); b = Math.imul(b ^ x, 0x5bd1e995); b ^= b >>> 13 }
  return `${bytes.length.toString(36)}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`
}

export class Beforehand {
  readonly #css = new Map<string, string>()
  readonly #worn = new Map<string, Worn>()
  /** `parts`: those of the app that are there for this page. None if it was not built so, or together with another `web_kit`. */
  static of(app: WebAssembly.Module, parts: WebAssembly.Module[], marks: Marks): Beforehand | null {
    const all = [app, ...parts].map(m => WebAssembly.Module.customSections(m, 'blood.worn')[0]), first = all[0]
    if (!first) return null
    const told = all.flatMap(s => s ? [JSON.parse(new TextDecoder().decode(s)) as Told] : []), is = marks.of['web_kit.wasm']
    if (told.some(t => t.mark !== (is ?? told[0]!.mark))) return null
    const b = new Beforehand()
    for (const { dresses } of told) for (const [dress, { css, worn }] of Object.entries(dresses)) {
      if (css) b.#css.set(dress, css)
      for (const [part, dark, classes, name, rules, unknown] of worn) b.#worn.set(`${dress} ${part} ${dark} ${classes}`, { name, css: rules, unknown })
    }
    return b
  }
  css(dress: string): string | undefined { return this.#css.get(dress) }
  /** `key`: as `style.ts` has it. */
  worn(dress: string, key: string): Worn | undefined { return this.#worn.get(`${dress} ${key}`) }
}
