// What the user does to the words of fields: write over them, undo, drop words, paste a picture. `node edits.mjs URL FOLDER` with the address of the gallery, `scripts/web.py test`.
// Nothing is copied or cut by keys: the clipboard of a Chrome without a window is that of whoever runs this. How a browser pastes words is its own; what we hear of it is made up here.
import assert from 'node:assert/strict'
import { open, run, sleep } from './browser.mjs'

const [url, folder] = process.argv.slice(2)
const b = await open(url, folder), LINE = `document.querySelector('input[aria-label="Name"]')`, AREA = `document.querySelector('textarea[aria-label="Note"]')`
const command = (key, vk, does, modifiers = 4) => b.tell('Input.dispatchKeyEvent', { type: 'keyDown', key, code: 'Key' + key.toUpperCase(), windowsVirtualKeyCode: vk, modifiers, commands: [does] })
/** All the field says from now on, and what is in it once the app has answered. */
const during = async (field, act) => {
  await b.js(`(e => { window.heard = []; e.oninput = () => heard.push(e.value) })(${field})`)
  await act()
  await sleep(250)
  return b.js(`(e => { e.oninput = null; return { heard, value: e.value } })(${field})`)
}
const write = async (field, words) => { await b.press(field); await b.js(`${field}.select()`); await b.tell('Input.insertText', { text: words }); await sleep(150) }
const drop = async (field, words) => {
  const at = await b.js(`(r => ({ x: r.right - 8, y: r.y + r.height / 2 }))(${field}.getBoundingClientRect())`)
  for (const type of ['dragEnter', 'dragOver', 'drop']) await b.tell('Input.dispatchDragEvent', { type, ...at, data: { items: [{ mimeType: 'text/plain', data: words }], dragOperationsMask: 1 } })
}
/** The event a browser sends before it pastes; true if we leave it to the browser. */
const pasted = (field, words, picture) => b.js(`(e => { const d = new DataTransfer(); ${words ? `d.setData('text/plain', ${JSON.stringify(words)});` : ''} ${picture ? `d.items.add(new File(['x'], 'image.png', { type: 'image/png' }));` : ''} return e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) })(${field})`)

await run(b, Object.fromEntries([['a field of one line', LINE, 'one two'], ['a field of many', AREA, 'one\ntwo']].map(([what, field, dropped]) => [`${what}: written over, undone, words dropped, and a picture takes nothing`, async () => {
  await b.js("ui_web.page.history.open(new URL('/input', location.href).href)")
  await b.until(field)
  await write(field, 'hello')
  await b.js(`${field}.select()`)
  const over = await during(field, () => b.tell('Input.insertText', { text: 'two 👋🏽' })), lines = 'two 👋🏽'
  assert.deepEqual([over.heard, over.value], [[lines], lines])
  const back = await during(field, () => command('z', 90, 'undo')), again = await during(field, () => command('z', 90, 'redo', 12))
  assert.deepEqual([back.heard, back.value, again.heard, again.value], [['hello'], 'hello', [lines], lines])
  await b.js(`${field}.select()`)
  const picture = await during(field, () => pasted(field, '', true)), left = await pasted(field, 'words', true)
  assert.deepEqual([picture.heard, picture.value, left], [[], lines, true])
  await write(field, 'hello ')
  const after = await during(field, () => drop(field, 'one\r\ntwo'))
  assert.deepEqual([after.heard, after.value], [['hello ' + dropped], 'hello ' + dropped])
  const long = 'line ä 😀 of words '.repeat(12_000)
  // The note has a limit of its own.
  const roomy = field === LINE ? LINE : `document.querySelector('textarea[aria-label="Message"]')`
  await write(roomy, 'hello')
  await b.js(`${roomy}.select()`)
  const much = await during(roomy, () => b.tell('Input.insertText', { text: long }))
  assert.deepEqual([much.heard.length, much.value.length], [1, long.length])
}])), folder)