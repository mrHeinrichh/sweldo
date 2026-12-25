/** The nearest ancestor that scrolls vertically (the shell's page area). */
function scrollParent(element: Element): HTMLElement {
  let node = element.parentElement
  while (node) {
    const overflow = getComputedStyle(node).overflowY
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight) return node
    node = node.parentElement
  }
  return document.scrollingElement as HTMLElement
}

/**
 * Flutter's Scrollable.ensureVisible: `alignment` 0 puts the element's top at
 * the top of the viewport, 1 puts its bottom at the bottom.
 */
export function ensureVisible(element: Element, alignment: number, smooth = true) {
  const scroller = scrollParent(element)
  const rect = element.getBoundingClientRect()
  const viewport = scroller === document.scrollingElement
    ? { top: 0, height: window.innerHeight }
    : { top: scroller.getBoundingClientRect().top, height: scroller.clientHeight }
  const target = scroller.scrollTop + (rect.top - viewport.top) - (viewport.height - rect.height) * alignment
  const max = scroller.scrollHeight - scroller.clientHeight
  scroller.scrollTo({ top: Math.max(0, Math.min(max, target)), behavior: smooth ? 'smooth' : 'auto' })
}

/**
 * Brings something out from under the button that stays at the bottom of the page, when that's where it is. `first` stays in
 * view as well, for as long as there's room for both.
 */
export function showAboveButton(element: Element, smooth = true, first = element) {
  const foot = element.closest('.question, .wallet-page')?.querySelector('.question-foot, .wallet-page-foot')
  if (!foot || foot.contains(element)) return
  const scroller = scrollParent(element)
  const top = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top
  const hidden = Math.min(element.getBoundingClientRect().bottom + 12 - foot.getBoundingClientRect().top, first.getBoundingClientRect().top - top - 8)
  if (hidden > 0) scroller.scrollBy({ top: hidden, behavior: smooth ? 'smooth' : 'auto' })
}
