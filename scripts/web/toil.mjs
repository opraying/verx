// `node toil.mjs`: how much an app may have the GPU do in a frame is the same in a browser as in a window of ours, guest/ui/gpu_tests.blood: `scripts/web.py check`.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { once, refusal, toilOf } from '../../hosts/web/ui/src/toil.ts'

const purse = readFileSync('guest/ui/purse.blood', 'utf8'), most = name => Number(new RegExp(`const ${name}: f64 = ([0-9.]+)`).exec(purse)[1]), corners = most('MOST_CORNERS'), groups = most('MOST_GROUPS')
const dots = (vertex_count, instance_count) => ({ is: 'Draw', vertex_count, instance_count, first_vertex: 0, first_instance: 0 }), work = (x, y, z) => ({ is: 'Dispatch', x, y, z }), why = (...all) => refusal(all.map(toilOf))
for (const c of [dots(1, corners), dots(corners, 1), work(groups, 1, 1), work(0, 0xffffffff, 0xffffffff)]) assert.equal(why([c]), null)
const bad = [[dots(1, corners + 1), 'corners'], [dots(0xffffffff, 0xffffffff), 'more than 1000000000000000 corners'], [{ is: 'DrawIndexed', index_count: 0x80000000, instance_count: 2 }, 'corners'], [work(groups + 1, 1, 1), 'groups'], [work(65536, 65536, 65536), 'groups'],
  ...['DrawIndirect', 'DrawIndexedIndirect', 'DispatchIndirect'].map(is => [{ is, buffer: { owner: 7n, number: 20 }, offset: 0n }, 'indirect'])]
for (const [c, what] of bad) { assert(why([c])?.includes(what), JSON.stringify(what)); assert(refusal(once([{ is: 'Submit', 0: [c] }]))?.includes(what), 'done once: ' + what) }
// Of all views of a page together.
const half = [dots(corners / 2, 1)]
assert.equal(why(half, half), null); assert(why(half, half, [dots(3, 1)]))
// Both say it in the same words.
for (const words of ['A view for the GPU draws or works by numbers that are in a buffer (indirect), and nobody can say how much that is. Give the numbers in the command', 'This page draws too much: ', 'This page works too much: ']) assert(purse.includes(words), words)
console.log('ok   the GPU is asked for no more than in a window of ours')
