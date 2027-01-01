// `node films.mjs`: the films and sounds of an app, by the names in its list: `scripts/web.py check`.
import assert from 'node:assert/strict'
import { Assets } from '../../hosts/web/ui/src/assets.ts'
import { page } from '../../hosts/web/ui/src/element.ts'
import { sounds } from '../../hosts/web/ui/src/sounds.ts'

const sum = '0123456789abcdef'.repeat(4), film = { name: 'a b.mp4', kind: 'film', width: 1280, height: 720, seconds: 12.4, path: 'a b.mp4', sha256: sum }
const all = new Assets({ format: 1, files: [film, { name: 'ding.m4a', kind: 'sound', seconds: 0.8, path: 'ding.m4a' }, { name: 'x', kind: 'later', path: '../x' }] }, '/assets/')
assert.deepEqual(all.film('aasset:a b.mp4'), { film: true, src: '/assets/a%20b.mp4?v=0123456789abcdef', width: 1280, height: 720, seconds: 12.4 })
assert.deepEqual([all.film('aasset:ding.m4a'), all.film('aasset:none.mp4'), all.film('ahttps://a.example/x.mp4'), all.film('hasset:a b.mp4'), all.medium('asset:x'), all.of('asset:a b.mp4')], [null, null, null, null, null, null])
for (const bad of [{ path: '../a.mp4' }, { path: '' }, { width: 0 }, { height: 'much' }]) assert.throws(() => new Assets({ format: 1, files: [{ ...film, ...bad }] }, '/'))

// What is on the page: its place at once, and nothing fetched before it plays.
const skipped = [], place = {}
const c = { film: s => all.film(s), asset: () => null, photo: () => null, drawings: new Map(), pixels: () => '', href: to => to, place, within: at => at, worn: (_, names) => names, leaves: () => false, glides: () => false, cuts: () => false, waits: () => false, clamped() {}, skipped: what => skipped.push(what), warns: why => skipped.push(why) }
const shown = source => page({ uid: 1n, kind: 'film', props: { source, class: '' }, kids: [] }, c).flatMap(function deep(s) { return [s, ...s.kids.flatMap(deep)] }).find(s => s.tag === 'video').attrs
const own = shown('aasset:a b.mp4'), far = shown('ahttps://a.example/x.mp4'), none = shown('aasset:none.mp4')
assert.deepEqual([own.src, own.preload, far.src, far.preload, none.src], ['/assets/a%20b.mp4?v=0123456789abcdef', 'none', 'https://a.example/x.mp4', 'metadata', undefined])
assert.match(own.style, /--asset-w:1280;--asset-h:720/)
assert.deepEqual(skipped, ['the film asset:none.mp4'])
// A web page that an app wants to talk with is shown, and it is said that it will hear nothing.
const embedded = talks => page({ uid: 2n, kind: 'web_page', props: { source: 'uhttps://a.example/', class: '', ...talks }, kids: [] }, c)
embedded({}); assert.equal(skipped.length, 1)
embedded({ talks: 'x' }); assert.match(skipped[1], /^u\.talks does nothing in a browser/)

const heard = []
globalThis.Audio = class { addEventListener() {} pause() {} removeAttribute() {} load() {} set src(to) { heard.push(to) } }
globalThis.HTMLMediaElement = { HAVE_CURRENT_DATA: 2 }
const s = sounds({ ring() {}, ends: new AbortController().signal }, all)
s.open('asset:ding.m4a', 'Signal')
assert.equal(s.now(s.open('asset:dong.m4a', 'Signal')).state[0].kind, 'Missing')
assert.deepEqual(heard, ['/assets/ding.m4a'])
console.log('ok   films and sounds of an app')
