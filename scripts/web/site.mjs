// The pages of a site, written beforehand: each is taken over as it is, however one came to it, and one is there at a time: `scripts/web.py test`.
// Arguments: the address and a folder for pictures.
import assert from 'node:assert/strict'
import { helpers, near, open, run, sleep } from './browser.mjs'

const [url, folder] = process.argv.slice(2)
const b = await open(url + 'about', folder, { width: 1440, height: 900 })
const { js, until } = b, { key } = helpers(b)
/** How many pages there are: each has the bar of the site. */
const pages = () => js("document.querySelectorAll('#app [role=banner]').length")
const at = async (where, what = where) => { await until(`window.ui_web?.page.tree && location.pathname === '${where}' && !document.querySelector('#app [data-leaving]')`, what); await sleep(200) }
const same = async what => assert.deepEqual(await js('window.ui_web.page.dom.differs'), [], what)
const scroll = "[...document.querySelectorAll('#app *')].find(e => !e.closest('[data-leaving]') && e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY))"
const top = () => js(`Math.round(${scroll}.scrollTop)`)
/** The pages of the product are in a menu of the bar. */
const goes = async to => {
  await b.press("[...document.querySelectorAll('#app [role=banner] button')].find(e => /^Product/.test(e.textContent) || e.ariaLabel === 'Product')")
  const link = `[...document.querySelectorAll('a[href$="${to}"]')].find(e => !e.closest('[role=contentinfo]') && !e.closest('[data-leaving]') && e.checkVisibility())`
  await until(link, 'the menu'); await sleep(250); await b.press(link); await at(to)
}

