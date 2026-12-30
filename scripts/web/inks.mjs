// The colors of a text while one writes in it. `node inks.mjs`: which letters have which, `scripts/web.py check`. With the address of the gallery and a folder: that they lie on the letters of the field in a browser,
// and that an editor hears its keys and the selection, `scripts/web.py test`.
import assert from 'node:assert/strict'
import { bytesTo, carried, readInks, unitsOf } from '../../hosts/web/ui/src/inks.ts'
import { helpers, open, run, sleep } from './browser.mjs'

// "é" has two bytes and one unit, "😀" four and two.
assert.deepEqual([0, 1, 3, 7, 8, 99].map(unitsOf('aé😀b')), [0, 1, 2, 4, 5, 5])
assert.deepEqual([0, 1, 2, 4, 5].map(n => bytesTo('aé😀b', n)), [0, 1, 3, 7, 8])
const line = (text, ...looks) => ({ text, looks })
assert.deepEqual(readInks('é let\n\nab', '=blue\tred\n6 3 3 1\n0\n2 0 1 0 1 1 1'), [line('é let', [2, 5, 'red']), line(''), line('ab', [0, 1, 'blue'], [1, 2, 'red'])])
assert.deepEqual(readInks('abcd\nef', '1 5 text-a b\n2 1 c'), [line('abcd', [1, 2, 'text-a b'], [2, 3, 'c'], [3, 4, 'text-a b']), line('ef', [0, 1, 'text-a b'])])
const was = [line('let a', [0, 3, 'k']), line('let bc = 1', [0, 3, 'k'], [9, 10, 'n']), line('end', [0, 3, 'k'])]
assert.deepEqual(carried(was, 'let a\nlet bXc = 1\nend'), [was[0], line('let bXc = 1', [0, 3, 'k'], [10, 11, 'n']), was[2]])
assert.deepEqual(carried(was, 'let a\nnew\nlet bc = 1\nend').map(l => l.text), ['let a', 'new', 'let bc = 1', 'end'])
assert.deepEqual(carried(was, 'let a\nend'), [was[0], was[2]])

