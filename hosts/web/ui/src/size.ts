// How large the user wants letters. Most browsers have a setting for it, and Safari and Firefox enlarge only the text if they are asked to: both are in the size of the root.
// All that is enlarged as a whole needs nothing, as the page is a smaller one then.
import type { Ground } from './ground.ts'

/** As LARGE_TEXT in ui/engine/tailwind/types.blood, and in ui/html/document.blood for a page that a server wrote. */
const LARGE = 1.2

export class TextSize {
  /** So many times as large as usual. */
  times = 1

  constructor({ whole, top, ends }: Ground, changed: () => void) {
    const one = document.createElement('div')
    one.ariaHidden = 'true'
    // The root of somebody else's page says nothing of the user: there only text that is enlarged by itself counts.
    one.style.cssText = `position:absolute;top:0;left:0;width:1rem;height:0;font-size:${whole ? '1rem' : '16px'};visibility:hidden;pointer-events:none`
    ;(whole ? document.body : top).append(one)
    const read = () => {
      const times = parseFloat(getComputedStyle(one).fontSize) / 16 || 1, other = times !== this.times
      this.times = times
      top.classList.toggle('large-text', times >= LARGE)
      return other
    }
    read()
    // No event tells of it, but what is as wide as a letter gets another width.
    const sizes = new ResizeObserver(() => { if (read()) changed() })
    sizes.observe(one)
    ends.addEventListener('abort', () => { sizes.disconnect(); one.remove() })
  }
}