await run(b, {
  'every page is taken over as it was written, opened by itself': async () => {
    for (const to of ['pricing', 'features', 'about', 'resources', 'studio-cloud', 'docs']) { await b.tell('Page.navigate', { url: url + to }); await at('/' + to); await same(to) }
  },
  'on a screen for fingers a page is as it was written too': async () => {
    const f = await open('about:blank', folder, { width: 420, height: 860, touch: true })
    try {
      for (const to of ['', 'features', 'pricing', 'docs', 'resources', 'studio-cloud']) {
        await f.tell('Page.navigate', { url: url + to }); await f.until(`location.pathname === '/${to}' && window.ui_web?.page.tree`, to); await sleep(200)
        assert.deepEqual(await f.js("[matchMedia('(pointer: coarse)').matches, ...window.ui_web.page.dom.differs]"), [true], to)
      }
    } finally { await f.close() }
  },
  'loaded again after other pages it is taken over too, and on the way back and forward': async () => {
    await goes('/features'); await goes('/pricing')
    await b.reload(); await at('/pricing', 'again'); await same('again')
    await js('history.back()'); await at('/features'); await same('back')
    await b.reload(); await at('/features', 'back again'); await same('back again')
    await js('history.forward()'); await at('/pricing'); await same('forward')
  },
  'a link leaves the page, and a link to where one came from is not the way back': async () => {
    const was = await js('history.length')
    await goes('/features'); await goes('/pricing')
    assert.equal(await pages(), 1)
    assert.equal(await js('history.length'), was + 2)
    assert.match(await js('document.title'), /^Pricing/)
  },
  'a new page begins at its top, and one that is come back to is where it was': async () => {
    await goes('/resources')
    await js(`${scroll}.scrollTo({ top: 700, behavior: 'instant' })`); await sleep(400)
    await goes('/pricing')
    assert.equal(await top(), 0)
    await js('history.back()'); await at('/resources'); near(await top(), 700)
    await b.reload(); await at('/resources', 'again'); near(await top(), 700); await same('scrolled')
  },
  'the next Tab after a link leads to the first thing of the new page, and the page is said': async () => {
    await goes('/pricing')
    assert.equal(await js('document.activeElement === document.body'), true)
    await key('Tab', 9)
    assert.equal(await js("document.activeElement === document.querySelector('#app a, #app button') && !document.activeElement.closest('[data-leaving]')"), true)
    // It is said in a place of its own: of one with the whole page in it all that changes there would be read.
    assert.deepEqual(await js("[...document.querySelectorAll('body > [aria-live]')].map(e => e.textContent.split(' ')[0])"), ['Pricing'])
    assert.equal(await js("document.querySelector('#app[aria-live], #app [aria-live]')"), null)
  },
  'dark or light is as the system says until somebody chooses, and what they chose is there before anything is seen': async () => {
    const dark = () => js("document.documentElement.classList.contains('dark')"), system = to => b.tell('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: to }] })
    // Every tone there was since the first thing of the page was in the document.
    await b.tell('Page.addScriptToEvaluateOnNewDocument', { source: "self.tones = []; new MutationObserver(() => { if (document.getElementById('app')) { const d = document.documentElement.classList.contains('dark'); if (self.tones.at(-1) !== d) self.tones.push(d) } }).observe(document, { subtree: true, childList: true, attributes: true })" })
    const button = "document.querySelector('#app button[aria-label^=\"Switch between\"]')"
    await system('dark'); await sleep(100); assert.equal(await dark(), true)
    await b.reload(); await at('/pricing'); assert.deepEqual(await js('tones'), [true]); await same('dark')
    await b.press(button); await sleep(300); assert.equal(await dark(), false)
    await b.reload(); await at('/pricing'); assert.deepEqual(await js('tones'), [false]); await same('light')
    await b.press(button); await system('light'); await sleep(300); assert.equal(await dark(), true)
    await b.tell('Page.navigate', { url: url + 'about' }); await at('/about'); assert.deepEqual(await js('tones'), [true]); await same('kept')
    await js("localStorage.removeItem('ui_tone')"); await b.reload(); await at('/about'); assert.deepEqual(await js('tones'), [false])
    await b.tell('Emulation.setEmulatedMedia', { features: [] })
  },
  'on the pages of components whatever stands for a number says which, and what opens has a name': async () => {
    for (const to of ['slider', 'range-slider', 'progress', 'color-picker', 'time-field', 'number-input', 'split-view']) {
      await b.tell('Page.navigate', { url: url + 'docs/components/' + to }); await at('/docs/components/' + to); await same(to)
      // The parts of a date and a time have words, and no number.
      assert.deepEqual(await js("[...document.querySelectorAll('#app [role=slider], #app [role=spinbutton], #app [role=meter], #app [role=progressbar], #app [role=scrollbar]')].filter(e => !e.hasAttribute('aria-valuenow') && !(e.role === 'progressbar' && e.ariaLabel)).map(e => e.outerHTML.slice(0, 200))"), [], to)
    }
    for (const to of ['dialog', 'sheet', 'menu', 'select', 'date-picker', 'popover']) {
      await b.tell('Page.navigate', { url: url + 'docs/components/' + to }); await at('/docs/components/' + to)
      await b.press("[...document.querySelectorAll('#app [role=group][aria-label=\"Example that runs\"] button')].find(e => e.matches('[aria-haspopup],[aria-expanded]') || /…|Open|Show/.test(e.textContent) || true)")
      await sleep(500)
      const names = await js("[...document.querySelectorAll('[role=dialog],[role=alertdialog],[role=menu],[role=listbox]')].filter(e => e.checkVisibility()).map(e => e.getAttribute('aria-label') ?? '')")
      assert.ok(names.length && names.every(Boolean), `${to}: ${JSON.stringify(names)}`)
    }
  },
  'pages that do not fit are fewer, and never on a second line': async () => {
    const seen = "[...document.querySelectorAll('#app [role=navigation] button')].filter(e => /^(Prev|Next|\\d+)$/.test(e.textContent)).map(e => e.parentElement).slice(0, 1).flatMap(e => [...e.closest('[role=navigation]').querySelectorAll('span')]).filter(e => e.checkVisibility()).map(e => [e.textContent, Math.round(e.getBoundingClientRect().y + e.getBoundingClientRect().height / 2)])"
    for (const [width, wanted] of [[1440, 'Prev 1 … 3 4 5 6 Next'], [420, 'Prev 1 … 3 4 5 6 Next'], [360, 'Prev 1 … 4 … 6 Next'], [280, 'Prev 4 / 6 Next']]) {
      await b.tell('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
      await b.tell('Page.navigate', { url: url + 'docs/components/pagination' }); await at('/docs/components/pagination'); await same('pagination')
      const all = await js(seen)
      assert.equal(all.map(x => x[0]).join(' '), wanted, `${width}`); assert.ok(Math.max(...all.map(x => x[1])) - Math.min(...all.map(x => x[1])) < 6, `${width}: ${JSON.stringify(all)}`)
    }
    await b.tell('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  },
  'an example that was shown in another design is in that of the site again': async () => {
    await b.tell('Page.navigate', { url: url + 'docs/components/button' }); await at('/docs/components/button')
    const looks = "(() => { const g = document.querySelector('#app [role=group][aria-label=\"Example that runs\"]'), e = [...g.querySelectorAll('button')].find(e => /Save/.test(e.textContent)); const s = getComputedStyle(e); return [s.backgroundColor, s.borderRadius, s.fontFamily.split(',')[0]].join(';') })()", was = await js(looks)
    const choose = async (from, to) => { await b.press(`[...document.querySelectorAll('#app button')].find(e => e.ariaLabel === 'Design system' || e.textContent.trim() === '${from}')`); await until("document.querySelector('[role=listbox] [role=option]')", 'the list'); await sleep(250); await b.press(`[...document.querySelectorAll('[role=option]')].find(e => e.textContent.trim() === '${to}')`); await sleep(500) }
    await choose('This site', 'Material 3'); assert.notEqual(await js(looks), was)
    await choose('Material 3', 'This site'); assert.equal(await js(looks), was)
  },
}, folder)
