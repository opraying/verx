// The pages of a site, written beforehand: each is taken over as it is, however one came to it, and one is there at a time: `scripts/web.py test`.
// Arguments: the address and a folder for pictures.
import assert from 'node:assert/strict'
import { helpers, near, open, run, sleep } from './browser.mjs'

const [url, folder] = process.argv.slice(2)
const b = await open(url + 'about', folder, { width: 1440, height: 900 })
const { js, until } = b, { key, box } = helpers(b)
/** How many pages there are: each has the bar of the site. */
const pages = () => js("document.querySelectorAll('#app [role=banner]').length")
const at = async (where, what = where) => { await until(`window.ui_web?.page.tree && location.pathname === '${where}' && !document.querySelector('#app [data-leaving]')`, what); await sleep(200) }
const mac = await js('/Mac/.test(navigator.userAgent)')
const no_gpu = await js('navigator.gpu?.requestAdapter().then(a => a === null)')
const plain = "l => l.replace(/ data-u=\"\\w+\"/g, '')", differs = `window.ui_web.page.dom.differs.map(${plain})`
const same = async what => assert.deepEqual(await js(differs), [], what)
const scroll = "[...document.querySelectorAll('#app *')].find(e => !e.closest('[data-leaving]') && e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY))"
/** The names of the headings, from the list beside the page, and how far one is from where a page begins. */
const contents = "[...document.querySelectorAll('#app a[href*=\"#\"]:not([aria-label])')].filter(e => e.pathname === location.pathname).map(e => e.hash.slice(1))"
const place = id => `(document.getElementById('${id}')?.getBoundingClientRect().top ?? 9999) - ${scroll}.getBoundingClientRect().top`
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
    // The keys in a text have the names of this system as soon as the app has the page.
    await b.tell('Page.navigate', { url: url + 'features' }); await until(`document.querySelector('#app button[aria-label="Shortcut: ${mac ? 'Shift Command K' : 'Ctrl+Shift+K'}"]')`, 'the name of the keys')
    await b.tell('Page.navigate', { url: url + 'docs' }); await at('/docs')
  },
  'on a screen for fingers a page is as it was written too': async () => {
    const f = await open('about:blank', folder, { width: 420, height: 860, touch: true })
    try {
      for (const to of ['', 'features', 'pricing', 'docs', 'resources', 'studio-cloud']) {
        await f.tell('Page.navigate', { url: url + to }); await f.until(`location.pathname === '/${to}' && window.ui_web?.page.tree`, to); await sleep(200)
        assert.deepEqual([await f.js("matchMedia('(pointer: coarse)').matches"), ...await f.js(differs)], [true], to)
      }
    // The other page is drawn again only once it is in front.
    } finally { await f.close(); await b.tell('Page.bringToFront') }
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
  'an address that ends in the name of a heading is there before the app, and stays there': async () => {
    await b.tell('Page.navigate', { url: url + 'docs/fx' }); await at('/docs/fx')
    const id = (await js(contents)).at(-4)
    const { identifier } = await b.tell('Page.addScriptToEvaluateOnNewDocument', { source: 'const get = fetch; const wait = new Promise(done => { window.let_go = done }); window.fetch = (...a) => wait.then(() => get(...a))' })
    await b.tell('Page.navigate', { url: 'about:blank' }); await b.tell('Page.navigate', { url: `${url}docs/fx#${id}` })
    let before
    // Whatever comes of it, the pages after this one get their app.
    try {
      await until(`location.pathname === '/docs/fx' && document.getElementById('${id}') && !window.ui_web`)
      // The browser scrolls there smoothly, as the page asks for: until it stands still.
      await until(`(async () => { const at = () => ${scroll}.scrollTop, was = at(); await new Promise(done => setTimeout(done, 200)); return was > 0 && at() === was })()`, 'it went there without the app')
      assert.equal(await js('window.ui_web === undefined'), true)
      before = await js(place(id)); near(before, 0)
    } finally { await b.tell('Page.removeScriptToEvaluateOnNewDocument', { identifier }) }
    await js('let_go()')
    await at('/docs/fx'); await same('with a name')
    near(await js(place(id)), before); assert.equal(await js('location.hash'), '#' + id)
    // Though it was scrolled before the app was there.
    await until(`document.querySelector('#app a[aria-current=location][href$="#${id}"]')`, 'the list beside the page says where one is')
  },
  'the contents of a page, the link beside a heading and an old address lead to it, and the browser goes back': async () => {
    await b.tell('Page.navigate', { url: url + 'docs/fx' }); await at('/docs/fx')
    const ids = await js(contents), there = async (id, w = '') => { await until(`location.pathname === '/docs/fx' && location.search === '' && location.hash === '#${id}'`, id); await until(`Math.abs(${place(id)}) < 2`, id + ' is at the top ' + w) }
    const was = await js('history.length')
    for (const id of ids.slice(1, 3)) { await b.press(`document.querySelector('#app a[href="/docs/fx#${id}"]:not([aria-label])')`); await there(id) }
    assert.equal(await js('history.length'), was + 2); assert.equal(await js('window.ui_web.page.tree !== undefined'), true)
    await js('history.back()'); await there(ids[1], 'on the way back'); await js('history.forward()'); await there(ids[2], 'on the way forward')
    await b.reload(); await at('/docs/fx', 'again'); await there(ids[2], 'once more'); await same('again')
    await js('history.go(-2)'); await until("location.hash === ''"); await sleep(300); assert.equal(await top(), 0)
    assert.equal(await js(`document.querySelector('#app a[aria-label][href="/docs/fx#${ids[1]}"]') !== null`), true)
    // As it was written before there were such.
    await b.tell('Page.navigate', { url: `${url}docs/fx?at=${ids[2]}` }); await there(ids[2], 'by an old address')
    // A small window has a bar of its own above the text.
    await b.tell('Emulation.setDeviceMetricsOverride', { width: 420, height: 860, deviceScaleFactor: 2, mobile: false })
    try {
      await b.tell('Page.navigate', { url: `${url}docs/project-structure#images` }); await at('/docs/project-structure')
      const seen = `(r => document.elementFromPoint(r.x + 5, r.y + r.height / 2)?.textContent)(document.getElementById('images').querySelector('h2').getBoundingClientRect())`
      await until(`${seen} === 'Images'`, 'the heading is not below the bar')
    } finally { await b.tell('Emulation.clearDeviceMetricsOverride') }
  },
  'the search leads to a heading': async () => {
    await b.tell('Page.navigate', { url: url + 'pricing' }); await at('/pricing')
    for (const type of ['rawKeyDown', 'keyUp']) await b.tell('Input.dispatchKeyEvent', { type, key: 'k', code: 'KeyK', windowsVirtualKeyCode: 75, modifiers: await js("/Mac/.test(navigator.userAgent) ? 4 : 2") })
    await until("document.activeElement?.getAttribute('role') === 'combobox'", 'the search'); await b.tell('Input.insertText', { text: 'run jobs that survive a restart' })
    await until("document.querySelector('[role=option]')?.textContent.startsWith('Run jobs that survive a restart')", 'found'); await key('Enter', 13)
    await until("location.pathname + location.hash === '/docs/fx#run-jobs-that-survive-a-restart'", 'there'); await until(`Math.abs(${place('run-jobs-that-survive-a-restart')}) < 2`, 'at the top')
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
  'the menus of the bar open under the pointer, one press leads from one to the other, and their links are in the page before that': async () => {
    await b.tell('Page.navigate', { url: url + 'pricing' }); await at('/pricing')
    const head = name => `[...document.querySelectorAll('#app [role=banner] button')].find(e => (e.ariaLabel ?? e.textContent).trim() === '${name}')`, open = name => `${head(name)}.ariaExpanded === 'true'`
    const over = async name => { const r = await box(head(name)); await b.mouse('mouseMoved', r.x + r.width / 2, r.y + r.height / 2, { button: 'none', clickCount: 0 }) }
    const links = "[...document.querySelectorAll('#app [role=banner] a[href$=\"/resources\"], #app [role=banner] a[href$=\"/docs/packaging\"]')].filter(e => !e.closest('[role=contentinfo]'))"
    assert(await js(`${links}.length >= 2 && ${links}.every(e => !e.checkVisibility())`), 'the links of closed menus')
    await b.mouse('mouseMoved', 700, 700, { button: 'none', clickCount: 0 }); await sleep(400)
    await over('Product'); await until(open('Product')); await over('Docs'); await until(open('Docs')); assert(!await js(open('Product')))
    await b.mouse('mouseMoved', 700, 800, { button: 'none', clickCount: 0 }); await until(`!(${open('Docs')})`)
    await b.press(head('Product')); await until(open('Product')); await sleep(700); await b.press(head('Docs')); await until(open('Docs'))
    await key('Escape', 27); await until(`!(${open('Docs')})`)
    // Escape left the focus there for a screen reader alone, and what has it already gets none: it is taken away first, so that it comes as by Tab.
    await js('document.activeElement.blur()'); await js(head('Docs') + '.focus()'); await key('ArrowDown', 40); await until(`${open('Docs')} && document.activeElement.localName === 'a'`, 'the first link by a key')
    await key('Escape', 27); await until(`!(${open('Docs')}) && document.activeElement === ${head('Docs')}`, 'back at its button')
    await b.mouse('mouseMoved', 700, 700, { button: 'none', clickCount: 0 }); await sleep(400)
    // Who points at it and presses right away wants it open, however long the button is down; the next press closes it.
    const { x, y, width, height } = await box(head('Product')), on = [x + width / 2, y + height / 2]
    // Right away is half a second (ui/kit/by_itself.blood). On a busy machine the press may come later than that, and is none of these: then once more.
    let late = Infinity
    for (let i = 0; i < 8 && late > 400; i++) {
      if (i) { await b.mouse('mouseMoved', 700, 700, { button: 'none', clickCount: 0 }); await until(`!(${open('Product')})`); await sleep(400) }
      await js(`(e => { const opened = () => { if (e.ariaExpanded === 'true') { window.opened_at ??= performance.now(); seen.disconnect() } }, seen = new MutationObserver(opened); window.opened_at = window.late = undefined
        seen.observe(e, { attributes: true }); addEventListener('pointerdown', () => { window.late = performance.now() - window.opened_at }, { capture: true, once: true }) })(${head('Product')})`)
      await over('Product'); await until(open('Product'))
      await b.mouse('mousePressed', ...on); await sleep(120); await b.mouse('mouseReleased', ...on); await sleep(400)
      late = await js('window.late')
    }
    assert(late <= 400, `no press came right after it opened: ${late} ms`); assert(await js(open('Product')), `pressed ${Math.round(late)} ms after it opened`)
    await b.mouse('mousePressed', ...on); await sleep(120); await b.mouse('mouseReleased', ...on); await until(`!(${open('Product')})`, 'closed by the next press')
    // Escape is no such press.
    await b.mouse('mouseMoved', 700, 700, { button: 'none', clickCount: 0 }); await sleep(400)
    await over('Product'); await until(open('Product')); await key('Escape', 27); await sleep(100); assert(!await js(open('Product')), 'closed by Escape at once')
    await b.mouse('mouseMoved', 700, 700, { button: 'none', clickCount: 0 }); await sleep(400)
  },
  'a link of a menu is followed while something on the page moves by itself': async () => {
    // The numbers of this page count up at its beginning, some twenty milliseconds apart: that is no answer of the app to the press.
    for (let i = 0; i < 3; i++) {
      await b.tell('Page.navigate', { url: url + 'features' }); await until("location.pathname === '/features' && window.ui_web?.page.tree")
      const moved = await js(`new Promise(done => { const page = ui_web.page, all = [], end = performance.now() + 3000, find = (what, is) => [...document.querySelectorAll('#app ' + what)].find(e => is(e) && e.checkVisibility())
        find('[role=banner] button', e => /^Product/.test(e.textContent)).click()
        const look = () => { all.push(page.turns.length); const last = all.slice(-6), link = find('[popover] a[href$="/resources"], [popover] a[href$="/studio-cloud"]', () => true)
          if (link && last.length === 6 && last.at(-1) - last[0] >= 3) { const to = link.pathname; link.click(); done(to) } else if (performance.now() > end) done(null); else requestAnimationFrame(look) }
        look() })`)
      assert(moved, 'nothing moves here any more, or the menu is another: take another page'); await at(moved, 'the link leads nowhere')
    }
  },
  'a link to the page that is there closes the menu it is in': async () => {
    await b.tell('Page.navigate', { url: url + 'features' }); await at('/features')
    const was = await js('history.length'), open = "[...document.querySelectorAll('#app [role=banner] button')].some(e => e.ariaExpanded === 'true')"
    await goes('/features'); await until(`!${open}`, 'the menu stays')
    assert.deepEqual([await pages(), await js('history.length')], [1, was])
    await b.tell('Emulation.setDeviceMetricsOverride', { width: 420, height: 860, deviceScaleFactor: 2, mobile: false })
    try {
      await b.press("document.querySelector('#app button[aria-label=Menu]')"); await until(open, 'the menu of a small window'); await sleep(200)
      const link = "[...document.querySelectorAll('#app [role=banner] a[href$=\"/features\"]')].find(e => e.checkVisibility())"
      await until(link, 'the link'); await b.press(link); await until(`!${open}`, 'the menu of a small window stays')
    } finally { await b.tell('Emulation.clearDeviceMetricsOverride') }
  },
  'what is written beforehand comes in once, though the app takes it over meanwhile': async () => {
    const { identifier } = await b.tell('Page.addScriptToEvaluateOnNewDocument', { source: `self.fell = []; { const most = new Map(), look = () => { for (const e of document.querySelectorAll('#app h1, #app h1 ~ *')) { const o = +getComputedStyle(e).opacity, k = e.dataset.u, was = most.get(k) ?? 0; if (o < was - 0.05) fell.push([e.textContent.slice(0, 20), was, o]); most.set(k, Math.max(was, o)) }; requestAnimationFrame(look) }; requestAnimationFrame(look) }` })
    await b.tell('Emulation.setCPUThrottlingRate', { rate: 4 })
    try { for (const to of ['pricing', 'features', 'blog']) { await b.tell('Page.navigate', { url: url + to }); await at('/' + to); await sleep(900); assert.deepEqual(await js('fell'), [], to) } }
    finally { await b.tell('Emulation.setCPUThrottlingRate', { rate: 1 }); await b.tell('Page.removeScriptToEvaluateOnNewDocument', { identifier }) }
  },
  'what a page is for others: its picture, its facts, its text as Markdown, and the feed': async () => {
    const read = to => js(`fetch('${to}').then(async r => ({ status: r.status, text: await r.text() }))`)
    const doc = to => js(`fetch('${to}').then(r => r.text()).then(t => { const d = new DOMParser().parseFromString(t, 'text/html'), one = (s, a) => d.querySelector(s)?.getAttribute(a) ?? null
      return { is: one('link[rel=canonical]', 'href'), picture: one('meta[property="og:image"]', 'content'), facts: [...d.querySelectorAll('script[type="application/ld+json"]')].flatMap(e => JSON.parse(e.textContent)['@graph'].map(g => g['@type'])), others: [...d.querySelectorAll('link[rel=alternate]')].map(e => new URL(e.href).pathname) } })`)
    const own = to => new URL(to).pathname
    for (const [to, facts, others] of [['/', ['WebSite', 'SoftwareApplication'], ['/feed.xml']], ['/docs/fx', ['TechArticle', 'BreadcrumbList'], ['/text/docs/fx.md']], ['/api/ui_kit', ['BreadcrumbList'], ['/text/api/ui_kit.md']]]) {
      const page = await doc(to)
      assert.equal(own(page.is), to); assert.deepEqual([page.facts, page.others], [facts, others])
      for (const at of [own(page.picture), ...others]) assert.equal((await read(at)).status, 200, at)
      const size = await js(`new Promise((done, not) => { const i = new Image(); i.onload = () => done([i.naturalWidth, i.naturalHeight]); i.onerror = not; i.src = '${own(page.picture)}' })`)
      assert.deepEqual(size, [1200, 630])
    }
    const xml = async to => js(`fetch('${to}').then(r => r.text()).then(t => { const d = new DOMParser().parseFromString(t, 'text/xml'); return { bad: !!d.querySelector('parsererror'), all: [...d.querySelectorAll('entry > id, url > loc')].map(e => new URL(e.textContent).pathname), days: d.querySelectorAll('lastmod').length } })`)
    const feed = await xml('/feed.xml'), map = await xml('/sitemap.xml')
    assert(!feed.bad && feed.all.length > 1 && feed.all.every(a => map.all.includes(a)), JSON.stringify(feed))
    assert(!map.bad && map.all.length > 500 && !map.all.includes('/404') && map.days > 100, String(map.all.length))
    for (const [, to] of (await read('/llms.txt')).text.matchAll(/\]\(https:\/\/[^/]*(\/text\/docs\/[^)]*)\)/g)) assert.equal((await read(to)).status, 200, to)
  },
  'a key that is pressed before the app is there does what it does once it is': async () => {
    const { identifier } = await b.tell('Page.addScriptToEvaluateOnNewDocument', { source: 'const get = fetch; const wait = new Promise(done => { window.let_go = done }); window.fetch = (...a) => wait.then(() => get(...a))' })
    await b.tell('Page.navigate', { url: url + 'docs/fx' }); await until("location.pathname === '/docs/fx' && document.querySelector('#app h1') && !window.ui_web")
    for (const type of ['rawKeyDown', 'keyUp']) await b.tell('Input.dispatchKeyEvent', { type, key: 'k', code: 'KeyK', windowsVirtualKeyCode: 75, modifiers: await js("/Mac/.test(navigator.userAgent) ? 4 : 2") })
    await js('let_go()'); await b.tell('Page.removeScriptToEvaluateOnNewDocument', { identifier })
    await until("document.querySelector('[role=dialog] input, [popover] input')", 'the search'); await key('Escape', 27); await sleep(400)
  },
  'a GPU that is lost again and again is asked for a few times, and the page goes on without': async () => {
    // One of ours, that a machine without one can lose too: it takes every word, and is gone after a moment.
    const { identifier } = await b.tell('Page.addScriptToEvaluateOnNewDocument', { source: `{ self.asked = []
      const some = new Proxy(function () {}, { get: (_, k) => k === 'then' || k === Symbol.toPrimitive ? undefined : some, apply: () => some })
      const device = () => { const own = { lost: new Promise(done => setTimeout(() => done({ reason: 'unknown', message: 'of the test' }), 100)), limits: { maxTextureDimension2D: 8192 }, popErrorScope: async () => null, createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }) }; return new Proxy(own, { get: (o, k) => k in o ? o[k] : k === 'then' ? undefined : some }) }
      Object.defineProperty(navigator, 'gpu', { value: { getPreferredCanvasFormat: () => 'bgra8unorm', requestAdapter: async () => { asked.push(performance.now()); return { requestDevice: async () => device() } } } }) }` })
    const before = b.logs.length
    try {
      await b.tell('Page.navigate', { url: url + 'about' }); await at('/about'); await until('asked.length === 3', 'twice more'); await until('asked.length === 4', 'three times more'); await sleep(1500)
      const all = await js('asked'); assert.equal(all.length, 4)
      for (const [i, least] of [500, 2000, 8000].entries()) assert(all[i + 1] - all[i] >= least, all.join())
      const said = b.logs.splice(before); assert.deepEqual(said.filter(l => /GPU/.test(l)), ['no GPU any more: it was lost 4 times. of the test']); b.logs.push(...said.filter(l => !/GPU/.test(l)))
      await goes('/pricing')
    } finally { await b.tell('Page.removeScriptToEvaluateOnNewDocument', { identifier }) }
  },
  'an address without a page has the page for that, also one of a guide that is not there, and the closest name': async () => {
    for (const to of ['404', 'nothing-here', 'docs/navigaton']) { await b.tell('Page.navigate', { url: url + to }); await at('/' + to); await same(to); assert.match(await js('document.title'), /^Page Not Found/) }
    const closest = "[...document.querySelectorAll('#app a[href$=\"/docs/navigation\"]')].find(e => !e.closest('[role=contentinfo], [role=banner]'))"
    await until(closest, 'the closest'); await b.press(closest); await at('/docs/navigation')
    assert.equal(await js("document.querySelector('meta[name=robots]')"), null)
  },
}, folder, ['/404', '/nothing-here', '/docs/navigaton', '/text/docs/navigaton.md'],
// The page says so itself, in these words. And a browser on a machine without a GPU says that whenever a page asks for one.
l => no_gpu && /^Failed to create WebGPU Context Provider( |$)/.test(l))