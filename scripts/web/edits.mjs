// What the user does to the words of fields: write over them, undo, drop words, paste a picture. `node edits.mjs URL FOLDER` with the address of the gallery, `scripts/web.py test`.
// Only on Linux something is copied, cut and pasted by keys: a Chrome without a window has a clipboard of its own there. Elsewhere it is that of whoever runs this, and how a browser pastes words is its own; what we hear of it is made up here.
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

const byKeys = (field, dropped) => async () => {
  await b.js("ui_web.page.history.open(new URL('/input', location.href).href)")
  await b.until(field)
  const part = (from, to) => b.js(`${field}.setSelectionRange(${from}, ${to})`)
  const cut = () => command('x', 88, 'cut', 2), copy = () => command('c', 67, 'copy', 2), paste = () => command('v', 86, 'paste', 2)
  const same = (got, value) => { assert.equal(got.value, value); assert.equal(got.heard.at(-1), value) }
  // Nothing has been copied yet: Chrome may say again what is there.
  await write(field, 'hello')
  if (field === LINE) {
    const none = await during(field, paste)
    assert.deepEqual([none.heard.filter(v => v !== 'hello'), none.value], [[], 'hello'])
  }
  await part(1, 3)
  same(await during(field, cut), 'hlo')
  await part(3, 3)
  same(await during(field, paste), 'hloel')
  same(await during(field, () => command('z', 90, 'undo', 2)), 'hlo')
  // Lines, with the ends that Windows has, and looks, as from another page.
  await b.js(`(e => { const own = d => { d.preventDefault(); d.stopImmediatePropagation(); d.clipboardData.setData('text/plain', 'one\\r\\ntwo'); d.clipboardData.setData('text/html', '<b>one</b><br>two') }; addEventListener('copy', own, { capture: true, once: true }) })()`)
  await b.js(`${field}.select()`)
  await copy()
  same(await during(field, paste), dropped)
  same(await during(field, () => command('z', 90, 'undo', 2)), 'hlo')
}

