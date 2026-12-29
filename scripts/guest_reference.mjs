// What a guest should answer: the work of apps/gallery/guest_trial, done by the engine of Node, which shares nothing with ours.
//   node scripts/guest_reference.mjs FILE.wasm sqlite|complex      the number that Outcome.print has to be
import { readFileSync } from 'node:fs'

const [file, guest] = process.argv.slice(2)
const { instance } = await WebAssembly.instantiate(readFileSync(file), {})
const g = instance.exports
const memory = Object.values(g).find(x => x instanceof WebAssembly.Memory)
const bytes = (at, n) => new Uint8Array(memory.buffer, at >>> 0, n)
const handle = g.guest_open(420, 360)

function frame() {
  if (!g.guest_render(handle)) throw new Error('guest_render')
  for (let cap = 65536; ; cap *= 2) {
    const p = g.blood_alloc(cap, 16)
    const n = Number(g.guest_read_ops(handle, p, cap))
    const out = n < cap ? bytes(p, n).slice() : null
    g.blood_free(p, cap)
    if (out) return out
  }
}

function send(node, kind, text) {
  const t = new TextEncoder().encode(text), cap = Math.max(t.length, 1), p = g.blood_alloc(cap, 16)
  bytes(p, t.length).set(t)
  g.guest_event(handle, node, kind, 0, 0, p, t.length)
  g.blood_free(p, cap)
}

let print = 1469598103934665603n
const add = out => { for (const b of out) print = BigInt.asUintN(64, (print ^ BigInt(b)) * 1099511628211n) }
const first = frame()
if (guest === 'sqlite') {
  const lines = new TextDecoder().decode(first).split('\n').map(l => l.split('\t'))
  const hex = 'h' + Buffer.from('Add').toString('hex')
  send(0, 21, '')
  frame()
  const field = Number(lines.find(f => f[0] === 'create' && f[2] === 'ui:text_field')[1])
  const button = Number(lines.find(f => f[0] === 'prop' && (f[2] === 'title' || f[2] === 'text') && f[3] === hex)[1])
  for (let i = 0; i < 20; i++) {
    send(field, 2, `bench note ${i}`)
    send(button, 1, '')
    add(frame())
  }
} else add(first)
console.log(String(print))
