// `node languages.mjs`: a page in a language of its own reads what the server wrote about that, and writes links as the server does: `scripts/web.py check`. The server's half: ui/html/languages_tests.blood.
import assert from 'node:assert/strict'
import { hrefIn, languagesOf, NONE, prefer, reads, saysLanguage } from '../../hosts/web/ui/src/languages.ts'

const reader = (...languages) => Object.defineProperty(globalThis, 'navigator', { value: { languages }, configurable: true }), page = (lang, languages, locale) => { prefer(''); return languagesOf({ lang, dataset: { ...languages && { languages }, ...locale && { locale } } }) }
// The server knows which Chinese it is, and the first one of the reader is the other.
reader('zh-TW', 'zh-SG', 'en'); page('zh-Hans', 'en ja zh-Hans', 'zh-SG'); assert.deepEqual(reads(), ['zh-SG', 'zh-TW', 'en'])
// A page made beforehand knows nobody.
reader('ja-JP', 'en-GB', 'en'); page('en', 'en ja'); assert.deepEqual(reads(), ['en-GB', 'ja-JP', 'en']); page('fr', 'en fr'); assert.deepEqual(reads(), ['fr', 'ja-JP', 'en-GB', 'en'])
// One that says nothing of languages leaves all as the browser has it.
assert.equal(page('en'), NONE); assert.deepEqual(reads(), ['ja-JP', 'en-GB', 'en']); assert.equal(hrefIn(NONE, '/en/x'), '/en/x')
const l = page('ja', 'en ja zh-Hans')
for (const [to, is] of [['/', '/ja/'], ['/story/3?a=/en#b.c', '/ja/story/3?a=/en#b.c'], ['/english', '/ja/english'], ['/apis', '/ja/apis']]) assert.equal(hrefIn(l, to), is)
for (const to of ['/en/story/3', '/zh-hans/', '/ja', '/api/story/3', '/a/b.pdf', '//c.d/e', 'https://c.d/e', 'mailto:a@b.c', '#a', '', 'story']) assert.equal(hrefIn(l, to), to)
assert.equal(hrefIn(page('en', 'en ja'), '/story/3'), '/story/3')
assert(saysLanguage(l, '/JA/x') && saysLanguage(l, '/en') && !saysLanguage(l, '/x/en') && !saysLanguage(l, '/'))
// Below the root of a domain, as ui/html/languages_tests.blood.
const below = { ...l, base: '/docs' }
for (const [to, is] of [['/x?a#b', '/docs/ja/x?a#b'], ['/', '/docs/ja/'], ['/en/x', '/docs/en/x'], ['/a.pdf', '/docs/a.pdf'], ['https://c.d/x', 'https://c.d/x'], ['//c.d', '//c.d'], ['#a', '#a'], ['mailto:a@b.c', 'mailto:a@b.c']]) assert.equal(hrefIn(below, to), is)
assert.equal(hrefIn({ ...NONE, base: '/docs' }, '/x'), '/docs/x')
console.log('ok   links and dates are in the language of the page')
