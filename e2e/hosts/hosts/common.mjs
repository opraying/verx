// What the checks of the hosts have in common. However one ends, well, by a mistake, told to or because it hangs, what it began ends with it.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let bad = 0, all = 0, last = 'nothing', late
const begun = new Set(), folders = []
const text = x => JSON.stringify(x, (_, v) => typeof v === 'bigint' ? Number(v) : v)
export const is = (name, got, want) => { all++; last = name; if (text(got) !== text(want)) { bad++; console.log('WRONG', name, '\n  got ', text(got), '\n  want', text(want)) } }
export const wrongs = () => bad
export const rest = ms => new Promise(done => setTimeout(done, ms))
export const until = async (f, ms = 15000) => { for (const from = Date.now(); !f() && Date.now() - from < ms;) await rest(20) }
export const free = () => new Promise(done => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })
/** A folder that goes at the end. */
export const folder_for = name => { const dir = mkdtempSync(join(tmpdir(), name + '-')); folders.push(dir); return dir }

const end_all = pid => { for (const p of [-pid, pid]) try { process.kill(p, 'SIGKILL') } catch {} }
/** Runs a program in a group of its own, so that what it begins ends with it. */
export function run(words, o = {}) {
  const program = spawn(words[0], words.slice(1), { ...o, detached: true }), { pid } = program
  if (pid) { begun.add(pid); program.on('exit', () => { try { process.kill(-pid, 'SIGKILL') } catch {} begun.delete(pid) }) }
  return program
}

/** One that was begun by another, in a group of its own: it ends with the rest, or when what this returns is called. After that its number may be that of a stranger. */
export const ends_too = pid => { begun.add(pid); return () => { end_all(pid); begun.delete(pid) } }

/** This part has five minutes, from now on. */
export function part(name) {
  clearTimeout(late)
  late = setTimeout(() => { console.log(`STUCK ${name}: five minutes are over, and the last that was looked at is "${last}"`); process.exit(3) }, 300_000)
}
/** Says how many were right, and ends. */
export function finish(on = '') { console.log(all - bad + ' of ' + all + on); process.exit(bad ? 1 : 0) }

for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) process.on(signal, () => { console.log(`told to end after "${last}"`); process.exit(code) })
process.on('exit', () => {
  for (const pid of begun) end_all(pid)
  for (const dir of folders) rmSync(dir, { recursive: true, force: true })
})
