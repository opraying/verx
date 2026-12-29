// What an app keeps is there when the browser is opened again, with `web_trial_guest`: `scripts/web.py test`. Arguments: the address, and a folder.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { helpers, open, run, sleep } from './browser.mjs'

const [url, folder] = process.argv.slice(2)
mkdirSync(folder, { recursive: true })
const profile = mkdtempSync(folder + '/kept-')
let b
const start = async () => { b = await open(url + 'kept', folder, { profile }); await b.until('window.ui_web?.page.tree') }
const said = `document.querySelector('#app [aria-label="Said"]')?.textContent`
/** What the app says to it: it empties the line when it is asked, and fills it with the answer. */
const ask = async name => {
  await b.js(`(() => { window.answers = []; window.eyes?.disconnect(); window.eyes = new MutationObserver(() => answers.push(${said} ?? '')); eyes.observe(document.getElementById('app'), { subtree: true, childList: true, characterData: true }) })()`)
  await b.press(helpers(b).button(name))
  await b.until("answers.at(-1) && (answers.length > 1 || answers[0] !== '')", name)
  return b.js(said)
}
const save = async text => {
  await b.press(`document.querySelector('#app input[aria-label="Draft"]')`)
  await b.js('document.activeElement.select()')
  await b.tell('Input.insertText', { text })
  return ask('Save')
}
const quota = size => b.tell('Storage.overrideQuotaForOrigin', { origin: new URL(url).origin, ...size && { quotaSize: size } })
/** Changes the last byte of the file, as a bad disk does. */
const spoil = `(async () => {
  let at = await navigator.storage.getDirectory()
  for (const name of ['blood', '%2F', 'store']) at = await at.getDirectoryHandle(name)
  const file = await at.getFileHandle('draft.v'), bytes = new Uint8Array(await (await file.getFile()).arrayBuffer())
  bytes[bytes.length - 1] ^= 1
  const to = await file.createWritable(); await to.write(bytes); await to.close()
})()`

const tests = {
  async 'work opens and shares nothing, hears so, and goes on'() { assert.equal(await ask('Leave'), 'stayed, Kind.Missing') },
  async 'the browser keeps values as every store does'() { assert.equal(await ask('Suite'), 'as every store') },
  async 'what is kept is there after the browser was closed'() {
    assert.equal(await ask('Load'), 'nothing')
    assert.equal(await save('日本 and more'), 'saved')
    await b.close(); await start()
    assert.equal(await ask('Load'), '日本 and more')
  },
  async 'when there is no space left the app is told, and what was there stays'() {
    await quota(1_000_000)
    try {
      assert.match(await ask('Fill'), /^can't write "draft": .*(28|space)/i)
      assert.equal(await ask('Load'), '日本 and more')
    } finally { await quota(0) }
    assert.equal(await save('again'), 'saved')
  },
  async 'what another tab is writing is waited for, but who reads does not wait for long'() {
    assert.equal(await save('before'), 'saved')
    // As the other tab has it: this page is on the same site.
    await b.js("new Promise(has => { void navigator.locks.request('blood/%2F', () => new Promise(done => { window.let_go = done; has() })) })")
    const waits = "navigator.locks.query().then(l => l.pending.some(p => p.name === 'blood/%2F'))"
    assert.equal(await ask('Load'), 'before')
    await b.press(`document.querySelector('#app input[aria-label="Draft"]')`); await b.js('document.activeElement.select()'); await b.tell('Input.insertText', { text: 'after' })
    await b.press(helpers(b).button('Save'))
    for (let i = 0; !await b.js(waits); i++) { assert.ok(i < 100, 'nobody waits for the lock'); await sleep(50) }
    assert.notEqual(await b.js(said), 'saved')
    await b.js('let_go()')
    await b.until(`${said} === 'saved'`, 'it is written once the other is done')
    assert.equal(await ask('Load'), 'after')
  },
  async 'what was damaged is not taken for what was written'() {
    await b.js(spoil)
    assert.match(await ask('Load'), /^can't read "draft": what was kept is damaged/)
    assert.equal(await save('new'), 'saved')
    assert.equal(await ask('Load'), 'new')
  },
}
await start()
// `run` ends with the browser that is open by then.
process.on('exit', () => rmSync(profile, { recursive: true, force: true }))
await run({ until: (...a) => b.until(...a), shot: (...a) => b.shot(...a), get logs() { return b.logs }, close: () => b.close() }, tests, folder)