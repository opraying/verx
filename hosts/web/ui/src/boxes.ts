// Boxes in a text that may have only so many lines. A browser hides those that no line is left for, but the keyboard still gets to them: in a window of ours they are not there.

export class Boxes {
  readonly #sizes = new ResizeObserver(all => { for (const { target } of all) seat(target) })
  readonly #texts = new Set<Element>()
  constructor(ends: AbortSignal) { ends.addEventListener('abort', () => this.#sizes.disconnect()) }

  /** After each frame, with all such texts. */
  look(now: Element[]) {
    if (!now.length && !this.#texts.size) return
    for (const e of this.#texts) if (!now.includes(e)) { this.#texts.delete(e); this.#sizes.unobserve(e); e.removeAttribute('data-cut'); for (const b of e.querySelectorAll(':scope > [data-unseated]')) b.removeAttribute('data-unseated') }
    for (const e of now) { if (!this.#texts.has(e)) { this.#texts.add(e); this.#sizes.observe(e) }; seat(e) }
  }
}
function seat(text: Element) {
  // A browser would move what is hidden into sight for a field in it that has the focus, and show another line than the first. What is cut off does not move.
  const { webkitLineClamp: lines, textOverflow } = getComputedStyle(text)
  text.toggleAttribute('data-cut', lines !== 'none' && lines !== '' || textOverflow === 'ellipsis')
  const r = text.getBoundingClientRect()
  for (const box of text.querySelectorAll(':scope > .in-text')) { const b = box.getBoundingClientRect(); box.toggleAttribute('data-unseated', b.top >= r.bottom - 0.5 || b.left >= r.right - 0.5 || b.right <= r.left + 0.5) }
}
