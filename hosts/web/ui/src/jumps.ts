// What the app scrolls at once is no movement, and `Ui.scrolling` does not tell of it. A browser says the same of both.
const all = new WeakSet<Element>()

/** `go` scrolls `e`. If it is smooth, it has not gone anywhere yet, and is told as any movement is. */
export function jump(e: Element, go: () => void) {
  const { scrollLeft: x, scrollTop: y } = e
  go()
  if (e.scrollLeft !== x || e.scrollTop !== y) all.add(e)
}
/** Tells once more where `e` is, which nobody heard when it went there. That is no movement either. */
export function retell(e: Element) { all.add(e); e.dispatchEvent(new Event('scroll')) }
/** Whether what `e` tells now of its scroll is a jump. It is asked once for each. */
export const jumped = (e: Element): boolean => all.delete(e)
