// Loaded before the entry of Node and Bun: what is for Hacker News goes to FAKE, and nothing goes anywhere else.
const real = fetch, REAL = 'https://hn.algolia.com/'
globalThis.fetch = (url, o) => { if (!String(url).startsWith(REAL)) throw new Error('not to ' + url); return real(process.env.FAKE + '/' + String(url).slice(REAL.length), o) }
