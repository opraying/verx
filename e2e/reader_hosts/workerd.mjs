// node workerd.mjs WORKER.js APP.wasm: the Worker in workerd on this machine, by the Miniflare that the variable MINIFLARE names (its dist/src/index.js, version 5). READER_DB is a folder here.
import { readFileSync } from 'node:fs'
const { Miniflare, convertV4MiniflareOptions } = await import(process.env.MINIFLARE)
const [js, wasm] = process.argv.slice(2), { FAKE, READER_PORT, READER_DB, READER_LIST_SECONDS } = process.env, compatibilityDate = '2026-12-20'
// All that the Worker asks for goes through this one, and nothing leaves this machine. As a function here in Node it would not hear when the Worker breaks something off.
const out = `const REAL = 'https://hn.algolia.com/'
export default { fetch: (r, { FAKE }) => { if (!r.url.startsWith(REAL)) throw new Error('not to ' + r.url); return fetch(FAKE + '/' + r.url.slice(REAL.length), { method: r.method, headers: r.headers, redirect: 'manual' }) } }`
// Without `cf: false` it asks Cloudflare where this machine is.
const all = new Miniflare({ ...convertV4MiniflareOptions({ cf: false, host: '127.0.0.1', port: Number(READER_PORT), workers: [
  { name: 'main', compatibilityDate, kvNamespaces: ['CACHED'], outboundService: 'out', bindings: READER_LIST_SECONDS ? { READER_LIST_SECONDS } : {},
    modules: [{ type: 'ESModule', path: 'worker.js', contents: readFileSync(js, 'utf8') }, { type: 'CompiledWasm', path: 'app.wasm', contents: readFileSync(wasm) }] },
  { name: 'out', compatibilityDate, bindings: { FAKE }, modules: [{ type: 'ESModule', path: 'out.js', contents: out }] }] }), resourcePersistencePath: READER_DB })
await all.ready
// Miniflare has a listener of its own, which ends this before all is put away.
for (const signal of ['SIGINT', 'SIGTERM']) process.removeAllListeners(signal).on(signal, async () => { await all.dispose(); process.exit(0) })
