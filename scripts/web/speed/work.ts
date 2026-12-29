// How long the store of a page takes in this browser: ../speed.mjs. Milliseconds, the middle one of nine.
import { store } from '../../../hosts/web/ui/src/store.ts'

const FILES = 2500, s = store('/speed/', () => {})
const some = (n: number, to: string) => Array.from({ length: n }, (_, i) => ({ key: to + i, bytes: new Uint8Array(400).fill(i) }))
async function timed(f: (n: number) => unknown) {
  const all: number[] = []
  for (let i = 0; i < 9; i++) { const began = performance.now(); await f(i); all.push(performance.now() - began) }
  return Math.round(all.sort((a, b) => a - b)[4]! * 10) / 10
}
try {
  await s.clear('')
  await s.write_all(some(FILES, 'story/'))
  const said = {
    'files': FILES,
    'keys("")': await timed(async () => { const n = (await s.keys('')).length; if (n !== FILES) throw new Error(`${n} keys`) }),
    '50 values that are there, written again': await timed(() => s.write_all(some(50, 'story/'))),
    // As a list of the Reader that comes anew: the values, all names, and the oldest away.
    '50 new values, all names, 50 removed': await timed(async n => { await s.write_all(some(50, `list${n}/`)); await s.keys(''); for (const { key } of some(50, `list${n}/`)) await s.remove(key) }),
    'writes beside': !('createWritable' in FileSystemFileHandle.prototype),
    'browser': navigator.userAgent,
  }
  await s.clear('')
  postMessage(said)
} catch (e) { postMessage({ failed: String(e) }) }
