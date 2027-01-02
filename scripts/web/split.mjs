// Divides the Wasm of an app, and that of web_kit, by the pages of the app: what most pages run, for each page what only it and a few others run, and the rest, which ran nowhere. The page
// starts with the first, takes the one for its address, and loads the others after it. Which functions run where a browser tells: they are built once so that each one says it.
// `node split.mjs FOLDER SCRATCH SERVER|- /address…`, called by scripts/web.py. `/a,/b,/c` is a group of pages with one file, for where each has little of its own but they are many. Without an address it divides nothing and only names the globals.
//
// All work on one memory, one table and the same globals, and only the first has state of its own: a function may be in several of the others. Where something is called that is not in the same
// file or in the first, a small function of the first stands for it. It has a place in the table, which is empty until a file with the function comes; until then it asks for one (`host_rest`).
// Data is not divided: nobody can say who reads it.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { open, sleep } from './browser.mjs'

const leb = n => { const out = []; while (n > 127) { out.push(n % 128 | 128); n = Math.floor(n / 128) } out.push(n); return out }
const sleb = n => { const out = []; for (;;) { const b = n & 127; n >>= 7; if (n === 0 && !(b & 64) || n === -1 && b & 64) return [...out, b]; out.push(b | 128) } }
const text = s => { const b = Buffer.from(s); return [...leb(b.length), ...b] }
const section = (id, ...parts) => { const body = Buffer.concat(parts.map(p => Buffer.from(p))); return Buffer.concat([Buffer.from([id, ...leb(body.length)]), body]) }
const custom = (name, said) => section(0, text(name), Buffer.from(said))

class Bytes {
  constructor(b, at = 0) { this.b = b; this.at = at }
  u() { let r = 0, by = 1, x; do { x = this.b[this.at++]; r += (x & 127) * by; by *= 128 } while (x & 128); return r }
  skip() { while (this.b[this.at++] & 128); }
  over() { const n = this.u(); this.at += n }
  take(n) { this.at += n; return this.b.subarray(this.at - n, this.at) }
  many(f) { return Array.from({ length: this.u() }, () => f()) }
  limits() { const flag = this.u(), min = this.u(); return { flag, min, max: flag & 1 ? this.u() : null } }
}
const limits = l => [...leb(l.flag), ...leb(l.min), ...(l.max === null ? [] : leb(l.max))]

function read(data) {
  const parts = new Map(), s = new Bytes(data, 8), customs = []
  while (s.at < data.length) { const id = s.u(), n = s.u(), body = s.take(n); if (id) parts.set(id, body); else customs.push([new Bytes(body).take(1 + body[0]).subarray(1).toString(), body.subarray(1 + body[0])]) }
  const of = id => new Bytes(parts.get(id) ?? Buffer.from([0]))
  let r = of(1)
  const types = r.many(() => { const from = r.at; r.at++; const params = r.u(); r.at += params; r.over(); return { params, whole: r.b.subarray(from, r.at) } })
  r = of(2)
  const imports = r.many(() => { const from = r.at; r.over(); r.over(); if (r.b[r.at++] !== 0) throw new Error('it imports something else than functions'); const type = r.u(); return { type, whole: r.b.subarray(from, r.at) } })
  r = of(3); const own = r.many(() => r.u())
  r = of(4); const tables = r.many(() => { r.at++; return r.limits() })
  r = of(5); const memories = r.many(() => r.limits())
  r = of(6)
  const globals = r.many(() => { const from = r.at, type = r.take(2); if (![0x41, 0x42].includes(r.b[r.at])) throw new Error('a global that is not a number'); r.at++; r.skip(); r.at++; return { type, whole: r.b.subarray(from, r.at) } })
  r = of(7); const exports = r.many(() => ({ name: r.take(r.u()).toString(), kind: r.b[r.at++], index: r.u() }))
  r = of(9)
  const elements = r.many(() => { if (r.u() !== 0 || r.b[r.at++] !== 0x41) throw new Error('a part of the table that is not at a fixed place'); const at = r.u(); r.at++; return { at, all: r.many(() => r.u()) } })
  r = of(10); const codes = r.many(() => r.take(r.u()))
  if (parts.has(8)) throw new Error('it has a start of its own')
  if (tables.length > 1 || memories.length !== 1) throw new Error('more than one table or memory')
  return { parts, customs, types, imports, own, table: tables[0] ?? { flag: 0, min: 1, max: null }, memory: memories[0], globals, exports, elements, codes }
}

