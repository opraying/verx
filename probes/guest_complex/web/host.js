// Browser MVP host: load the guest module named by ?module= (default
// guest.wasm), materialize its HostOps as DOM, and pipe every interaction
// back in. Swapping the module file is the whole "update" — this file and
// materialize.js do not change between guest versions.
import { TreeHost } from './materialize.js'
import { domBackend } from './dom-backend.js'
import { loadGuest, settle } from './guest.js'

const params = new URLSearchParams(location.search)
const moduleName = params.get('module') ?? 'guest.wasm'
const status = document.getElementById('status')
const rootEl = document.getElementById('app')
rootEl.style.width = '420px'
rootEl.style.height = '360px'

let guest = null
let tree = null
let busy = Promise.resolve()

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
    try { localStorage.setItem('guest_sqlite_image', cmd.hex) } catch { /* node host variant below */ }
    return { tag: 3, text: '' }
  }
  if (cmd.type === 'save') {
    try { localStorage.setItem('guest_complex_titles', JSON.stringify(cmd.titles)) } catch { /* storage unavailable: still answer */ }
    await new Promise((r) => setTimeout(r, 60))
    return { tag: 2, text: String(cmd.titles.length) }
  }
  try {
    const r = await (await fetch(cmd.url)).json()
    return { tag: 1, text: r?.title ?? '(no title in response)' }
  } catch { return { tag: 1, text: '(fetch failed)' } }
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { hooks.dismiss(0); return }
  if ((e.metaKey || e.ctrlKey) && e.key === 'Backspace') {
    e.preventDefault()
    hooks.chord('cmd+backspace')
  }
})

function pump() {
  busy = busy.then(() => settle(guest, (lines) => tree.apply(lines), performCmd))
    .catch((err) => { status.textContent = `error: ${err.message}` })
  return busy
}

const hooks = {
  press(node) { guest.event(node, 1); pump() },
  edit(node, text) { guest.event(node, 2, 0, 0, text); pump() },
  bool(node, v) { guest.event(node, 3, v); pump() },
  key(node, k) { guest.event(node, 5, 0, k); pump() },
  focus(node) { guest.event(node, 4); pump() },
  chord(s) { guest.event(0, 6, 0, 0, s); pump() },
  dismiss(_node) { guest.event(0, 13); pump() },
  choice(node, id, context) { guest.event(node, context ? 9 : 8, 0, 0, id); pump() },
  contextAsk(x, y) { guest.event(0, 11, x, y); pump() },
  retired(node) { guest.event(node, 14); pump() },
}

try {
  const bytes = await (await fetch(moduleName)).arrayBuffer()
  guest = await loadGuest(new Uint8Array(bytes))
  const root = { dom: rootEl, textTarget: rootEl, inputTarget: null }
  domBackend.rootEl = rootEl
  tree = new TreeHost(domBackend, root, hooks)
  await settle(guest, (lines) => tree.apply(lines), performCmd)
  status.textContent = `guest ${moduleName} running (abi ${guest.abi}, zero imports)`
} catch (err) {
  status.textContent = `failed to start: ${err.message}`
  throw err
}
