// A text that is cut in the middle or at the start, on the page Text of the gallery, for `gallery.mjs` and `engines.mjs`. No script has a part in it, so what is asked is what a page written beforehand shows as well.
import assert from 'node:assert/strict'

/** In the page: how the text number `at` of them is with `wide` points of room, and what a copy of it has. */
const LOOK = `(at, wide) => { const e = document.querySelectorAll('.cut-text')[at], line = e.parentElement, own = line.parentElement
  own.style.width = wide + 'px'; own.style.maxWidth = 'none'
  const r = e.getBoundingClientRect(), box = line.getBoundingClientRect(), of = side => { const s = getComputedStyle(e, side); return s.display === 'none' ? [0, 0] : [parseFloat(s.width), parseFloat(s.height)] }, [head, tail] = [of('::before'), of('::after')]
  getSelection().selectAllChildren(own); const copied = String(getSelection()).trim(); getSelection().removeAllRanges(); own.style.width = own.style.maxWidth = ''
  return { text: e.textContent, copied, away: r.bottom <= box.top + 0.5, moved: Math.abs(r.top - box.top) > 0.5, tall: box.height, wide: box.width, head, tail } }`

/** `js` runs something in the page. */
export async function cuts(js) {
  const look = (at, wide) => js(`(${LOOK})(${at}, ${wide})`)
  const count = await js("document.querySelectorAll('.cut-text').length")
  assert.equal(count, 5)
  for (let at = 0; at < count; at++) for (const wide of [90, 160, 700, 131]) {
    const now = await look(at, wide), says = `text ${at} with ${wide}: ${JSON.stringify(now)}`, start = at === 1
    assert.equal(now.copied, now.text, says)
    assert.equal(now.tall, 20, says)
    // The last one is short.
    if (wide === 700 || at === 4) assert(!now.moved && !now.head[1] && !now.tail[1], says)
    else {
      const [head, tail] = start ? [0, now.wide] : [now.wide / 2, now.wide / 2]
      assert(now.away && now.tail[1] === 20 && Math.abs(now.tail[0] - tail) < 1 && Math.abs(now.head[0] - head) < 1, says)
    }
  }
}