/** Where in a function the number of another stands: `[from, to, number]`. An instruction not known here is an error, for what follows it would be read wrongly. */
function calls(code) {
  const r = new Bytes(code), found = []
  let fixed = false
  for (let n = r.u(); n > 0; n--) { r.skip(); r.at++ }
  while (r.at < code.length) {
    const op = code[r.at++]
    if (op === 0x10 || op === 0x12) { const from = r.at, f = r.u(); found.push([from, r.at, f]) }
    else if (op === 0x11 || op === 0x13 || op >= 0x28 && op <= 0x3e) { r.skip(); r.skip() }
    else if (op >= 0x02 && op <= 0x04 || op === 0x0c || op === 0x0d || op >= 0x20 && op <= 0x26 || op >= 0x3f && op <= 0x42 || op === 0xd0) r.skip()
    else if (op === 0x0e) { for (let n = r.u() + 1; n > 0; n--) r.skip() }
    else if (op === 0x1c) r.over()
    else if (op === 0x43) r.at += 4
    else if (op === 0x44) r.at += 8
    else if (op === 0xfc) {
      const n = r.u()
      if (n > 17) throw new Error('an instruction that is not known: fc ' + n)
      // It names a piece of data, and that is only in the first.
      if (n === 8 || n === 9) fixed = true
      for (let k = n < 8 ? 0 : [8, 10, 12, 14].includes(n) ? 2 : 1; k > 0; k--) r.skip()
    } else if (op === 0xfd) {
      const n = r.u()
      if (n < 12 || n === 92 || n === 93) { r.skip(); r.skip() } else if (n < 14) r.at += 16; else if (n >= 21 && n <= 34) r.at++; else if (n >= 84 && n <= 91) { r.skip(); r.skip(); r.at++ }
    } else if (!([0x00, 0x01, 0x05, 0x0b, 0x0f, 0x1a, 0x1b, 0xd1].includes(op) || op >= 0x45 && op <= 0xc4)) throw new Error('an instruction that is not known: ' + op.toString(16))
  }
  if (r.at !== code.length) throw new Error('a function that ends in the middle of an instruction')
  return { found, fixed }
}
function renumbered(code, found, to) {
  const out = []
  let at = 0
  for (const [from, end, f] of found) { const n = to(f); if (n === undefined) throw new Error('a call that leads nowhere'); out.push(code.subarray(at, from), Buffer.from(leb(n))); at = end }
  const all = Buffer.concat([...out, code.subarray(at)])
  return Buffer.concat([Buffer.from(leb(all.length)), all])
}
const markOf = data => createHash('sha256').update(data).digest('hex').slice(0, 16)
const HEAD = Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0])

/** The same, but its globals have names, as in one that is divided: a browser in which Wasm cannot wait puts them back (`kept` in rest.ts). */
function named(data) {
  const m = read(data), out = [HEAD], s = new Bytes(data, 8)
  if (m.exports.some(e => e.name === 'rest.g0')) return data
  const names = section(7, leb(m.exports.length + m.globals.length), ...m.exports.map(e => [...text(e.name), e.kind, ...leb(e.index)]), ...m.globals.map((_, i) => [...text('rest.g' + i), 3, ...leb(i)]))
  while (s.at < data.length) { const from = s.at, id = s.u(); s.over(); out.push(id === 7 ? names : data.subarray(from, s.at)) }
  return Buffer.concat(out)
}

