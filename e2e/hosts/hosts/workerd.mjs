// node workerd.mjs WORKER.js APP.wasm PORT MS D1|DO: workerd with data of its own on this machine, by the Miniflare that the variable MINIFLARE names (its dist/src/index.js, version 5).
import { readFileSync } from 'node:fs'
const { Miniflare, convertV4MiniflareOptions } = await import(process.env.MINIFLARE)
const [js, wasm, port, ms, USE] = process.argv.slice(2)
// Without `cf: false` it asks Cloudflare where this machine is.
const all = new Miniflare(convertV4MiniflareOptions({ cf: false, host: '127.0.0.1', port: Number(port), workers: [{ name: 'main', compatibilityDate: '2026-12-20',
  d1Databases: ['DB'], kvNamespaces: ['CACHED'], r2Buckets: ['FILES'], durableObjects: { JOTS: { className: 'Jots', useSQLite: true } }, bindings: { USE, SLOW: Number(ms), GREETING: process.env.GREETING, SECRET: process.env.SECRET, WITHOUT: process.env.WITHOUT ?? '' },
  modules: [{ type: 'ESModule', path: 'worker.js', contents: readFileSync(js, 'utf8') }, { type: 'CompiledWasm', path: 'app.wasm', contents: readFileSync(wasm) }] }] }))
await all.ready
const db = await all.getD1Database('DB')
for (const table of ['jots (id integer primary key, text text not null unique)', 'counts (name text primary key, n integer not null)']) await db.exec('create table if not exists ' + table)