const FIELDS = [['a field of one line', LINE, 'one two'], ['a field of many', AREA, 'one\ntwo']]
await run(b, Object.fromEntries([...FIELDS.map(([what, field, dropped]) => [`${what}: written over, undone, words dropped, and a picture takes nothing`, async () => {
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
}]), ['a picture or a file that is pasted or let go in the field of a chat goes along, and words stay in the field', async () => {
  await b.js("ui_web.page.history.open(new URL('/chat', location.href).href)")
  const field = "[...document.querySelectorAll('textarea')].find(e => e.placeholder === 'Ask something')", gone = "[...document.querySelectorAll('[role=list][aria-label=Attachments] button')].map(e => e.getAttribute('aria-label')).join()"
  await b.until(field)
  await write(field, 'look')
  const send = (kind, name, type, words) => b.js(`(e => { const d = new DataTransfer(), r = e.getBoundingClientRect(), at = { bubbles: true, cancelable: true, composed: true, clientX: r.x + 5, clientY: r.y + 5 }; if (${JSON.stringify(words)}) d.setData('text/plain', ${JSON.stringify(words)}); d.items.add(new File(['x'], '${name}', { type: '${type}' })); return e.dispatchEvent('${kind}' === 'paste' ? new ClipboardEvent('paste', { clipboardData: d, ...at }) : new DragEvent('${kind}', { dataTransfer: d, ...at })) })(${field})`)
  const first = await during(field, () => send('paste', 'image.png', 'image/png', ''))
  assert.deepEqual([first.heard, first.value, await b.js(gone)], [[], 'look', 'Remove image.png'])
  // A file has its name beside it as words, and is a file all the same.
  await send('paste', 'plan b.pdf', 'application/pdf', 'plan b.pdf'); await sleep(250)
  assert.equal(await b.js(gone), 'Remove image.png,Remove plan b.pdf')
  assert.equal(await send('dragover', 'c.txt', 'text/plain', ''), false)
  const let_go = await during(field, () => send('drop', 'c.txt', 'text/plain', ''))
  assert.deepEqual([let_go.heard, let_go.value, await b.js(gone)], [[], 'look', 'Remove image.png,Remove plan b.pdf,Remove c.txt'])
  // What a spreadsheet copies has a picture beside the words.
  assert.equal(await send('paste', 'image.png', 'image/png', '1 2'), true)
}], ['a copied answer has its HTML beside it, and no marks of Markdown', async () => {
  await b.js("ui_web.page.history.open(new URL('/chat', location.href).href)")
  const button = "document.querySelector('[role=group][aria-label^=\"The answer of\"] button')"
  await b.until(button)
  // The real clipboard is that of whoever runs this.
  await b.js("window.put = []; navigator.clipboard.write = async all => { for (const i of all) put.push(await (await i.getType('text/plain')).text(), await (await i.getType('text/html')).text()) }; navigator.clipboard.writeText = async t => { put.push(t) }; 0")
  await b.press(button); await b.until('put.length')
  const [text, html, ...more] = await b.js('put')
  assert.equal(more.length, 0); assert.ok(!text.includes('**') && /<(p|ul|ol)>/.test(html), text + html)
}], ['a field is as high as its text, up to its most lines, and low again once that is gone', async () => {
  await b.js("ui_web.page.history.open(new URL('/input', location.href).href)")
  const field = `document.querySelector('textarea[aria-label="Message"]')`
  await b.until(field)
  const lines = () => b.js(`(e => { const s = getComputedStyle(e), line = parseFloat(s.lineHeight); return [Math.round((e.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)) / line), e.scrollHeight > e.clientHeight + 1] })(${field})`)
  const told = []
  for (const text of ['', 'one', 'one\ntwo', 'one\ntwo\n', 'word '.repeat(60), 'a\n'.repeat(12), 'one']) { await write(field, text || ' '); if (!text) { await b.js(field + '.select()'); await b.tell('Input.insertText', { text: '' }); await sleep(150) }; told.push(await lines()) }
  assert.deepEqual([told[0], told[1], told[2], told[3], told[5], told[6]], [[1, false], [1, false], [2, false], [3, false], [5, true], [1, false]])
  assert.ok(told[4][0] > 1 && (told[4][1] === false || told[4][0] === 5), JSON.stringify(told[4]))
  // Narrower, the same words take more lines.
  await write(field, 'word '.repeat(16))
  const wide = (await lines())[0]
  await b.js(`${field}.style.maxWidth = '120px'`); await sleep(100)
  const narrow = (await lines())[0]
  await b.js(`${field}.style.maxWidth = ''`); await sleep(100)
  assert.ok(narrow > wide && (await lines())[0] === wide, `${wide} ${narrow}`)
}], ['a word of an input method in a chat is sent once it is there, and nobody waits for one whose field is gone', async () => {
  await b.js("ui_web.page.history.open(new URL('/chat', location.href).href)")
  const field = "[...document.querySelectorAll('textarea')].find(e => e.placeholder === 'Ask something')", composing = '!!ui_web.page.dom.composing'
  const compose = text => b.tell('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }), value = () => b.js(field + '.value')
  const enter = async (key, windowsVirtualKeyCode, more) => { await b.tell('Input.dispatchKeyEvent', { type: 'keyDown', key, code: 'Enter', windowsVirtualKeyCode, ...more }); await b.tell('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await sleep(250) }
  const sent = text => `[...document.querySelectorAll('#app *')].some(e => !e.children.length && e.textContent === '${text}')`
  await b.until(field)
  await write(field, 'so ')
  await compose('nihao')
  // This Return chooses a word, and the input method has it.
  await enter('Process', 229)
  assert.deepEqual([await value(), await b.js(composing)], ['so nihao', true])
  await compose(''); await sleep(150)
  assert.deepEqual([await value(), await b.js(composing)], ['so ', false])
  await compose('nihao'); await b.tell('Input.insertText', { text: '你好' }); await sleep(150)
  await enter('Enter', 13, { text: '\r' })
  await b.until(sent('so 你好')); assert.equal(await value(), '')
  // The button is pressed in the middle of a word: what stands there goes.
  const button = "[...document.querySelectorAll('button')].find(e => !e.disabled && /^Send/.test(e.getAttribute('aria-label') ?? e.textContent))"
  await b.press("[...document.querySelectorAll('button')].find(e => e.textContent.trim() === 'Stop')"); await sleep(250)
  await write(field, 'and '); await compose('zaijian'); await b.until(button); await b.press(button)
  await b.until(sent('and zaijian')); assert.equal(await value(), '')
  await b.press(field); await compose('ni'); await sleep(150)
  assert.equal(await b.js(composing), true)
  await b.js("ui_web.page.history.open(new URL('/input', location.href).href)")
  await b.until(LINE)
  assert.equal(await b.js(composing), false)
}], ...(process.platform === 'linux' ? FIELDS.map(([what, field, dropped]) => [`${what}: ${field === LINE ? 'an empty clipboard, ' : ''}cut, and lines pasted by keys`, byKeys(field, dropped)]) : [])]), folder)