/** The same, but every function notes in a global of its own that it ran. */
function telling(data) {
  const m = read(data), n = m.codes.length, first = m.globals.length
  const out = [HEAD]
  for (const id of [1, 2, 3, 4, 5]) if (m.parts.has(id)) out.push(section(id, m.parts.get(id)))
  out.push(section(6, leb(first + n), ...m.globals.map(g => g.whole), ...Array.from({ length: n }, () => [0x7f, 1, 0x41, 0, 0x0b])))
  out.push(section(7, leb(m.exports.length + n), ...m.exports.map(e => [...text(e.name), e.kind, ...leb(e.index)]), ...Array.from({ length: n }, (_, i) => [...text('ran' + i), 3, ...leb(first + i)])))
  for (const id of [9, 12]) if (m.parts.has(id)) out.push(section(id, m.parts.get(id)))
  out.push(section(10, leb(n), ...m.codes.map((c, i) => { const r = new Bytes(c); for (let k = r.u(); k > 0; k--) { r.skip(); r.at++ } const all = Buffer.concat([c.subarray(0, r.at), Buffer.from([0x41, 1, 0x24, ...leb(first + i)]), c.subarray(r.at)]); return Buffer.concat([Buffer.from(leb(all.length)), all]) })))
  if (m.parts.has(11)) out.push(section(11, m.parts.get(11)))
  for (const [name, said] of m.customs) if (name === 'blood.needs' || name === 'blood.may') out.push(custom(name, said))
  return Buffer.concat(out)
}

