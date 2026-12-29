// Requests of an app and chance, with `web_trial_guest`: `scripts/web.py test`. Arguments: the address, and a folder. The server it asks is here, and another site than the app's.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { gzipSync } from 'node:zlib'
import { helpers, open, run, sleep } from './browser.mjs'

const [url, folder] = process.argv.slice(2)
const open_ = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': '*' }
let left = 0
const server = createServer(async (q, a) => {
  const say = (status, body, more = {}) => { a.writeHead(status, { ...open_, ...more }); a.end(body) }
  if (q.method === 'OPTIONS') return say(204)
  switch (q.url) {
    case '/words': return say(200, 'words', { 'x-told': 'yes' })
    case '/echo': { const all = []; for await (const part of q) all.push(part); return say(200, Buffer.concat(all), { 'x-type': q.headers['content-type'] }) }
    case '/packed': return say(200, gzipSync('packed'), { 'content-encoding': 'gzip' })
    case '/stream': a.writeHead(200, open_); for (let i = 0; i < 3; i++) { a.write(`data: ${i}\n\n`); await sleep(120) }; return a.end()
    case '/broken': a.writeHead(200, { ...open_, 'content-length': 1000 }); a.write('some'); await sleep(50); return a.destroy()
    case '/closed': a.writeHead(200); return a.end('secret')
    case '/slow': { let done = false; q.socket.on('close', () => { if (!done) left++ }); await sleep(1500); done = true; return say(200, 'slow') }
    default: say(404, 'nothing')
  }
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
const at = `http://127.0.0.1:${server.address().port}`

const b = await open(url + 'asked', folder)
const { button } = helpers(b), line = name => `document.querySelector('#app [aria-label="${name}"]')?.textContent`
const write = async text => {
  await b.press(`document.querySelector('#app input[aria-label="Draft"]')`)
  await b.js('document.activeElement.select()')
  await b.tell('Input.insertText', { text })
}
const tests = {
  async 'an app asks another site as it does anywhere'() {
    await write(at); await b.press(button('Ask'))
    await b.until(line('Said')); assert.equal(await b.js(line('Said')), '12 things are right')
  },
  async 'what waits for a slow answer keeps nothing else waiting'() {
    await write(at + '/slow'); await b.press(button('Get'))
    await write(at + '/words'); await b.press(button('Get'))
    await b.until(line('Heard') + ` === 'words.slow.'`)
  },
  async 'a request nobody wants any more is given up'() {
    await sleep(100)
    const before = left
    await write(at + '/slow'); await b.press(button('Watch')); await sleep(400)
    await b.press(button('Watch'))
    for (let i = 0; i < 20 && left === before; i++) await sleep(50)
    assert.equal(left, before + 1)
    await sleep(1500); assert.equal(await b.js(line('Heard')), 'words.slow.')
  },
  async 'there is chance while the page is made'() { await b.press(button('Roll')); await b.until(line('Heard') + ` === 'words.slow.rolled.'`) },
}
// The browser itself writes down what did not come, and here that is as it should be.
const logs = () => b.logs.filter(l => !/^Failed to load resource|blocked by CORS policy/.test(l))
await run({ until: b.until, shot: b.shot, close: b.close, get logs() { return logs() } }, tests, folder)
