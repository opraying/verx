// A site in several languages has addresses for each. The server's half is ui/html/languages.blood, and both write the same links.

export interface Languages { all: readonly string[], /** That of the page. */ now: string, /** Where the site begins on its domain, as `/docs`, and empty at the root. */ base: string }
/** Of a page that says nothing of it, and of an app in somebody else's page. */
export const NONE: Languages = { all: [], now: '', base: '' }

/** What the server wrote into the page. */
export function languagesOf(root: HTMLElement): Languages {
  const all = root.dataset.languages?.split(' ').filter(Boolean) ?? []
  if (!all.length) return NONE
  // Both write it alike; a page made beforehand has no reader yet.
  const now = root.lang, base = now.split('-')[0]!.toLowerCase()
  prefer(root.dataset.locale || navigator.languages.find(l => l.split('-')[0]!.toLowerCase() === base) || now)
  return { all, now, base: '' }
}

/** What stands before the addresses of the app in this language. */
export const before = (l: Languages, language: string): string => l.all.indexOf(language) > 0 ? '/' + language : ''
const named = (l: Languages, name: string) => l.all.some(a => a.toLowerCase() === name.toLowerCase())

function isInApp(l: Languages, to: string): boolean {
  if (!to.startsWith('/') || to.startsWith('//')) return false
  const parts = to.split('#')[0]!.split('?')[0]!.split('/')
  return parts[1] !== 'api' && !parts.at(-1)!.includes('.') && !named(l, parts[1]!)
}
/** Where a link leads: what begins with a slash is in the site, and an address of the app is one in the language of the page. */
export const hrefIn = (l: Languages, to: string): string => to.startsWith('/') && !to.startsWith('//') ? l.base + (isInApp(l, to) ? before(l, l.now) : '') + to : to
/** Whether this is a page of the site in a language of its own, by the path of its address below the base: `/ja/story/3`. */
export const saysLanguage = (l: Languages, path: string): boolean => named(l, path.split('/')[1] ?? '')

let preferred = ''
/** How the reader writes the language of the page. Nothing is known at first. */
export function prefer(tag: string) { preferred = tag }
export const prefers = (): string => preferred
/** The languages of the reader, that of the page first: what is in it is read together with it. */
export const reads = (): string[] => preferred ? [preferred, ...navigator.languages.filter(l => l !== preferred)] : [...navigator.languages]