/** `ran`: for each address the numbers of the functions that ran there, without those of the host. `together`: the addresses that have one file, by `ran` each its own. `worn`: what `answers` says. */
export function split(data, ran, together = [...ran.keys()].map(a => [a]), worn = () => null) {
  const m = read(data), host = m.imports.length, found = m.codes.map(calls), type = f => f < host ? m.imports[f].type : m.own[f - host], size = f => m.codes[f - host].length
  const all = m.codes.map((_, i) => i + host), kb = l => l.reduce((n, f) => n + size(f), 0) >> 10

  // Which go where. What a tenth of the pages needs, all get. The pages of groups do not count if there are enough others: what only they need is in the file of each group,
  // or somebody who opens the first page of a site would load what a hundred pages of its documentation have in common.
  const times = new Map(), stays = new Set(), alone = together.filter(g => g.length === 1).map(g => g[0]), counted = alone.length > 1 ? new Set(alone) : new Set(ran.keys()), often = new Map()
  for (const [a, l] of ran) for (const i of l) { times.set(i + host, (times.get(i + host) ?? 0) + 1); if (counted.has(a)) often.set(i + host, (often.get(i + host) ?? 0) + 1) }
  for (const [f, n] of often) if (n >= Math.max(counted.size > 1 ? 2 : 1, counted.size / 10) && times.get(f) >= ran.size / 10) stays.add(f)
  for (const e of m.exports) if (e.kind === 0) stays.add(e.index)
  found.forEach((c, i) => { if (c.fixed) stays.add(i + host) })
  const here = f => f < host || stays.has(f), own = l => [...l].map(i => i + host).filter(f => !here(f)).sort((a, b) => a - b)
  // To ask for a small one takes longer than to load it with the first, but all of them together are not small.
  let room = 64
  // A group with a single page is called as that is.
  const lists = together.map(g => [g.length > 1 ? g : g[0], new Set(g.flatMap(a => [...ran.get(a)]))])
  for (const l of lists.map(l => l[1]).sort((a, b) => kb(own(a)) - kb(own(b)))) { const more = own(l), n = kb(more); if (n > room) break; room -= n; more.forEach(f => stays.add(f)) }
  const parts = lists.map(([address, l]) => ({ address, all: own(l) })).filter(p => p.all.length), first = all.filter(here)
  const rest = all.filter(f => !here(f) && !times.has(f))
  if (rest.length) parts.push({ address: null, all: rest })
  const homes = new Map(), groups = []
  parts.forEach((p, i) => p.all.forEach(f => { if (!homes.has(f)) homes.set(f, []); homes.get(f).push(i) }))
  const group = f => { const s = JSON.stringify(homes.get(f)); let i = groups.indexOf(s); if (i < 0) i = groups.push(s) - 1; return i }

  // For whom another stands: whom the table has, and who is called from another file.
  const slot = new Map(), places = new Map()
  const stand = f => { if (!here(f) && !slot.has(f)) slot.set(f, m.table.min + slot.size) }
  for (const e of m.elements) e.all.forEach((f, i) => { if (here(f)) return; stand(f); places.set(f, [...places.get(f) ?? [], e.at + i]) })
  for (const f of first) for (const [, , g] of found[f - host].found) stand(g)
  for (const p of parts) { const inside = new Set(p.all); for (const f of p.all) for (const [, , g] of found[f - host].found) if (!inside.has(g)) stand(g) }
  const stands = [...slot.keys()], number = new Map()
  for (let i = 0; i < host; i++) number.set(i, i)
  ;[...first, ...stands].forEach((f, i) => number.set(f, host + 1 + i))
  const types = m.types.map(t => t.whole), asks = types.push(Buffer.from([0x60, 1, 0x7f, 0])) - 1
  const count = m.table.min + slot.size, table = { flag: m.table.flag, min: count, max: m.table.max === null ? null : Math.max(m.table.max, count) }
  const id = createHash('sha256').update(data).update(JSON.stringify([first, parts])).digest('hex').slice(0, 16)
  const memory = m.exports.find(e => e.kind === 2)?.name
  if (!memory) throw new Error('its memory is not exported')

  const outside = parts.map(p => { const inside = new Set(p.all); return [...new Set(p.all.flatMap(f => found[f - host].found.map(c => c[2])).filter(g => !inside.has(g)))].sort((a, b) => a - b) })
  const wanted = [...new Set(outside.flat())].filter(f => f >= host)
  // Is there nobody at its place, ask; then go on through the table.
  const standing = f => {
    const t = type(f), at = [0x41, ...sleb(slot.get(f))]
    const body = [0, ...at, 0x25, 0, 0xd1, 0x04, 0x40, 0x41, ...sleb(group(f)), 0x10, ...leb(host), 0x0b, ...Array.from({ length: m.types[t].params }, (_, i) => [0x20, ...leb(i)]).flat(), ...at, 0x11, ...leb(t), 0, 0x0b]
    return [...leb(body.length), ...body]
  }
  const one = [HEAD, section(1, leb(types.length), ...types),
    section(2, leb(host + 1), ...m.imports.map(i => i.whole), [...text('env'), ...text('host_rest'), 0, ...leb(asks)]),
    section(3, leb(first.length + stands.length), ...[...first, ...stands].map(f => leb(type(f)))),
    section(4, [1, 0x70, ...limits(table)]), section(5, m.parts.get(5))]
  if (m.parts.has(6)) one.push(section(6, m.parts.get(6)))
  one.push(section(7, leb(m.exports.length + 1 + m.globals.length + wanted.length), ...m.exports.map(e => [...text(e.name), e.kind, ...leb(e.kind === 0 ? number.get(e.index) : e.index)]),
    [...text('rest.table'), 1, 0], ...m.globals.map((_, i) => [...text('rest.g' + i), 3, ...leb(i)]), ...wanted.map(f => [...text('rest.' + f), 0, ...leb(number.get(f))])),
  section(9, leb(m.elements.length), ...m.elements.map(e => [0, 0x41, ...sleb(e.at), 0x0b, ...leb(e.all.length), ...e.all.flatMap(f => leb(number.get(f)))])))
  if (m.parts.has(12)) one.push(section(12, m.parts.get(12)))
  one.push(section(10, leb(first.length + stands.length), ...first.map(f => renumbered(m.codes[f - host], found[f - host].found, g => number.get(g))), ...stands.map(standing)))
  if (m.parts.has(11)) one.push(section(11, m.parts.get(11)))
  for (const [name, said] of m.customs) if (name === 'blood.needs' || name === 'blood.may') one.push(custom(name, said))
  const told = worn(parts.map(p => p.address))
  const files = parts.map((p, i) => {
    const from = new Map([...outside[i], ...p.all].map((f, n) => [f, n])), puts = p.all.flatMap(f => slot.has(f) ? [slot.get(f), ...places.get(f) ?? []].map(at => [at, f]) : [])
    return Buffer.concat([HEAD, section(1, leb(types.length), ...types),
      // The name of the first is in it: with one of another build it does not go together.
      section(2, leb(2 + m.globals.length + outside[i].length), [...text(id), ...text(memory), 2, ...limits(m.memory)], [...text(id), ...text('rest.table'), 1, 0x70, ...limits(table)], ...m.globals.map((g, n) => [...text(id), ...text('rest.g' + n), 3, ...g.type]),
        ...outside[i].map(f => f < host ? m.imports[f].whole : [...text(id), ...text('rest.' + f), 0, ...leb(type(f))])),
      section(3, leb(p.all.length), ...p.all.map(f => leb(type(f)))),
      section(9, leb(puts.length), ...puts.map(([at, f]) => [0, 0x41, ...sleb(at), 0x0b, 1, ...leb(from.get(f))])),
      section(10, leb(p.all.length), ...p.all.map(f => renumbered(m.codes[f - host], found[f - host].found, g => from.get(g)))), ...told?.parts[i] ? [custom('blood.worn', told.parts[i])] : []])
  })
  // Which file is for which address, what is in it as `hosts/web/ui/src/marks.ts` has it, and in which files each function is that somebody stands for.
  one.push(custom('blood.rest', JSON.stringify({ id, parts: parts.map(p => p.address), marks: files.map(markOf), groups: groups.map(g => JSON.parse(g)) })))
  if (told) one.push(custom('blood.worn', told.first))
  return { first: Buffer.concat(one), files, addresses: parts.map(p => p.address), stands: stands.length }
}

