// Native-process host for guest_sqlite. The guest owns a real SQLite
// database (bsqlite, in-memory volume); this host only materializes ops,
// runs the declared HTTP command, and stores/restores whole-database
// image bytes. The restart step is the point: a brand-new guest instance
// gets the saved image back and finds every row, migration included.
import { readFileSync } from 'node:fs'
import { TreeHost } from './materialize.js'
import { plainBackend } from './plain-backend.js'
import { loadGuest, settle } from './guest.js'

const file = process.argv[2] ?? 'guest.wasm'
const bytes = new Uint8Array(readFileSync(file))
let savedImageHex = ''

function makeHost(guest) {
  const rootEl = { el: { tag: 'root', style: {}, text: '', value: '', checked: false, disabled: false, children: [], parent: null }, textTarget: null, inputTarget: null }
  rootEl.textTarget = rootEl.el
  const tree = new TreeHost(plainBackend, rootEl, {})
  const performCmd = async (cmd) => {
    if (cmd.type === 'http') {
      try {
        const headers = {}
      if (cmd.headers) { const i = cmd.headers.indexOf(':'); if (i > 0) headers[cmd.headers.slice(0, i).trim()] = cmd.headers.slice(i + 1).trim() }
      const r = await fetch(cmd.url, { method: cmd.method, body: cmd.body || undefined, headers })
        return { tag: 4, text: `${r.status}\n${await r.text()}` }
      } catch { return { tag: 4, text: '0\n(fetch failed)' } }
    }
    if (cmd.type === 'saveimg') {
      savedImageHex = cmd.hex
      await new Promise((r) => setTimeout(r, 10))
      return { tag: 3, text: '' }
    }
    return { tag: 3, text: '' }
  }
  const pump = async () => {
    await settle(guest, (lines) => tree.apply(lines), performCmd)
    while (tree.retiredPending.length) {
      const pending = tree.retiredPending.splice(0)
      for (const n of pending) guest.event(n, 14)
      await settle(guest, (lines) => tree.apply(lines), performCmd)
    }
  }
  return { tree, pump }
}

const label = (r) => r.props.text ?? r.props.title ?? r.props.value
const check = (what, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what} ${extra}`); if (!ok) process.exitCode = 1 }

// --- first instance: seed, insert, migrate, HTTP ---
let guest = await loadGuest(bytes)
let host = makeHost(guest)
let tree = host.tree
await host.pump()

const byLabel = (text) => tree.find((r) => label(r) === text)
await guest.event(byLabel('Reload notes').id, 1), await host.pump()
check('seed rows loaded from guest SQLite', tree.allText().includes('Settle the host protocol') && tree.allText().includes('Draw it with AppKit'), tree.allText().join(' | '))

const field = tree.find((r) => r.kind.startsWith('ui:text_field'))
guest.event(field.id, 2, 0, 0, 'Buy oat milk')
await host.pump()
guest.event(byLabel('Add').id, 1)
await host.pump()
check('insert committed inside guest', tree.allText().includes('Buy oat milk'))
check('database image crossed to host', savedImageHex.length > 0 && Buffer.from(savedImageHex.slice(0, 32), 'hex').toString('latin1') === 'SQLite format 3\0', `image hex chars=${savedImageHex.length}`)

guest.event(byLabel('Migrate to v2').id, 1)
await host.pump()
check('ALTER+UPDATE migration in guest', tree.allText().some((t) => t.includes('[v2]')), tree.allText().filter((t) => t.includes('[')).join(' | '))

guest.event(byLabel('POST /posts').id, 1)
await host.pump()
const httpText = tree.allText().find((t) => t.startsWith('HTTP ')) ?? ''
check('HTTP round trip (status+body)', httpText.startsWith('HTTP 201') && httpText.includes('from guest sqlite demo'), httpText.slice(0, 90))
guest.close()

// --- second instance: restore the exact image bytes, rows are back ---
guest = await loadGuest(bytes)
host = makeHost(guest)
tree = host.tree
await host.pump()
guest.event(0, 20, 0, 0, savedImageHex)
guest.event(0, 21)
await host.pump()
check('restart restored rows from image', tree.allText().includes('Buy oat milk [v2]') && tree.allText().includes('Settle the host protocol [v2]'), tree.allText().join(' | '))
guest.close()
