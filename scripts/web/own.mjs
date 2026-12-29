// Controls that an app brings itself, with `own_trial_guest`: `scripts/web.py test`. Arguments: the address, and a folder.
import assert from 'node:assert/strict'
import { helpers, near, open, run } from './browser.mjs'

const [url, folder] = process.argv.slice(2)
const b = await open(url, folder), { button, key, box } = helpers(b), { js } = b
const all = "[...document.querySelectorAll('#app dev-blood-stars')]", soup = all + '[0]', bread = all + '[1]'
const says = text => `document.getElementById('app').innerText.includes(${JSON.stringify(text)})`

const tests = {
  async 'each is there with its value, as large as it is or as the app says'() {
    assert.deepEqual(await js(`${all}.map(e => [e.ariaLabel, e.textContent, e.ariaValueText])`), [['Soup', '★★☆☆☆', 'fair'], ['Bread', '★☆☆', '1']])
    const own = await box(soup), said = await box(bread)
    assert(own.width > 80 && own.width < 250 && own.height < 60, JSON.stringify(own))
    near(said.width, 200); near(said.height, 40)
  },
  async 'the app knows which ones there are'() {
    await b.until(says('has stars')); assert(await js(says('no gauge')))
  },
  async 'what it says the app hears, and it gets another value only then'() {
    const [of, other] = [await js(soup + '.given'), await js(bread + '.given')]
    await js(`window.was = ${soup}`)
    await b.press(soup + '.children[3]'); await b.until(says('4 stars'))
    assert.equal(await js(soup + '.ariaValueText'), 'fine')
    await b.press(button('Another')); await b.until(says('1 pressed'))
    assert.deepEqual([await js(soup + '.given'), await js(bread + '.given'), await js(`was === ${soup}`)], [of + 1, other, true])
  },
  async 'with the keyboard it has every key'() {
    await js(soup + '.focus()')
    await key('ArrowLeft', 37); await b.until(says('3 stars'))
    await key('Escape', 27); await b.until(says('left by Escape'))
    assert(await js(`document.activeElement === ${soup}`))
  },
  async 'what nobody makes is said, and shown to who works on it'() {
    await b.press(button('More'))
    await b.until("document.querySelector('#app .own[data-missing]')")
    const at = await box("document.querySelector('#app .own[data-missing]')")
    near(at.width, 120); near(at.height, 30)
    assert.equal(b.logs.length, 1); assert.match(b.logs[0], /nothing here makes the control "dev\.blood\.gauge"/)
    await b.shot(folder + '/own.png')
    b.logs.length = 0
    await b.press(button('More')); await b.until("!document.querySelector('#app .own[data-missing]')")
  },
  async 'it hears when it is gone, and comes back with the value there is'() {
    await b.press(button('Away')); await b.until(`${all}.length === 0`)
    assert.equal(await js('document.documentElement.dataset.ended'), 'Soup Bread ')
    await b.press(button('Away')); await b.until(`${all}.length === 2`)
    assert.equal(await js(soup + '.textContent'), '★★★☆☆')
  },
}
await run(b, tests, folder)