/** What the page asked of `web_kit` and heard, for `beforehand.ts`: what a third of the files of pages would have, all get with the first. `said`: for each address the notes of `style.ts`. */
export const answers = (said, together, mark) => files => {
  const groups = together.map(g => ({ is: JSON.stringify(g.length > 1 ? g : g[0]), all: new Set(g.flatMap(a => [...said.get(a)])) })), times = new Map()
  for (const g of groups) for (const n of g.all) times.set(n, (times.get(n) ?? 0) + 1)
  const at = files.map(a => JSON.stringify(a)), first = new Set([...times].filter(([, n]) => n >= Math.max(2, groups.length / 3)).map(([n]) => n))
  // One without a file of its own has all in the first.
  for (const g of groups) if (!at.includes(g.is)) for (const n of g.all) first.add(n)
  const told = all => {
    const dresses = {}
    for (const n of all) { const [is, ...rest] = JSON.parse(n), d = dresses[is] ??= { css: '', worn: [] }; if (rest.length === 1) d.css = rest[0]; else d.worn.push(rest) }
    return JSON.stringify({ mark, dresses })
  }
  return { first: told(first), parts: at.map(a => { const own = [...groups.find(g => g.is === a)?.all ?? []].filter(n => !first.has(n)); return own.length ? told(own) : null }) }
}

const TYPES = { js: 'text/javascript', wasm: 'application/wasm', html: 'text/html' }
/** Runs before all else in the page, and in the threads that it starts: keeps what every Wasm there exports, to ask it. */
const KEEPS = `self.told = []; self.kit_said = []; { const was = WebAssembly.instantiate; WebAssembly.instantiate = async (m, i) => { const r = await was(m, i); self.told.push(r.exports); return r } }
  self.ran = () => self.told.map(e => { const out = []; let i = 0; for (; 'ran' + i in e; i++) if (e['ran' + i].value) out.push(i); return [i, out] })`
