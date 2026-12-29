// `node filed.mjs`: the answers that lie beside a page, see `ui_site.write_done`: `scripts/web.py check`.
import assert from 'node:assert/strict'
import { bytes, filed, Late } from '../../hosts/web/ui/src/late.ts'

const said = (key, more) => ({ key, now: 0, here: false, answer: null, more: [], ...more })
const asked = []
globalThis.fetch = async url => { asked.push(url); if (url === '/none') throw new TypeError('no'); return url === '/a' ? new Response(new Uint8Array([1, 200, 3])) : new Response('lost', { status: 404 }) }

const from = { keys: [], said: [said('a', { file: '/a' }), said('in it', { answer: btoa('ab') }), said('lost', { file: '/b' }), said('nobody', { file: '/none' })], over: true, taken: false, hear: null }
await filed(from)
const late = new Late(from), a = late.next(), b = late.next()
assert.deepEqual([a.key, [...bytes(a)], b.key, [...bytes(b)]], ['a', [1, 200, 3], 'in it', [97, 98]])
// What did not come the app has to ask for by itself.
assert.deepEqual([late.next(), late.does('lost'), late.does('nobody'), asked.sort()], [undefined, false, false, ['/a', '/b', '/none']])
await filed(undefined)
console.log('ok   answers beside a page')
