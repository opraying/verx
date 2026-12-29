// Native-process host for guest_complex: same guest, same materializer as
// the browser host, plain-object widgets here. Scripted session with
// assertions: add+save, context menu, actions menu, help popover, chord,
// fetch — each answer crosses the ABI as an event or a delivered command.
import { readFileSync } from 'node:fs'
import { TreeHost } from './materialize.js'
import { plainBackend } from './plain-backend.js'
import { loadGuest, settle } from './guest.js'

const file = process.argv[2] ?? 'guest.wasm'
const guest = await loadGuest(new Uint8Array(readFileSync(file)))
const rootEl = { el: { tag: 'root', style: {}, text: '', value: '', checked: false, disabled: false, children: [], parent: null }, textTarget: null, inputTarget: null }
rootEl.textTarget = rootEl.el
const tree = new TreeHost(plainBackend, rootEl, {})

let savedTitles = null
let savedImageHex = ''
const performCmd = async (cmd) => {
  if (cmd.type === 'http') {
    try {
      const headers = {}
      if (cmd.headers) { const i = cmd.headers.indexOf(':'); if (i > 0) headers[cmd.headers.slice(0, i).trim()] = cmd.headers.slice(i + 1).trim() }
      const r = await fetch(cmd.url, { method: cmd.method, body: cmd.body || undefined, headers })
      return { tag: 4, text: `${r.status}\n${await r.text()}` }
    } catch { return { tag: 4, text: '0\n(fetch failed)' } }
  }
  if (cmd.type === 'saveimg') { savedImageHex = cmd.hex; await new Promise((r) => setTimeout(r, 10)); return { tag: 3, text: '' } }
  if (cmd.type === 'save') {
    savedTitles = [...cmd.titles]
    await new Promise((r) => setTimeout(r, 30))
    return { tag: 2, text: String(cmd.titles.length) }
  }
  const r = await (await fetch(cmd.url)).json()
  return { tag: 1, text: r?.title ?? '(no title in response)' }
}
const pump = async () => {
  await settle(guest, (lines) => tree.apply(lines), performCmd)
  while (tree.retiredPending.length) {
    const pending = tree.retiredPending.splice(0)
    for (const n of pending) guest.event(n, 14)
    await settle(guest, (lines) => tree.apply(lines), performCmd)
  }
}
const label = (r) => r.props.text ?? r.props.title ?? r.props.value
const status = () => tree.allText().find((t) => /open, .* saved/.test(t)) ?? '(no status)'
const check = (what, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}: ${status()}`); if (!ok) process.exitCode = 1 }
const byLabel = (kind, text) => tree.find((r) => r.kind === kind && label(r) === text)
const press = async (rec) => { guest.event(rec.id, 1); await pump() }

await pump()
check('initial seed renders', status() === '10 open, 0 saved, ready')

const field = tree.find((r) => r.kind.startsWith('ui:text_field'))
guest.event(field.id, 2, 0, 0, 'Buy oat milk')
await pump()
await press(byLabel('ui:button', 'Add'))
check('add + async save delivered', status() === '11 open, 13 saved, saved' && savedTitles?.length === 13 && savedTitles.at(-1) === 'Buy oat milk')

const first = tree.find((r) => label(r) === 'Task 1')
const p = tree.absPos(first.id)
guest.event(0, 11, p.x + (first.frame?.w ?? 0) / 2, p.y + (first.frame?.h ?? 0) / 2)
await pump()
const ctx = tree.pendingMenu
check('context menu asked', !!ctx?.context && ctx.items.some((i) => i.id === 'flip'))
if (ctx) { guest.event(ctx.node, 9, 0, 0, 'flip'); await pump() }
check('context flip reopened Task 1', status().startsWith('12 open'))

await press(byLabel('ui:menu_button', 'Actions'))
const menu = tree.pendingMenu
check('actions menu opened', !menu.context && menu.items.some((i) => i.id === 'finish'))
if (menu) { guest.event(menu.node, 8, 0, 0, 'finish'); await pump() }
check('menu finish marked all done', status().startsWith('0 open'))

await press(byLabel('ui:button', 'Help'))
const pop = tree.find((r) => r.kind === 'ui:popover')
check('help popover floated', !!pop?.float && tree.allText().includes('Enter adds the task'))
guest.event(0, 13)
await pump()
for (const now of [16, 80, 200, 400]) { guest.event(0, 12, now); await pump() }
const popAfter = tree.find((r) => r.kind === 'ui:popover')
check('help popover closed by dismiss', !popAfter?.float)

guest.event(field.id, 2, 0, 0, 'draft to clear')
await pump()
guest.event(0, 6, 0, 0, 'cmd+backspace')
await pump()
const fieldAfter = tree.find((r) => r.kind.startsWith('ui:text_field'))
check('chord cleared the draft', (fieldAfter?.props.value ?? '') === '')

await press(byLabel('ui:button', 'Fetch title'))
check('fetch + save round trip', status().startsWith('1 open, 14 saved') && savedTitles?.length === 14 && savedTitles.at(-1).includes('quis ut nam'))
console.log('last titles:', savedTitles?.slice(-2).join(' | '))
guest.close()