const THREADS = `{ const Was = self.Worker, all = self.threads = [], own = URL.createObjectURL(new Blob([${JSON.stringify(KEEPS + "; self.addEventListener('message', e => { if (!e.data?.ran) return; e.stopImmediatePropagation(); e.ports[0].postMessage(self.ran()) })")}], { type: 'text/javascript' }))
  self.Worker = function (url, how) { const w = new Was(URL.createObjectURL(new Blob(['import ' + JSON.stringify(own) + '; import ' + JSON.stringify(String(url))], { type: 'text/javascript' })), how), end = w.terminate.bind(w); all.push(w); w.terminate = () => { all.splice(all.indexOf(w), 1); end() }; return w }
  self.all_ran = async () => [...self.ran(), ...(await Promise.all(all.map(w => new Promise(done => { const c = new MessageChannel(); c.port1.onmessage = e => done(e.data); w.postMessage({ ran: true }, [c.port2]) })))).flat()] }`

/** Opens what says of itself that it opens something, one after the other, and closes it again: a menu that somebody presses first is not to wait for its code. **Nothing else is ever pressed**: the
 *  app may have its real server behind it, and another button may send something, or delete it. Of those with the same looks three are enough. Returns how many it opened, how many of those it did
 *  not come to, and whether the page is still as it was. In a dialog nothing is pressed at all but Escape, and no arrow in a panel, where it may move a slider: only menus and lists are walked through. */
const OPENS = (most, ms) => `(async () => {
  // What slides away is closed already.
  const OPEN = ':is(#app [popover]:popover-open, #app [role=dialog], #app [role=alertdialog]):not([data-leaving], [data-leaving] *)', marked = ':is([aria-expanded=false], [aria-haspopup], [role=combobox]):not([aria-disabled=true], [disabled], [href], [aria-expanded=true])', here = location.href, ends = performance.now() + ${ms}
  const rests = async () => { for (let i = 0; i < 40 && (ui_web.page.stands || i === 0); i++) await new Promise(done => setTimeout(done, 150)) }
  const done = new Set(), looks = new Map(), key = e => e.getAttribute('data-u') ?? e.id, look = e => [e.localName, e.getAttribute('role'), e.className].join(' ')
  const next = () => [...document.querySelectorAll('#app ' + marked)].find(e => !done.has(key(e)) && (looks.get(look(e)) ?? 0) < 3 && e.checkVisibility({ visibilityProperty: true }))
  const press = async key => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true })); await rests() }
  const shut = async () => { for (let i = 0; i < 3; i++) { const open = document.querySelector(OPEN); if (!open && i) break; await press('Escape') } }
  let opened = 0, e
  while ((e = next()) && opened < ${most} && performance.now() < ends) {
    done.add(key(e)); looks.set(look(e), (looks.get(look(e)) ?? 0) + 1)
    const lists = () => [...document.querySelectorAll('#app [popover]:is([role=menu], [role=listbox]), #app [popover] :is([role=menu], [role=listbox])')].filter(x => !x.closest('[role=dialog], [role=alertdialog]')), had = new Set(lists())
    e.focus(); e.click(); opened++; await rests()
    // Whoever opens it walks through it next. No letter: that may be a shortcut of the app.
    const list = lists().find(x => !had.has(x))
    if (list) for (const key of ['ArrowDown', 'ArrowDown', 'ArrowUp', 'End', 'Home']) await press(key)
    // One in it that leads further, as a menu in a menu.
    const inside = list?.matches('[role=menu]') && [...list.querySelectorAll('[role=menuitem]' + marked)][0]
    if (inside) { done.add(key(inside)); inside.click(); await rests() }
    await shut()
    if (document.querySelector(OPEN)) return { opened, left: 0, here: true, stays: look(e) }
    if (location.href !== here) return { opened, left: 0, here: false }
  }
  let left = 0
  for (; (e = next()); left++) done.add(key(e))
  return { opened, left, here: true }
})()`