const [url, folder] = process.argv.slice(2)
if (url) {
  const b = await open(url, folder), { key } = helpers(b), field = name => `document.querySelector('textarea[aria-label="${name}"]')`
  await b.until('window.ui_web?.page.tree', 'the first page')
  const at = async address => { await b.js(`ui_web.page.history.open(new URL(${JSON.stringify(address)}, location.href).href)`); await sleep(700) }
  /** What a field says and where its caret is, what lies over it, and how many colors that has. */
  const state = name => b.js(`(() => { const e = ${field(name)}, l = e.nextElementSibling, r = e.getBoundingClientRect(), s = l.getBoundingClientRect(); return { value: e.value, from: e.selectionStart, to: e.selectionEnd, inked: 'inked' in e.dataset, same: l.textContent === e.value + '\\n', high: [e.scrollHeight, l.scrollHeight], down: [e.scrollTop, l.scrollTop], lies: [r.x - s.x, r.y - s.y, r.width - s.width, r.height - s.height].map(Math.abs), colors: new Set([...l.querySelectorAll('span')].map(x => getComputedStyle(x).color)).size, clear: getComputedStyle(e).webkitTextFillColor } })()`)
  const sound = s => { assert.ok(s.inked && s.same && s.clear === 'rgba(0, 0, 0, 0)', JSON.stringify(s)); assert.ok(Math.abs(s.high[0] - s.high[1]) <= 1 && s.down[0] === s.down[1] && s.lies.every(n => n < 1), JSON.stringify(s)) }
  const put = (name, value, from, to = from) => b.js(`(() => { const e = ${field(name)}; e.focus(); e.value = ${JSON.stringify(value)}; e.dispatchEvent(new InputEvent('input', { bubbles: true })); e.setSelectionRange(${from}, ${to}) })()`)
  await run(b, {
    'what is written has its colors, and they lie on the letters': async () => {
      await at('/editor')
      const s = await state('Code')
      sound(s)
      assert.ok(s.colors >= 3, `${s.colors} colors`)
      await put('Code', 'let a = "é😀"\nlet b = 2', 13)
      await sleep(100)
      await b.tell('Input.insertText', { text: ' // now' })
      await sleep(150)
      sound(await state('Code'))
      assert.equal(await b.js(`[...${field('Code')}.nextElementSibling.querySelectorAll('span')].some(e => e.textContent === '// now')`), true)
    },
    'also where a line is too long, a part of the text is out of sight, or there are only marks': async () => {
      await put('Code', Array.from({ length: 80 }, (_, i) => `let word_${i} = "${'long words '.repeat(i % 17)}${'x'.repeat(i * 7 % 260)}"\t// ${i}`).join('\n'), 0)
      await sleep(150)
      sound(await state('Code'))
      await b.js(`${field('Code')}.scrollTop = 700`)
      await sleep(150)
      const s = await state('Code')
      sound(s)
      assert.ok(s.down[0] === 700, JSON.stringify(s.down))
      await b.tell('Emulation.setDeviceMetricsOverride', { width: 480, height: 800, deviceScaleFactor: 1, mobile: false })
      await sleep(400)
      sound(await state('Code'))
      await b.tell('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false })
      await sleep(400)
      sound(await state('Notes'))
    },
    'while an input method is in the middle of a word the field is as it is': async () => {
      await put('Code', 'let a = 1', 9)
      await b.tell('Input.imeSetComposition', { text: 'にほ', selectionStart: 2, selectionEnd: 2 })
      await sleep(100)
      assert.equal(await b.js(`'inked' in ${field('Code')}.dataset || document.querySelector('.inks') === ${field('Code')}.nextElementSibling`), false)
      await b.tell('Input.insertText', { text: '日本' })
      await sleep(150)
      const s = await state('Code')
      sound(s)
      assert.equal(s.value, 'let a = 1日本')
    },
    'Tab moves the lines that are selected in, and after Escape it leaves': async () => {
      await put('Code', 'é\none\ntwo', 3, 8)
      await sleep(100)
      await key('Tab', 9)
      await sleep(150)
      assert.equal((await state('Code')).value, 'é\n  one\n  two')
      // What the app did is one step to undo, like what was typed.
      await b.tell('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 4, commands: ['undo'] })
      await sleep(150)
      assert.equal((await state('Code')).value, 'é\none\ntwo')
      await key('Escape', 27)
      await key('Tab', 9)
      await sleep(150)
      assert.equal(await b.js(`document.activeElement === ${field('Code')}`), false)
    },
    'the bar over the notes knows what is selected, and marks it': async () => {
      await put('Notes', 'é one two', 2, 5)
      await sleep(150)
      const bold = `[...${field('Notes')}.parentElement.querySelectorAll('button')].find(e => e.getAttribute('aria-label') === 'Bold')`
      await b.press(bold)
      await sleep(200)
      const s = await state('Notes')
      assert.deepEqual([s.value, s.from, s.to], ['é **one** two', 4, 7])
    },
    'suggestions lie beside the letter they began with, and a screen reader hears from the field which one it is': async () => {
      await at('/input')
      // With room for the longer list below it, whatever letters the system has.
      await b.js(`${field('Message')}.scrollIntoView({ block: 'center' }), 0`)
      const list = () => b.js(`(() => { const e = ${field('Message')}, l = document.getElementById(e.getAttribute('aria-controls')), r = e.getBoundingClientRect(), s = l?.getBoundingClientRect(); return { value: e.value, role: l?.role, by: s && [s.x - r.x, s.y - r.y], high: r.height, lit: document.getElementById(e.getAttribute('aria-activedescendant'))?.textContent } })()`)
      await put('Message', '', 0)
      await b.tell('Input.insertText', { text: '@' })
      await sleep(300)
      const first = await list()
      assert.ok(first.role === 'listbox' && first.lit === undefined, JSON.stringify(first))
      await put('Message', '', 0)
      await b.tell('Input.insertText', { text: 'A long way to @a' })
      await sleep(300)
      const later = await list()
      assert.ok(later.by[0] - first.by[0] > 60 && Math.abs(later.by[1] - first.by[1]) < 2, JSON.stringify([first, later]))
      assert.equal(later.lit, 'Ada')
      await key('ArrowDown', 40)
      await sleep(150)
      assert.equal((await list()).lit, 'Anton')
      await key('Enter', 13)
      await sleep(200)
      assert.deepEqual([(await list()).value, (await list()).role], ['A long way to @Anton ', undefined])
    },
  }, folder)
}