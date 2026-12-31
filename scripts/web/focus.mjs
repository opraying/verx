// Where the focus is as dialogs, popovers and tabs come and go, in the gallery: a screen reader goes where it goes. Arguments: the address, and a folder for pictures.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { helpers, open, run, sleep } from './browser.mjs'

const [url, folder] = process.argv.slice(2)
mkdirSync(folder, { recursive: true })
const b = await open(url, folder)
const { js, press, until } = b, { button, key } = helpers(b)
const go = async (path, name) => { await b.tell('Page.navigate', { url: url + path }); await until(`window.ui_web?.page.tree && document.querySelector('h1')?.textContent === ${JSON.stringify(name)}`, 'the page ' + name) }
const DIALOG = "document.querySelector('[role=dialog]:not([data-leaving] *),[role=alertdialog]:not([data-leaving] *)')"
/** As a screen reader presses: a click, and no pointer or key before it. */
const click = async words => { assert(await js(`!!(${words})`), 'not there: ' + words); await js(`(${words}).click()`) }
const has = words => `document.activeElement === ${words}`
/** To the app nothing has the focus. */
const nobody = 'window.ui_web.page.layers.focused === null'

const tests = {
  async 'a dialog without a field that a press opened has the focus itself, and what was pressed has it back'() {
    await go('sheet', 'Dialog & sheet')
    for (const [how, does] of [['a press', press], ['a screen reader', click]]) {
      const opens = button('Show the plan')
      await does(opens)
      await until(`${DIALOG} && ${has(DIALOG)}`, 'the dialog has the focus after ' + how)
      assert(await js(nobody), 'the app hears of it')
      assert.equal(await js(`getComputedStyle(${DIALOG}).outlineStyle`), 'none', 'a ring')
      const { nodes } = await b.tell('Accessibility.getFullAXTree'), on = nodes.find(n => n.properties?.some(p => p.name === 'focused' && p.value.value) && n.role?.value === 'dialog')
      assert.equal(on?.name?.value, 'The plan for Saturday')
      await does(button('Done'))
      await until(`!${DIALOG} && ${has(opens)}`, 'the button has it back after ' + how)
      assert(await js(nobody), 'the app hears of that')
    }
    // Nothing is left of it, and Tab goes on from the button.
    assert.equal(await js(`${button('Show the plan')}.hasAttribute('tabindex')`), false)
    await key('Tab', 9)
    await until(`!(${has(button('Show the plan'))}) && document.activeElement !== document.body`, 'the next one')
    assert(!await js(nobody))
  },
  async 'Escape leaves such a dialog, and a question that is opened with a key has the focus on a button'() {
    await go('sheet', 'Dialog & sheet')
    await press(button('Show the plan')); await until(has(DIALOG))
    await key('Escape', 27)
    await until(`!${DIALOG} && ${has(button('Show the plan'))}`, 'back at the button')
    await js(button('Delete album…') + '.focus()')
    await key('Enter', 13, '\r')
    await until(`${DIALOG}?.contains(document.activeElement) && document.activeElement.localName === 'button'`, 'a button in it')
    await key('Escape', 27)
    await until(`!${DIALOG} && ${has(button('Delete album…'))}`, 'back at that button')
    assert(!await js(nobody))
  },
  async 'a popover comes right behind its button in the page, and that has the focus when it goes'() {
    await go('popover', 'Popover')
    const opens = "[...document.querySelectorAll('#app button[aria-expanded=false]')].find(e => e.getBoundingClientRect().x > 230)"
    await js(`window.opens = ${opens}`)
    await click('window.opens')
    await until("document.querySelector('#app [popover]:popover-open')", 'the popover')
    await sleep(300)
    assert(await js("(() => { const p = document.querySelector('#app [popover]:popover-open'); return !!(window.opens.compareDocumentPosition(p) & 4) && window.opens.getAttribute('aria-expanded') === 'true' })()"))
    await key('Escape', 27)
    await until("!document.querySelector('#app [popover]:popover-open:not([data-leaving])') && document.activeElement === window.opens", 'the button has the focus')
  },
  async 'where a tab was closed the one beside it has the focus'() {
    await go('tabs', 'Tabs')
    const chosen = "document.querySelector('[role=tablist][aria-label=\"Open files\"] [role=tab][aria-selected=true]')"
    const last = "[...document.querySelectorAll('[role=tablist][aria-label=\"Open files\"] [role=tab]')].at(-1)"
    await click(last); await until(`${chosen} === ${last}`)
    await js(chosen + '.focus()')
    const was = await js(chosen + '.textContent')
    await key('Delete', 46)
    await until(`${chosen}?.textContent !== ${JSON.stringify(was)} && ${has(chosen)}`, 'the tab beside it')
  },
}
await run(b, tests, folder)