/** What comes by itself at any time, and to every page: no connection any more and then one again, and another tab and back. Without the code for it a page that is offline would stand still
 *  for what it cannot load: nothing in it could be pressed before it is online again. */
const COMES = `(async () => {
  const rests = async () => { for (let i = 0; i < 40 && (ui_web.page.stands || i === 0); i++) await new Promise(done => setTimeout(done, 150)) }
  for (const [on, name, is, to, event] of [[navigator, 'onLine', false, window, 'offline'], [navigator, 'onLine', null, window, 'online'], [document, 'hidden', true, document, 'visibilitychange'], [document, 'hidden', null, document, 'visibilitychange']]) {
    if (is === null) delete on[name]; else Object.defineProperty(on, name, { value: is, configurable: true })
    to.dispatchEvent(new Event(event)); await rests()
  }
})()`

/** What ran in each of the two until the page stood and its first work was done, at each address, wide and light and then narrow and dark. `program`: the server of the app if it has one.
 *  Then each page is taken in two ways, once as the server writes it and once as the browser makes it alone. `wider`: the addresses at which it is also looked what the page asks of `web_kit` in
 *  other widths, for which an app may show something else. */
async function ran(folder, scratch, addresses, told, program, wider) {
  let of = null
  if (program) {
    const port = await new Promise(done => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })
    const p = spawn(program, [folder, port], { stdio: 'ignore' })
    of = { url: `http://127.0.0.1:${port}`, end: () => p.kill() }
    process.on('exit', of.end)
    for (let i = 0; ; i++) { try { await fetch(of.url + '/work.js'); break } catch (e) { if (i === 100) throw new Error('the server of the app does not start', { cause: e }); await sleep(50) } }
  }
  let alone = true
  const server = createServer(async (q, a) => {
    // Wherever a page is, its files are asked for from the root; what the app asks for may lie in a folder.
    const path = q.url.split('?')[0].slice(1), n = path.includes('.') && existsSync(folder + '/' + path) ? path : path.split('/').pop(), page = q.headers['sec-fetch-dest'] === 'document'
    const name = n.includes('.') ? n : of && !(page && alone) ? null : 'index.html', data = name && (told[name] ?? (existsSync(folder + '/' + name) ? readFileSync(folder + '/' + name) : null))
    if (name || !of) { a.writeHead(data ? 200 : 404, { 'Content-Type': TYPES[name.split('.').pop()] ?? 'application/octet-stream' }); return a.end(data ?? '') }
    // Without its rules for scripts: ours are not among them.
    const parts = []
    for await (const part of q) parts.push(part)
    const { host, connection, 'accept-encoding': _, ...headers } = q.headers, r = await fetch(of.url + q.url, { method: q.method, headers, body: parts.length ? Buffer.concat(parts) : undefined, redirect: 'manual' })
    a.writeHead(r.status, Object.fromEntries([...r.headers].filter(([k]) => !['content-security-policy', 'content-length', 'content-encoding', 'transfer-encoding', 'connection'].includes(k))))
    a.end(Buffer.from(await r.arrayBuffer()))
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  const said = new Map(addresses.map(a => [a, new Set()]))
  const all = Object.fromEntries(Object.keys(told).map(n => [n, new Map(addresses.map(a => [a, new Set()]))])), sizes = Object.entries(told).map(([n, data]) => [n, read(data).codes.length])
  try {
    for (const width of [1200, 390, 768, 430, 1024]) {
      const more = width !== 1200 && width !== 390
      const b = await open('about:blank', scratch, { width })
      try {
        await b.tell('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: width === 390 ? 'dark' : 'light' }] })
        // On a slow machine what moves is asked at other times, and some of it goes another way.
        if (width === 390) await b.tell('Emulation.setCPUThrottlingRate', { rate: 4 })
        await b.tell('Page.addScriptToEvaluateOnNewDocument', { source: KEEPS + '\n' + THREADS })
        // The first is opened once more, as by somebody who comes back: then there is what the app kept.
        const visit = async address => {
          // The app may lead on to another address, so that does not tell whether it is the new page.
          await b.js("window['was here'] = true")
          await b.tell('Page.navigate', { url: `http://127.0.0.1:${server.address().port}${address}` })
          await b.until("!window['was here'] && window.ui_web?.page.tree", address)
          // What begins by itself, like a picture that comes or something that moves, belongs to it.
          await sleep(width === 390 ? 1000 : 600)
          if (!more) {
            await b.js(COMES)
            const { opened, left, here, stays } = await b.js(OPENS(40, 30_000))
            if (stays) console.log(`${address}: Escape does not close what this opens, so the rest was not tried: ${stays}`)
            if (left || !here) console.log(`${address}: ${here ? `${left} more things could be opened` : 'something that says it opens led to another page'}, after ${opened} at ${width}`)
          }
          for (const n of await b.js('kit_said.map(n => JSON.stringify(n))')) said.get(address).add(n)
          if (more) return
          const lists = await b.js('all_ran()')
          for (const [name, size] of sizes) { const found = lists.filter(l => l[0] === size); if (!found.length) throw new Error(name + ' did not run at ' + address); for (const [, ran] of found) ran.forEach(i => all[name].get(address).add(i)) }
        }
        // A thread that ended before it told what ran in it: the page is opened again.
        const visited = async (address, more = 2) => { try { await visit(address) } catch (e) { if (!e.gone || !more) throw e; await visited(address, more - 1) } }
        for (alone of of ? [true, false] : [true]) for (const address of more ? wider : [addresses[0], ...addresses]) await visited(address)
      } finally { await b.close() }
    }
  } finally { server.close(); of?.end() }
  return { all, said }
}

if (process.argv[1].endsWith('split.mjs')) {
  const [, , folder, scratch, program, ...asked] = process.argv, groups = asked.map(a => a.split(',')), addresses = groups.flat(), files = ['web_kit.wasm', 'app.wasm'].filter(n => existsSync(folder + '/' + n)), whole = Object.fromEntries(files.map(n => [n, readFileSync(folder + '/' + n)]))
  if (!addresses.length) { for (const n of files) writeFileSync(folder + '/' + n, named(whole[n])); process.exit() }
  const { all: lists, said } = await ran(folder, scratch, addresses, Object.fromEntries(files.map(n => [n, telling(whole[n])])), program === '-' ? null : program, groups.map(g => g[0]))
  // For the pages that are written beforehand: each asks for its part from the beginning.
  const parts = {}
  for (const n of files) {
    const { first, files: others, addresses, stands } = split(whole[n], lists[n], groups, n === 'app.wasm' && files[0] === 'web_kit.wasm' ? answers(said, groups, markOf(readFileSync(folder + '/web_kit.wasm'))) : undefined)
    // A browser makes no larger one at once on the thread of the page, and that has to be possible if something of it is wanted before it is there.
    if (others.some(o => o.length > 8 << 20)) throw new Error(`${n}: one of its parts is larger than 8 MB`)
    writeFileSync(folder + '/' + n, first)
    others.forEach((o, i) => writeFileSync(`${folder}/${n.replace('.wasm', '')}.${i}.wasm`, o))
    parts[n] = others.map((o, i) => ({ pages: [addresses[i] ?? []].flat(), mark: markOf(o) }))
    const own = others.filter((_, i) => addresses[i] !== null).map(o => o.length >> 10).sort((a, b) => a - b)
    console.log(`${n}: ${first.length >> 10} KB for all, with ${stands} that stand for others; ${own.length ? `for ${own.length} pages or groups of them from ${own[0]} to ${own.at(-1)} KB, most of them under ${own[Math.floor(own.length * 0.8)] + 1}; ` : ''}the rest ${addresses.at(-1) === null ? others.at(-1).length >> 10 : 0} KB`)
  }
  writeFileSync(folder + '/parts.json', JSON.stringify(parts))
  process.exit()
}
