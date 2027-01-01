// Where an app lives: a page of its own, or an element in somebody else's, where nothing of it gets out and nothing of the page gets in.
import { fonts } from './fonts.ts'
import type { Heard, Said } from './late.ts'

export interface Ground {
  /** Whether the page is the app's: its title, its address, its keys. */
  readonly whole: boolean
  readonly root: HTMLElement
  /** What says whether it is dark, and which way one reads. */
  readonly top: HTMLElement
  /** What has the style sheets. */
  readonly tree: Document | ShadowRoot
  /** What hears its keys. */
  readonly keys: Document | HTMLElement
  /** When the app is gone. */
  readonly ends: AbortSignal
  /** A style sheet for a page of its own, as it has to be here. */
  css(text: string): string
  /** What a server says of the page that it wrote, if one did. */
  readonly late: Heard | undefined
  /** What the app says to the page around it, as JSON. */
  tell(json: string): void
}
/** One in an element. */
export interface Inside extends Ground {
  /** Shows what a server wrote for it, until the app is there. Whether it could. */
  put(part: string): boolean
  /** The app has taken it over, and has its own style sheets. */
  taken(): void
}

export const page = (root: HTMLElement): Ground => ({ whole: true, root, top: document.documentElement, tree: document, keys: document, ends: new AbortController().signal, css: text => text, late: (window as { ui_late?: Heard }).ui_late, tell() {} })

const known = new Set<string>()
/** A browser takes these only from the page itself. They say what a name may be and nothing else, so no page is another one with them. */
function properties(text: string) {
  const fresh = [...text.matchAll(/@property (--tw-[\w-]+) \{[^}]*\}/g)].filter(m => !known.has(m[1]!))
  if (!fresh.length) return
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(fresh.map(m => m[0]).join('\n'))
  document.adoptedStyleSheets.push(sheet)
  for (const m of fresh) known.add(m[1]!)
}

// Without a size from the page it has that of a window that is small. What the page hands down ends here, below all that the app says itself. ui/html/part.blood has the same.
const GROUND = ':host { display: block; position: relative; height: 480px; contain: content } :host([hidden]) { display: none } .ground { container-type: size; outline: none } @layer ground { .ground { color: initial; font: initial; letter-spacing: initial; text-align: start; text-transform: none; white-space: initial; cursor: auto } }'
const sheet = (text: string) => { const s = new CSSStyleSheet(); s.replaceSync(text); return s }
const said = (json: string | null | undefined): Heard => ({ keys: [], said: JSON.parse(json || '[]') as Said[], over: true, taken: false, hear: null })

/** In `host`, which says how large it is. What the server of the page put there already is taken over. */
export function inside(host: HTMLElement, ends: AbortSignal, tell: (json: string) => void): Inside {
  const tree = host.shadowRoot ?? host.attachShadow({ mode: 'open' }), old = tree.querySelector('style[data-server]') && tree.querySelector<HTMLElement>('.ground')
  const top = old || document.createElement('div'), root = old ? old.querySelector<HTMLElement>('#app')! : document.createElement('div')
  let late = old ? said([...tree.children].find(e => e.localName === 'script')?.textContent) : undefined, written: CSSStyleSheet[] = []
  if (!old) {
    top.className = 'ground'
    top.tabIndex = -1
    root.id = 'app'
    top.append(root)
    tree.replaceChildren(top)
  }
  tree.adoptedStyleSheets = [sheet(GROUND)]
  return { whole: false, root, top, tree, keys: top, ends, tell, get late() { return late }, css: text => {
    properties(text)
    return text.replace(/@property [^}]*\}/g, '').replace(/(?<![\w.-])(\d*\.?\d+)rem(?=[\s;,)}])/g, (_, n: string) => `${Number(n) * 16}px`).replace(/(^|[\s,}])(?:html|body|:host|:root)(?=[\s,:{])/g, '$1.ground').replace(/(?<![\w.-])(\d*\.?\d+)[dsl]?v([wh])\b(?!\\)/g, '$1cq$2')
  }, put(part) {
    const all = document.createElement('template')
    all.innerHTML = part
    const inner = all.content.querySelector('template')?.content, from = inner?.querySelector<HTMLElement>('.ground')
    if (!inner || !from || root.firstChild) return false
    for (const s of all.content.querySelectorAll('style')) if (s.hasAttribute('data-fonts')) fonts(s.textContent); else properties(s.textContent)
    // Not as elements: the page may forbid those.
    written = [...inner.querySelectorAll('style')].map(s => sheet(s.textContent))
    tree.adoptedStyleSheets.push(...written)
    const dark = from.dataset.theme ? from.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
    top.classList.toggle('dark', dark)
    top.dataset.theme = top.style.colorScheme = dark ? 'dark' : 'light'
    top.dir = from.dir
    late = said(inner.querySelector('script')?.textContent)
    root.append(...from.querySelector('#app')!.childNodes)
    return true
  }, taken() {
    for (const e of [...tree.children]) if (e.localName === 'style' || e.localName === 'script') e.remove()
    tree.adoptedStyleSheets = tree.adoptedStyleSheets.filter(s => !written.includes(s))
    written = []
  } }
}

/** What has the focus in the page or the shadow that `e` is in. */
export const focusIn = (e: Node): Element | null => (e.getRootNode() as Document | ShadowRoot).activeElement
