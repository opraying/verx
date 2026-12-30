// The pictures and fonts that come with an app, by the names it calls them: `Ui.asset`. `assets/assets.json` beside the app lists them, and `verx` writes it.
// Which file fits this screen the browser knows best, so it gets all of them: ui/html/assets.blood says the same on the server.

import { again } from './again.ts'
import { rules, type Room } from './fonts.ts'

/** A film or a sound. A sound has no size. */
export interface Medium { film: boolean, src: string, width: number, height: number, seconds: number }

/** In points, and its files, each with how many of its dots make a point. */
export interface Asset { width: number, height: number, src: string, srcset: string | null }

const inside = (path: unknown): path is string => typeof path === 'string' && path !== '' && !/[\\:]/.test(path) && path.split('/').every(p => p !== '' && p !== '.' && p !== '..')
const size = (n: unknown): n is number => typeof n === 'number' && n > 0 && Number.isFinite(n)
/** Each part of a path as an address has it. A browser leaves these few as they are, and the server does the same. */
export const address = (path: string) => path.split('/').map(encodeURIComponent).join('/')

/** What is in the file is part of its address, so a browser keeps it for as long as that is the same. */
const mark = (sha256: unknown) => typeof sha256 === 'string' && /^[0-9a-f]{64}$/.test(sha256) ? `?v=${sha256.slice(0, 16)}` : ''

/** None if the list does not say all of it, as for a font without the letters of English. */
function room(x: { ascent?: unknown, descent?: unknown, gap?: unknown, width?: unknown }): Room | null {
  const { ascent, descent, gap, width } = x, to = (n: unknown, least: number): n is number => Number.isInteger(n) && n as number >= least && n as number <= 10_000
  return to(ascent, 1) && to(gap, 0) && to(width, 1) && to(descent, -10_000) && descent <= 0 ? { ascent, descent, gap, width } : null
}

export class Assets {
  readonly #all = new Map<string, Asset>()
  readonly #media = new Map<string, Medium>()
  /** What the page has to say of the fonts, a rule in each line. */
  readonly fonts: string
  /** `list` is what assets.json says, `folder` the address where that lies, with a slash at its end. */
  constructor(list: unknown, folder: string) {
    const l = list as { format?: unknown, files?: { name: string, kind?: string, width: unknown, height: unknown, seconds?: unknown, path?: unknown, sha256?: unknown, scales?: { scale: unknown, path: unknown, sha256?: unknown }[], faces?: { path: unknown, weight: unknown, heaviest: unknown, italic: unknown, sha256?: unknown, ascent?: unknown, descent?: unknown, gap?: unknown, width?: unknown }[] }[] }
    if (l?.format !== 1) throw new Error(`the list of the pictures is of format ${String(l?.format)}, and this page reads 1`)
    const fonts: string[] = []
    for (const f of l.files ?? []) {
      if (f.kind === 'font') for (const x of f.faces ?? []) {
        const { weight, heaviest } = x
        if (!f.name || /["<\\\x00-\x1f\x7f]/.test(f.name) || !inside(x.path) || !size(weight) || !size(heaviest) || weight > heaviest || heaviest > 1000) throw new Error(`the font ${f.name} is not as a font is listed`)
        fonts.push(...rules({ family: f.name, src: folder + address(x.path) + mark(x.sha256), weight, heaviest, italic: x.italic === true, room: room(x) }))
      }
      if (f.kind === 'film' || f.kind === 'sound') {
        const { width, height, seconds } = f, film = f.kind === 'film'
        if (!inside(f.path) || film && !(size(width) && size(height))) throw new Error(`the ${f.kind} ${f.name} has no size or no file`)
        this.#media.set(f.name, { film, src: folder + address(f.path) + mark(f.sha256), width: film ? width as number : 0, height: film ? height as number : 0, seconds: size(seconds) ? seconds : 0 })
      }
      if (f.kind !== 'image') continue
      const scales = f.scales ?? []
      if (!size(f.width) || !size(f.height) || !scales.length || !scales.every(s => size(s.scale) && inside(s.path))) throw new Error(`the picture ${f.name} has no size or no file`)
      const files = scales.map(s => ({ scale: s.scale as number, at: folder + address(s.path as string) + mark(s.sha256) })).sort((a, b) => a.scale - b.scale)
      this.#all.set(f.name, { width: f.width, height: f.height, src: files[0]!.at, srcset: files.length > 1 ? files.map(s => `${s.at} ${s.scale}x`).join(', ') : null })
    }
    this.fonts = fonts.join('\n')
  }
  static readonly none = new Assets({ format: 1 }, '')
  of(source: string): Asset | null { return source.startsWith('asset:') ? this.#all.get(source.slice(6)) ?? null : null }
  /** A film or a sound, by its source. */
  medium(source: string): Medium | null { return source.startsWith('asset:') ? this.#media.get(source.slice(6)) ?? null : null }
  /** The film that a node shows, by what it says of its source. */
  film(source: string): Medium | null { const m = source.startsWith('a') ? this.medium(source.slice(1)) : null; return m?.film ? m : null }

  /** An app without them has no list, and shows all the rest without them too. */
  static async from(files: URL): Promise<Assets> {
    const at = new URL('assets/', files)
    try {
      const got = await again(() => fetch(new URL('assets.json', at)))
      // A server that knows no such file may answer with the page.
      if (!got.ok || !/json/.test(got.headers.get('content-type') ?? '')) return Assets.none
      return new Assets(await got.json(), at.origin === location.origin ? at.pathname : at.href)
    } catch (e) { console.error(`assets.json: ${e instanceof Error ? e.message : String(e)}`); return Assets.none }
  }
}
