// The keys that are pressed while the page waits to show what the app has made already (`Page.#holds_back`). They are meant for that: an arrow after the key that opened a menu is for the menu.
// So they are kept, and go to whoever has the focus once it is there. Tab and what has Ctrl or ⌘ in it stays with the browser.
import { focusIn, type Ground } from './ground.ts'

const KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'Enter', 'Escape'])
const writes = (e: EventTarget | null | undefined) => e instanceof HTMLTextAreaElement || e instanceof HTMLInputElement && !['checkbox', 'radio', 'range', 'button'].includes(e.type) || e instanceof HTMLElement && e.isContentEditable

/** Keeps them until what it returns is called, which has them pressed. */
export function meanwhile(ground: Ground): () => void {
  const kept: KeyboardEvent[] = []
  const keep = (e: KeyboardEvent) => {
    const at = e.composedPath()[0]
    // What is typed is in the field already, and the app hears of it from there.
    if (writes(at) || e.isComposing || e.ctrlKey || e.metaKey || !KEYS.has(e.key) && [...e.key].length !== 1) return
    if (!ground.whole && !e.composedPath().includes(ground.root)) return
    e.preventDefault(); e.stopImmediatePropagation()
    kept.push(e)
  }
  addEventListener('keydown', keep, { capture: true, signal: ground.ends })
  return () => {
    removeEventListener('keydown', keep, { capture: true })
    for (const { key, code, shiftKey, altKey, repeat } of kept) {
      const to = focusIn(ground.root) ?? document.body
      if (!to.dispatchEvent(new KeyboardEvent('keydown', { key, code, shiftKey, altKey, repeat, bubbles: true, cancelable: true, composed: true }))) continue
      // What a browser does with a key by itself it does not do for one that comes from here.
      if (writes(to)) { if (key === 'Enter' ? to instanceof HTMLTextAreaElement : [...key].length === 1) document.execCommand('insertText', false, key === 'Enter' ? '\n' : key) }
      else if ((key === 'Enter' || key === ' ') && to instanceof HTMLElement && to.matches('button, a[href]')) to.click()
    }
  }
}
