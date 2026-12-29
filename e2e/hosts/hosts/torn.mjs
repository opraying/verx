// node|bun torn.mjs: a folder of files whose program is killed, or whose disk fails, in the middle of a change. As data/blobs/torn_tests.blood does for the one of Blood.
import { mkdirSync, readdirSync, writeSync } from 'node:fs'
import * as real from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { kept } from '../../../server/guest/hosts/folder.ts'
import { finish, folder_for, is, part, rest, run, until } from './common.mjs'

const LONG = 4_000_000, ALWAYS = { is: 'Always' }, MOST = 8_388_608n
const put = (files, key, bytes) => files.write(key, 'a/b', ALWAYS, bytes)
const halves = dir => readdirSync(dir).filter(n => n.includes('.blood-tmp-'))

// torn.mjs write DIR: writes one after the other, each full of its number, and says so when it is told that it is there.
if (process.argv[2] === 'write') {
  const files = kept(process.argv[3])
  for (let n = 1; ; n++) { await put(files, 'a', new Uint8Array(new Uint32Array(LONG / 4).fill(n).buffer)); writeSync(1, n + '\n') }
}

const top = folder_for('torn')
let made = 0
const new_dir = () => { const dir = join(top, 'd' + made++); mkdirSync(dir); return dir }

part('killed while it writes')
let torn = 0
for (let i = 0; i < 10 || i < 60 && !torn; i++) {
  const dir = new_dir(), program = run([process.execPath, fileURLToPath(import.meta.url), 'write', dir], { stdio: ['ignore', 'pipe', 'inherit'] })
  let said = ''
  program.stdout.on('data', d => { said += d })
  const ended = new Promise(done => program.on('close', done))
  await until(() => said || program.exitCode !== null, 60000)
  // Some at any time, the others as soon as there is half a file.
  if (i % 3 === 0) await rest(Math.random() * 100); else for (let n = 0; n < 2000 && !halves(dir).length; n++) await rest(1)
  program.kill('SIGKILL')
  await ended
  const last = Number(said.trim().split('\n').at(-1))
  if (halves(dir).length) torn++
  try {
    const { bytes } = await kept(dir).read('a', 0n, MOST), all = new Uint32Array(bytes.slice().buffer), n = all[0]
    is('killed: the last one it told of, or the next, and whole', [last > 0 && (n === last || n === last + 1), bytes.length, all.every(x => x === n), halves(dir)], [true, LONG, true, []])
  } catch (e) { is('killed: it opens', String(e), '') }
}
is('it was killed in the middle at least once', torn > 0, true)

/** Fails at the `stop`th thing that it does, 0 for never. If the program is `gone` then, nothing after it is done either, not even what tidies up. */
function failing(dir, stop, gone) {
  const d = { did: 0, unflushed: false, unlisted: false, early: false }
  const step = () => { d.did++; if (stop && (d.did === stop || gone && d.did > stop)) throw Object.assign(new Error('ENOSPC: there is no room'), { code: 'ENOSPC' }) }
  d.disk = {
    async open(path, ...how) {
      step()
      const file = await real.open(path, ...how)
      return {
        async writeFile(bytes) {
          const half = bytes.length >> 1
          step()
          d.unflushed = true
          await file.write(bytes, 0, half, 0)
          step()
          await file.write(bytes, half, bytes.length - half, half)
        },
        async sync() { step(); await file.sync(); if (path === dir) d.unlisted = false; else d.unflushed = false },
        close: () => file.close(),
      }
    },
    async rename(from, to) { step(); await real.rename(from, to); d.early ||= d.unflushed; d.unlisted = true },
    async unlink(path) { step(); await real.unlink(path); d.unlisted = true },
  }
  return d
}

const OLD = Buffer.from('old'.repeat(3000)), NEW = Buffer.from('newer'.repeat(4000))
const DOING = { write: files => put(files, 'a', NEW), remove: files => files.remove('a') }
/** What is under a name, and that what is known of it is the same. */
async function there(files, key) {
  const piece = await files.read(key, 0n, MOST), info = await files.head(key)
  if (JSON.stringify(piece?.info ?? null, (_, v) => typeof v === 'bigint' ? String(v) : v) !== JSON.stringify(info, (_, v) => typeof v === 'bigint' ? String(v) : v)) return 'known as another'
  if (!piece) return 'none'
  const text = Buffer.from(piece.bytes).toString()
  return text === String(OLD) ? 'old' : text === String(NEW) ? 'new' : 'neither'
}
for (const gone of [true, false]) {
  part(gone ? 'stopped at each step' : 'failed at each step')
  for (const [what, had] of [['write', true], ['write', false], ['remove', true]]) {
    const before = had ? 'old' : 'none', after = what === 'write' ? 'new' : 'none', seen = { [before]: 0, [after]: 0 }
    for (let stop = 1; ; stop++) {
      const dir = new_dir(), first = kept(dir), name = `${what}, ${had ? 'one was there' : 'none was there'}, ${gone ? 'stopped' : 'failed'} at ${stop}`
      if (had) await put(first, 'a', OLD)
      await put(first, 'other', OLD)
      const d = failing(dir, stop, gone), files = kept(dir, d.disk)
      const told = await DOING[what](files).then(() => true, () => false)
      if (!gone) is(name + ': nothing half is left, and it knows what there is', [halves(dir), await there(files, 'a') === await there(kept(dir), 'a')], [[], true])
      const next = kept(dir), now = await there(next, 'a')
      is(name, [now === after || !told && now === before, await there(next, 'other'), halves(dir)], [true, 'old', []])
      seen[now]++
      if (d.did < stop) { is(name + ': it was told', told, true); break }
      if (!gone) is(name + ': it goes on', [await put(files, 'a', NEW).then(() => there(files, 'a')), await there(kept(dir), 'a')], ['new', 'new'])
    }
    is(`${what}: it was stopped before and after`, [seen[before] >= (what === 'write' ? 4 : 1), seen[after] >= 2], [true, true])
  }
}

part('in which order')
for (const what of ['write', 'remove']) {
  const dir = new_dir()
  await put(kept(dir), 'a', OLD)
  const d = failing(dir, 0, false)
  await DOING[what](kept(dir, d.disk))
  is(what + ': on the disk before it is in place, and in place for good before anybody is told', [d.did > 0, d.unflushed, d.early, d.unlisted], [true, false, false, false])
}
finish(' on what is cut off')
