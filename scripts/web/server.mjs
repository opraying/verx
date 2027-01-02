// Pages of a server that goes on with them, with `stories`: `scripts/web.py test`. Arguments: the program of the server, the folder of the app, and one for pictures.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { get } from 'node:http'
import { brotliDecompressSync, zstdDecompressSync, createZstdDecompress } from 'node:zlib'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { alsoEnds, helpers, open, run, sleep } from './browser.mjs'

const [program, app, folder] = process.argv.slice(2)
const free = () => new Promise(done => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })
const all = []
/** So many ms for a story, for its comments, and for a page. */
const serve = (...slow) => serveIn(app, ...slow)
async function serveIn(files, ...slow) {
  const port = await free(), p = spawn(program, [files, port, ...slow], { stdio: ['ignore', 'ignore', 'pipe'] })
  const s = { url: `http://localhost:${port}/`, said: '', end: () => { p.kill('SIGKILL') }, stop: () => new Promise(done => { p.on('exit', done); p.kill('SIGTERM') }) }
  p.stderr.on('data', d => { s.said += d })
  p.on('exit', alsoEnds(s.end))
  all.push(s)
  for (let i = 0; i < 100; i++) { try { await fetch(s.url + 'work.js'); return s } catch { await sleep(50) } }
  throw new Error('the server does not start: ' + s.said)
}
const usual = await serve(200, 1500), b = await open('about:blank', folder)
const { button } = helpers(b)
const text = "document.getElementById('app')?.innerText ?? ''", has = words => `(${text}).includes(${JSON.stringify(words)})`
/** What was asked for since the last time, by the server for its pages or by a browser. */
const asked = s => { const all = s.said.split('\n').filter(l => /^(all|story|comments)/.test(l)).sort(); s.said = ''; return all }
/** The app itself comes only when it is let go. */
const HELD = 'const get = fetch; let go; const wait = new Promise(done => { go = done }); window.fetch = (...a) => wait.then(() => get(...a)); window.let_go = () => go()'
async function at(url, held = false) {
  const { identifier } = held ? await b.tell('Page.addScriptToEvaluateOnNewDocument', { source: HELD }) : {}
  // Not waited for: it ends when the whole page is here.
  void b.tell('Page.navigate', { url })
  await b.until(`location.href === ${JSON.stringify(url)} && document.getElementById('app')`, url)
  if (identifier) await b.tell('Page.removeScriptToEvaluateOnNewDocument', { identifier })
}
const taken = async () => { await b.until('window.ui_web'); assert.deepEqual(await b.js('ui_web.page.dom.differs'), []) }

