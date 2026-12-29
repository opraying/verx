// `node torn.mjs`: what an app keeps in a browser that dies, or whose disk fails, in the middle of a change, and then once more in the next one: `scripts/web.py check`. Whatever was done last,
// what is read is one value and all of it. The files are none of a browser but some that can stop at each step; a browser itself is asked in kept.mjs.
import assert from 'node:assert/strict'
import { store } from '../../hosts/web/ui/src/store.ts'

const no = name => new DOMException(name, name)
let files = new Map(), did = 0, stop = 0, dies = false
/** Whether another tab has the lock, and all that the files were while it wrote; `goes_on` is called at each look into one. */
let held = false, states = [], goes_on = () => {}
/** Fails at the `stop`th step, 0 for never. If the browser `dies` then, nothing after it is done either, not even what tidies up. */
const step = () => { did++; if (held) states.push(new Map(files)); if (stop && (did === stop || dies && did > stop)) throw no('QuotaExceededError') }
const joined = (a, b, at) => { const all = new Uint8Array(Math.max(a.length, at + b.length)); all.set(a); all.set(b, at); return all }

globalThis.FileSystemFileHandle = class {
  constructor(name) { this.name = name }
  async getFile() { goes_on(); const is = files.get(this.name); if (!is) throw no('NotFoundError'); return new Blob([is]) }
  async createSyncAccessHandle() {
    step()
    const { name } = this
    return {
      truncate(n) { step(); files.set(name, files.get(name).slice(0, n)) },
      // Half of it may be there.
      write(b, { at }) { step(); const half = b.length >> 1; files.set(name, joined(files.get(name), b.subarray(0, half), at)); step(); files.set(name, joined(files.get(name), b.subarray(half), at + half)); return b.length },
      flush() { step() }, close() {},
    }
  }
}
async function createWritable() {
  step()
  let all = new Uint8Array()
  return { write: async b => { step(); all = joined(all, b, all.length) }, close: async () => { step(); files.set(this.name, all) }, abort: async () => {} }
}
const folder = {
  async getDirectoryHandle() { return folder },
  async getFileHandle(name, { create = false } = {}) { if (!files.has(name)) { if (!create) throw no('NotFoundError'); step(); files.set(name, new Uint8Array()) } return new FileSystemFileHandle(name) },
  async removeEntry(name) { if (!files.has(name)) throw no('NotFoundError'); step(); files.delete(name) },
  async *keys() { yield* files.keys() },
}
Object.defineProperty(globalThis, 'navigator', { value: { storage: { getDirectory: async () => folder }, locks: { request: async (_, ...how) => { const f = how.at(-1); if (held && how[0].mode === 'shared') { if (how[0].ifAvailable) return f(null); throw no('TimeoutError') } return f({}) } } }, configurable: true })
/** Whether this browser is one that can write a file as a whole. One day it is, and finds what was left before. */
const newer = is => { if (is) FileSystemFileHandle.prototype.createWritable = createWritable; else delete FileSystemFileHandle.prototype.createWritable }

/** More than is written at once. */
const value = n => new Uint8Array(70_000).fill(n), named = { 1: 'old', 2: 'second', 3: 'third' }
const quiet = async f => { const was = stop; stop = 0; try { return await f() } finally { stop = was } }
/** What is there, for one who comes anew. */
const now = () => quiet(async () => {
  const s = store('/', () => {}), all = await s.read('a').catch(e => `failed: ${e.value?.why?.text}`), is = all === null ? 'none' : typeof all === 'string' ? all : all.length === 70_000 && all.every(b => b === all[0]) ? named[all[0]] : 'torn'
  assert.equal(await s.has('a'), is !== 'none', `has, with ${is}`)
  assert.deepEqual(await s.keys(''), is === 'none' ? [] : ['a'], `keys, with ${is}`)
  return is
})
const act = async (what, n) => { const s = store('/', () => {}); did = 0; return (what === 'write' ? s.write('a', value(n)) : s.remove('a')).then(() => true, () => false) }

let runs = 0
for (const had of [false, true]) for (const dead of [true, false]) for (const [one, two] of [[false, false], [false, true], [true, false], [true, true]]) for (const first of ['write', 'remove']) for (const second of ['write', 'remove']) {
  for (let i = 1, more = true; more; i++) {
    files = new Map(); stop = 0; dies = dead
    newer(one)
    if (had) await act('write', 1)
    const was = await now()
    stop = i
    const told = await act(first, 2), to = first === 'write' ? 'second' : 'none', is = await now(), left = new Map(files)
    more = did >= i
    const name = `${had ? 'one' : 'none'} was there, ${dead ? 'dead' : 'failed'} in ${first} (${one ? 'newer' : 'older'}) at ${i}`
    assert.ok(is === to || !told && is === was, `${name}: ${is}`)
    for (let j = 1, again = true; again; j++) {
      files = new Map(left)
      newer(two)
      stop = j
      const told = await act(second, 3), to = second === 'write' ? 'third' : 'none', at = await now()
      again = did >= j
      assert.ok(at === to || !told && at === is, `${name}, then in ${second} (${two ? 'newer' : 'older'}) at ${j}: ${at}, and ${is} was there`)
      stop = 0
      assert.ok(await act('write', 1) && await now() === 'old', name + ': it does not go on')
      assert.deepEqual([...files.keys()], ['a.v'], name + ': something is left')
      runs++
    }
  }
}
// One who reads while another tab writes: at each step of it, and it goes on by any number of steps between one look and the next.
stop = 0
for (const how of [false, true]) for (const had of [false, true]) for (const what of ['write', 'remove']) {
  if (what === 'remove' && !had) continue
  files = new Map(); newer(how)
  if (had) await act('write', 1)
  held = true; states = [new Map(files)]
  assert.ok(await act(what, 2))
  states.push(files)
  const all = states, seen = new Set()
  for (let from = 0; from < all.length; from++) for (let by = 0; from + by < all.length; by++) {
    let at = from
    files = all[at]
    goes_on = () => { files = all[at]; at = Math.min(at + by, all.length - 1) }
    const s = store('/', () => {}), is = await s.read('a').catch(e => `failed: ${e.value?.why?.text}`), says = is === null ? 'none' : typeof is === 'string' ? is : is.length === 70_000 && is.every(b => b === is[0]) ? named[is[0]] : 'torn'
    assert.ok([had ? 'old' : 'none', what === 'write' ? 'second' : 'none'].includes(says), `${says}, read in ${what} (${how ? 'newer' : 'older'}), ${had ? 'one' : 'none'} was there, from step ${from} by ${by}`)
    seen.add(says); runs++
  }
  assert.equal(seen.size, 2, 'it was read before and after')
  held = false; goes_on = () => {}
}
console.log(`ok   what is kept is whole, however it ended: ${runs} times`)