const tests = {
  async 'a page is seen before the app is there, and what comes late comes into it'() {
    await at(usual.url + 'story/3', true)
    await b.until("document.querySelector('#app [role=status]')", 'something in its place')
    await b.until(has('What happened in story 3'))
    assert(!await b.js(has('Reader 5')))
    await b.press("document.querySelector('#app input')")
    await b.tell('Input.insertText', { text: 'mine' })
    await b.until(has('Reader 5'))
    assert(await b.js(has('with </script> & <b>signs</b> in it')))
    assert.equal(await b.js('document.title'), 'Story number 3')
    assert.equal(await b.js("document.querySelector('#app input').value"), 'mine')
    assert(!await b.js('window.ui_web'))
    await b.js('let_go()')
    await taken()
    assert.equal(await b.js("document.querySelector('#app input').value"), 'mine')
    await b.press(button('Liked 0')); await b.until(has('Liked 1'))
    assert.deepEqual(asked(usual), ['comments 3', 'story 3'])
  },
  async 'an app that is there before the answers waits for them, and works meanwhile'() {
    const s = await serve(0, 3000)
    await at(s.url + 'story/2')
    await taken()
    await b.press(button('Liked 0')); await b.until(has('Liked 1'))
    assert(!await b.js(has('Reader 5')))
    await b.until(has('Reader 5'))
    assert(await b.js(has('Liked 1')))
    assert.deepEqual(asked(s), ['comments 2', 'story 2'])
  },
  async 'what is there at once is in the page, and nothing is said after it'() {
    const s = await serve(0, 0), got = await fetch(s.url + 'story/4'), html = await got.text()
    assert(got.headers.get('content-length') && html.indexOf('Reader 5') > html.indexOf('id="app"'))
    asked(s)
    await at(s.url + 'story/4'); await taken()
    assert(await b.js(has('Reader 5'))); assert.deepEqual(asked(s), ['comments 4', 'story 4'])
    // From here on it is an app like any other.
    await b.press(button('Stories')); await b.until(has('Story number 8'))
    await b.press(button('Story number 8')); await b.until(has('Comment 5 on story 8'))
    assert.deepEqual(asked(s), ['all', 'comments 8', 'story 8'])
  },
  async 'a picture stays with the browser under the mark of what is in it, and under no other'() {
    const with_one = folder + '/with_picture', sum = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
    rmSync(with_one, { recursive: true, force: true }); cpSync(app, with_one, { recursive: true })
    mkdirSync(with_one + '/assets', { recursive: true }); writeFileSync(with_one + '/assets/a b.png', 'made up')
    writeFileSync(with_one + '/assets/assets.json', JSON.stringify({ format: 1, files: [{ name: 'a b.png', kind: 'image', width: 1, height: 1, scales: [{ scale: 1, path: 'a b.png', size: 7, sha256: sum }] }] }))
    const s = await serveIn(with_one, 0, 0), kept = async query => { const got = await fetch(s.url + 'assets/a%20b.png' + query); assert.equal(await got.text(), 'made up'); return got.headers.get('cache-control') }
    assert.match(await kept('?v=' + sum.slice(0, 16)), /immutable/)
    assert.equal(await kept(''), 'no-cache'); assert.equal(await kept('?v=0000000000000000'), 'no-cache')
    assert.equal((await fetch(s.url + 'assets/assets.json')).headers.get('cache-control'), 'no-cache')
    // A list that cannot be read is said at once, and not to who asks for a page.
    writeFileSync(with_one + '/assets/assets.json', '{"format":2}')
    await assert.rejects(serveIn(with_one, 0, 0), /format 2/)
  },
  async 'only the scripts of the page run, and each page names its own'() {
    const one = await fetch(usual.url + 'story/4'), html = await one.text(), rule = one.headers.get('content-security-policy')
    const [, nonce] = /'nonce-([^']{22,})'/.exec(rule)
    assert.equal(html.match(/<script/g).length, html.split(`<script nonce="${nonce}"`).length - 1)
    const other = await fetch(usual.url + 'story/4'); await other.text()
    assert.notEqual(other.headers.get('content-security-policy'), rule)
    await at(usual.url + 'story/4'); await taken()
    await b.js("(() => { const s = document.createElement('div'); s.innerHTML = '<img src=x onerror=\"window.bad = 1\">'; document.body.append(s) })()")
    for (let i = 0; i < 100 && !b.logs.some(l => /Content Security Policy/.test(l)); i++) await sleep(50)
    assert.equal(await b.js('window.bad'), undefined)
    b.logs.splice(0, b.logs.length, ...b.logs.filter(l => !/Content Security Policy/.test(l)))
    asked(usual)
  },
  async 'an app whose script was lost on the way asks for it once more, also where only the scripts of the page run'() {
    let lost = 0, most = 1
    b.hear('Fetch.requestPaused', ({ requestId }) => { void (lost++ < most ? b.tell('Fetch.failRequest', { requestId, errorReason: 'ConnectionReset' }) : b.tell('Fetch.continueRequest', { requestId })) })
    await b.tell('Fetch.enable', { patterns: [{ urlPattern: '*/ui_web.js*' }] })
    try {
      await at(usual.url + 'story/4'); await taken(); assert.equal(lost, 2)
      // Its files are found as ever, and the thread of its work too.
      await b.until("performance.getEntriesByType('resource').some(e => /\\/work\\.js(\\?v=\\w+)?$/.test(e.name))", 'work.js')
      await b.press(button('Liked 0')); await b.until(has('Liked 1'))
      // Once and no more.
      const s = await serve(0, 0)
      most = 9; lost = 0; await at(s.url + 'story/5'); await sleep(2000)
      assert.equal(lost, 2); assert.equal(await b.js('window.ui_waits'), undefined)
      // The browser would say that the page did not use what it loaded.
      await b.tell('Page.navigate', { url: 'about:blank' })
    } finally { await b.tell('Fetch.disable'); b.hear('Fetch.requestPaused') }
    b.logs.splice(0, b.logs.length, ...b.logs.filter(l => !/ERR_CONNECTION_RESET|dynamically imported module|preload/.test(l)))
    asked(usual)
  },
  async 'an app begins once with a script that the browser still has from before'() {
    // As one that knows nothing of what a page of today may look for.
    const older = Buffer.from(readFileSync(app + '/ui_web.js', 'utf8').replaceAll('ui_waits', 'ui_other')).toString('base64')
    let came = 0
    b.hear('Fetch.requestPaused', ({ requestId }) => { came++; void b.tell('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body: older }) })
    await b.tell('Fetch.enable', { patterns: [{ urlPattern: '*/ui_web.js*' }] })
    try { await at(usual.url + 'story/4'); await taken(); await b.until(has('Reader 5')); await sleep(2000); assert.equal(await b.js("'ui_waits' in window"), false); assert.equal(came, 1); assert.deepEqual(await b.js('ui_web.page.dom.differs'), []) } finally { await b.tell('Fetch.disable'); b.hear('Fetch.requestPaused') }
    asked(usual)
  },
  async 'every answer has the heads that keep others out'() {
    for (const path of ['', 'story/4', 'story/03', 'nothing/here', 'ui_web.js', 'nothing.js', 'api/stories']) {
      const got = await fetch(usual.url + path, { redirect: 'manual' }); await got.text()
      assert.equal(got.headers.get('x-content-type-options'), 'nosniff', path); assert.equal(got.headers.get('referrer-policy'), 'strict-origin-when-cross-origin', path)
      if (/html/.test(got.headers.get('content-type'))) assert.match(got.headers.get('content-security-policy'), /frame-ancestors 'none'/, path)
    }
    asked(usual)
  },
  async 'pages and files are packed, and what comes late is not held back by that'() {
    const ask = (path, coding) => new Promise((done, not) => get(usual.url + path, { headers: { 'accept-encoding': coding } }, done).on('error', not))
    const all = async r => { const parts = []; for await (const p of r) parts.push(p); return Buffer.concat(parts) }
    const began = Date.now(), r = await ask('story/6', 'gzip, zstd'), text = r.pipe(createZstdDecompress())
    assert.equal(r.headers['content-encoding'], 'zstd')
    let html = '', title = 0
    for await (const p of text) { html += p; if (!title && html.includes('What happened in story 6')) title = Date.now() - began }
    assert(title < 1200 && Date.now() - began > 1400, `${title} ${Date.now() - began}`)
    assert(html.includes('Comment 5 on story 6') && html.endsWith('</html>\n'))
    const list = await ask('', 'zstd'), small = await all(list); assert(zstdDecompressSync(small).length > small.length * 2.5, `${small.length}`)
    const file = await ask('app.wasm', 'gzip, deflate, br'); assert.equal(file.headers['content-encoding'], 'br'); assert.equal(file.headers['content-type'], 'application/wasm')
    assert(brotliDecompressSync(await all(file)).equals(readFileSync(app + '/app.wasm')))
    assert.equal((await ask('app.wasm', 'identity')).headers['content-encoding'], undefined)
    asked(usual)
  },
  async 'another site reads it only if it may'() {
    const s = await serve(0, 0, 10000, 'https://example.com'), from = origin => ({ headers: { origin } })
    for (const path of ['ui_web.js', 'api/stories']) {
      assert.equal((await fetch(s.url + path, from('https://example.com'))).headers.get('access-control-allow-origin'), 'https://example.com')
      assert.equal((await fetch(s.url + path, from('https://example.org'))).headers.get('access-control-allow-origin'), null)
      assert.equal((await fetch(usual.url + path, from('https://example.com'))).headers.get('access-control-allow-origin'), null)
    }
    const may = await fetch(s.url + 'api/stories', { method: 'OPTIONS', headers: { origin: 'https://example.com', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } })
    assert.equal(may.status, 204); assert.match(may.headers.get('access-control-allow-headers'), /content-type/)
    asked(usual)
  },
  async 'whoever goes away is not worked for any more'() {
    // Longer than anything here waits, so that nothing else ends it.
    const s = await serve(0, 600_000, 600_000), says = async words => { for (let i = 0; i < 1200 && !s.said.includes(words); i++) await sleep(50) }
    await at(s.url + 'story/5'); await b.until(has('Story number 5'))
    // What was not begun is not given up either.
    await says('comments 5')
    assert(s.said.includes('comments 5')); assert(!s.said.includes('given up'))
    await b.tell('Page.navigate', { url: 'about:blank' })
    await says('given up')
    assert.equal(s.said.split('given up').length, 2, s.said)
  },
  async 'the browser does what the server has no time for'() {
    const s = await serve(0, 1500, 500)
    await at(s.url + 'story/6'); await taken()
    await b.until(has('Reader 5')); assert.deepEqual(asked(s), ['comments 6', 'comments 6', 'story 6'])
  },
  async 'a page that was cut off says so'() {
    const s = await serve(0, 5000, 1500)
    await at(s.url + 'story/7'); await taken()
    // Else it could not even say that.
    await b.until('ui_web.page.whole'); assert(!s.said.includes('given up')); s.end()
    await b.until(has('The server does not answer.'))
  },
  async 'an address without a page is answered so, and the page says it'() {
    const none = await fetch(usual.url + 'nothing/here?x=1'), html = await none.text()
    assert.equal(none.status, 404); assert(html.includes('<meta name="robots" content="noindex">') && html.includes('Page not found'))
    await at(usual.url + 'nothing/here?x=1'); await taken()
    assert.equal(await b.js('location.pathname + location.search'), '/nothing/here?x=1')
    await b.press(button('Go to the start')); await b.until(has('Story number 8'))
    assert.deepEqual(await b.js("[location.pathname, document.querySelector('meta[name=robots]')]"), ['/', null])
    await b.js('history.back()'); await b.until(has('Page not found')); assert.equal(await b.js('location.pathname'), '/nothing/here')
    await b.js('history.forward()'); await b.until(has('Story number 8'))
    // What only the data says: in time it is the answer, and after the page was begun it is said in it.
    const s = await serve(0, 0); assert.equal((await fetch(s.url + 'story/99')).status, 404)
    const late = await fetch(usual.url + 'story/99'); assert.equal(late.status, 200); assert((await late.text()).includes('"nowhere":true'))
    await at(usual.url + 'story/99', true); await b.until("document.querySelector('meta[name=robots]')?.content === 'noindex'"); await b.js('let_go()'); await taken()
    asked(usual)
  },
  async 'a page says what it is about: at once if that is known in time, later for whoever runs its scripts, and anew on another page'() {
    const heads = html => Object.fromEntries([...html.split('</head>')[0].matchAll(/<(?:meta (?:name|property)|link rel)="([^"]+)" (?:content|href)="([^"]*)"/g)].map(m => [m[1], m[2]]).filter(([k]) => /^(description|canonical|robots|og:.*|twitter.*)$/.test(k)))
    const words = id => `What happened in story ${id}, told in a sentence or two so that there is something to read.`, site = 'https://stories.example'
    const named = (slow, more) => serve(slow, slow, 10000, '', ...more)
    const s = await named(0, [site + '/'])
    assert.deepEqual(heads(await (await fetch(s.url + 'story/3')).text()), { description: words(3), canonical: site + '/story/3', 'og:type': 'article', 'og:title': 'Story number 3', 'og:description': words(3), 'og:url': site + '/story/3' })
    assert.deepEqual(heads(await (await fetch(s.url + 'nothing')).text()), { robots: 'noindex' })
    assert(!s.said.includes('address'))
    // Nobody says where the site is, and what a visitor calls it is not taken for that.
    const none = await named(0, []), unnamed = heads(await (await fetch(none.url + 'story/3')).text())
    assert.deepEqual([unnamed.description, unnamed.canonical, unnamed['og:url']], [words(3), undefined, undefined]); assert(none.said.includes('no `address`'))
    const late = await named(400, [site]), now = "[document.querySelector('meta[name=description]')?.content ?? null, document.querySelector('link[rel=canonical]')?.href ?? null]"
    assert.equal(heads(await (await fetch(late.url + 'story/3')).text()).description, undefined)
    await at(late.url + 'story/3', true); await b.until("document.querySelector('meta[name=description]')")
    assert.deepEqual(await b.js(now), [words(3), site + '/story/3'])
    await b.js('let_go()'); await taken(); assert.deepEqual(await b.js(now), [words(3), site + '/story/3'])
    await at(late.url); await taken(); await b.until(has('Story number 5')); assert.deepEqual(await b.js(now), ['What happened lately.', site + '/'])
    await b.press("[...document.querySelectorAll('#app button, #app [role=button], #app a')].find(e => e.textContent.includes('Story number 5'))"); await b.until(`${now}[0] === ${JSON.stringify(words(5))}`)
    assert.deepEqual(await b.js(now), [words(5), site + '/story/5'])
    assert.equal(await b.js("document.querySelectorAll('meta[name=description], link[rel=canonical]').length"), 2)
  },
  async 'the site has the name that its owner gave it, whatever page was there before'() {
    const words = id => `What happened in story ${id}, told in a sentence or two so that there is something to read.`, canonical = "document.querySelector('link[rel=canonical]')?.href ?? null", site = 'https://stories.example', wrong = []
    const goes = async (id, wanted, why) => { await b.js(`setTimeout(() => ui_web.page.history.open('/story/${id}')); 0`); await b.until(`document.querySelector('meta[name=description]')?.content === ${JSON.stringify(words(id))}`); const got = await b.js(canonical); if (got !== wanted) wrong.push(`${why}: ${got}`) }
    const s = await serve(0, 0, 10000, '', site)
    await at(s.url + 'nothing'); await taken(); assert.equal(await b.js(canonical), null)
    await goes(3, site + '/story/3', 'after a page that is not there')
    // What another page of ours counts as may be of another site.
    await b.js("document.querySelector('link[rel=canonical]').href = 'https://c.example/e'; 0")
    await goes(4, site + '/story/4', 'after one that counts as one of another site')
    const below = await serve(0, 0, 10000, '', site + '/app/')
    await at(below.url + 'story/3'); await taken()
    if (await b.js(canonical) !== site + '/app/story/3') wrong.push('taken over from a site that begins below another: ' + await b.js(canonical))
    await goes(4, site + '/app/story/4', 'a site that begins below another')
    // Nobody named it: then it is where this browser found it.
    const none = await serve(0, 0, 10000, ''); await at(none.url + 'story/3'); await taken(); await goes(4, none.url + 'story/4', 'without a name')
    assert.deepEqual(wrong, [])
  },
  async 'search engines find every page that there is, under the address the page says it has'() {
    const site = 'https://stories.example', s = await serve(0, 0, 10000, '', site), map = await fetch(s.url + 'sitemap.xml'), all = [...(await map.text()).matchAll(/<loc>([^<]*)<\/loc>/g)].map(m => m[1])
    assert.deepEqual([map.status, map.headers.get('content-type'), all.length], [200, 'application/xml; charset=utf-8', 17])
    for (const at of all) { const got = await fetch(s.url + at.slice(site.length + 1)), html = await got.text(); assert.equal(got.status, 200, at); assert.equal(/rel="canonical" href="([^"]*)"/.exec(html)?.[1], at) }
    const robots = await fetch(s.url + 'robots.txt'); assert.deepEqual([robots.status, await robots.text()], [200, `User-agent: *\nDisallow:\n\nSitemap: ${site}/sitemap.xml\n`])
    const below = await serve(0, 0, 10000, '', site + '/app'); assert.equal((await fetch(below.url + 'robots.txt')).status, 404); assert(below.said.includes('no robots.txt'))
    assert.equal((await fetch(usual.url + 'sitemap.xml')).status, 404); asked(usual)
  },
  async 'a site in two languages has an address for each, that search engines and links without scripts find'() {
    const site = 'https://stories.example', s = await serve(0, 0, 10000, '', site), ask = async (path, headers = {}) => { const r = await fetch(s.url + path, { redirect: 'manual', headers }); return { status: r.status, to: r.headers.get('location'), cookie: r.headers.get('set-cookie'), vary: r.headers.get('vary') ?? '', kept: r.headers.get('cache-control'), html: await r.text() } }
    const heads = html => [/<html lang="([^"]*)"/, /rel="canonical" href="([^"]*)"/, /hreflang="en" href="([^"]*)"/, /hreflang="ja" href="([^"]*)"/, /hreflang="x-default" href="([^"]*)"/].map(r => r.exec(html)?.[1])
    const three = [site + '/story/3', site + '/ja/story/3', site + '/story/3'], ja = { 'accept-language': 'ja-JP,ja;q=0.9,en;q=0.8' }
    const en = await ask('story/3', ja), inJa = await ask('ja/story/3', { 'accept-language': 'en' })
    assert.deepEqual([en.status, ...heads(en.html)], [200, 'en', three[0], ...three]); assert.deepEqual([inJa.status, ...heads(inJa.html)], [200, 'ja', three[1], ...three])
    assert(inJa.html.includes('コメント') && inJa.html.includes('href="/en/story/3"') && en.html.includes('href="/ja/story/3"') && !en.html.includes('コメント'))
    // One that is not there in Japanese counts as the English one.
    assert.deepEqual(heads((await ask('ja/story/8')).html), ['ja', site + '/story/8', undefined, undefined, undefined])
    // The root goes by what was chosen, then by what is read, and no cache keeps that for others.
    const root = await ask('?a=b', ja); assert.deepEqual([root.status, root.to, root.kept, root.cookie], [307, '/ja/?a=b', 'no-store', null]); assert(/Accept-Language.*Cookie/.test(root.vary))
    const stays = await ask('', { ...ja, cookie: 'ui_language=en' }); assert.equal(stays.status, 200); assert(/Accept-Language.*Cookie/.test(stays.vary)); assert.equal(stays.kept, 'no-store')
    assert.equal((await ask('', { ...ja, 'sec-fetch-site': 'same-origin', referer: s.url + 'story/3' })).status, 200)
    // The link back to English says so itself.
    const back = await ask('en/', ja); assert.deepEqual([back.status, back.to], [303, '/']); assert(/^ui_language=en;.*SameSite=Lax/.test(back.cookie) && back.cookie.includes('Secure'))
    assert.equal((await ask('en//evil/x')).to, '/evil/x'); assert.deepEqual(await ask('en//evil.example').then(r => [r.status, r.to]), [404, null])
    assert(/^ui_language=ja;/.test((await ask('ja/story/3', { 'sec-fetch-site': 'same-origin', referer: s.url + 'story/3' })).cookie)); assert.equal(inJa.cookie, null)
    // Whatever else leads somewhere stays in the language.
    for (const [from, status, to] of [['ja', 307, '/ja/'], ['JA/story/3', 307, '/ja/story/3'], ['ja/stories/3', 308, '/ja/story/3'], ['ja/story/03', 307, '/ja/story/3'], ['ja/nothing', 404, null]]) { const r = await ask(from); assert.deepEqual([from, r.status, r.to], [from, status, to]) }
    assert.equal((await fetch(s.url + 'api/stories/3')).status, 200)
  },
  async 'in a browser the app stays in its language, and a link to the other one loads that page'() {
    const s = await serve(0, 0), language = l => b.tell('Emulation.setUserAgentOverride', { userAgent: '', acceptLanguage: l }), other = "[...document.querySelectorAll('#app a')].filter(e => e.checkVisibility() && !e.closest('[inert]')).at(-1)", leads = other + ".getAttribute('href')", all = "[...document.querySelectorAll('#app a')].map(e => [e.getAttribute('href'), e.checkVisibility(), !!e.closest('[inert]')])", open = id => b.press(`[...document.querySelectorAll('#app button, #app [role=button]')].find(e => e.textContent.includes('Story number ${id}'))`)
    const canonical = "document.querySelector('link[rel=canonical]').href", went = async (path, words) => { await b.until(`location.pathname === ${JSON.stringify(path)}`, path); await b.until('window.ui_web'); await b.until(has(words)); assert.deepEqual(await b.js('ui_web.page.dom.differs'), []) }
    try {
      await language('ja-JP,ja')
      void b.tell('Page.navigate', { url: s.url }); await went('/ja/', 'お話')
      assert.deepEqual([await b.js(canonical), await b.js(leads)], [s.url + 'ja/', '/en/'])
      await open(3); await went('/ja/story/3', 'コメント')
      assert.deepEqual([await b.js(canonical), await b.js(leads)], [s.url + 'ja/story/3', '/en/story/3'], JSON.stringify(await b.js(all)))
      await b.js('history.back()'); await went('/ja/', 'お話')
      // English is chosen: the root is English from now on, for this Japanese browser.
      await b.press(other); await went('/', 'Stories')
      void b.tell('Page.navigate', { url: s.url }); await sleep(300); await went('/', 'Stories')
      await open(5); await went('/story/5', 'Comments')
      await b.press(other); await went('/ja/story/5', 'コメント')
      void b.tell('Page.navigate', { url: s.url }); await went('/ja/', 'お話')
      // Dates and numbers are as the reader writes the language of the page.
      await language('en-GB,en'); await at(s.url + 'story/3'); await b.until('window.ui_web'); assert.equal(await b.js('document.documentElement.dataset.locale'), 'en-GB')
    } finally { await b.tell('Network.clearBrowserCookies'); await language('en-US,en') }
  },
  async 'what takes long keeps nobody else waiting, whoever runs it can ask how it is, and each request is in the log'() {
    const s = await serve(1500, 1500), began = Date.now(), slow = [1, 2, 3].map(id => fetch(s.url + 'api/stories/' + id).then(async r => [r.status, (await r.json()).id, Date.now() - began >= 1500]))
    await sleep(200); const from = Date.now()
    for (const path of ['healthz', 'readyz', 'work.js', 'healthz', 'readyz']) assert.equal((await fetch(s.url + path)).status, 200, path)
    assert(Date.now() - from < 1000, `${Date.now() - from} ms`)
    assert.deepEqual(await Promise.all(slow), [[200, 1, true], [200, 2, true], [200, 3, true]])
    await (await fetch(s.url + 'story/3?secret=x')).text(); await sleep(300)
    const lines = s.said.split('\n').filter(l => l.startsWith('{')).map(l => JSON.parse(l)), of = route => lines.filter(l => l.route === route)
    assert.deepEqual([of('/api/stories/{id}').length, of('/*page').length >= 2, lines.every(l => l.status === 200 || l.status === 307), s.said.includes('secret'), s.said.includes('healthz')], [3, true, true, false, false], s.said)
  },
  async 'another way to write an address leads to the one it has, and it stops when told'() {
    const got = await fetch(usual.url + 'story/03', { redirect: 'manual' })
    assert.equal(got.status, 307); assert.equal(got.headers.get('location'), '/story/3')
    // Where the page was in an older version: that is for good.
    const quick = await serve(0, 0)
    for (const [from, status, to] of [['stories/3', 308, '/story/3'], ['stories/3?utm_source=x', 308, '/story/3'], ['stories/03', 308, '/story/3'], ['stories/x', 404, null], /* There was one, and now there is nothing. */ ['stories/99', 404, null], ['stories/%2F%2Fevil.example', 400, null], ['stories//evil.example', 404, null]]) {
      const r = await fetch(quick.url + from, { redirect: 'manual' }); assert.deepEqual([from, r.status, r.headers.get('location')], [from, status, to])
      if (status === 308) assert.equal(r.headers.get('cache-control'), 'max-age=86400')
    }
    assert.notEqual((await fetch(quick.url + 'stories/3', { redirect: 'manual', method: 'POST' })).status, 308)
    assert.equal((await fetch(usual.url + 'nothing/here', { redirect: 'manual', headers: { 'sec-fetch-dest': 'empty' } })).status, 404)
    assert.equal(await usual.stop(), 0)
  },
}
const logs = () => b.logs.filter(l => !/^Failed to load resource|ERR_|net::/.test(l))
await at(usual.url); await sleep(500); asked(usual)
await run({ until: b.until, shot: b.shot, close: b.close, get logs() { return logs() } }, tests, folder)
