import { useEffect } from 'react'
import Lenis from 'lenis'
import { useReducedMotion } from './hooks'

/** The shell's scrolling element — the Flutter app's page scroll view. */
export function pageScroller(): HTMLElement {
  return (document.querySelector('.shell-main') as HTMLElement | null) ?? (document.scrollingElement as HTMLElement)
}

/**
 * Momentum scrolling, mounted by the landing page only. Every other
 * destination keeps the platform's own scrolling, exactly as the Flutter
 * app leaves its form pages on the default physics.
 */
export function useSmoothScroll() {
  const reduced = useReducedMotion()
  useEffect(() => {
    if (reduced) return
    const wrapper = pageScroller()
    const content = wrapper.firstElementChild as HTMLElement | null
    if (!content || wrapper === document.scrollingElement) return
    const lenis = new Lenis({
      wrapper,
      content,
      duration: 1.05,
      // The same ease-out-cubic the rest of the app enters on.
      easing: (t: number) => 1 - Math.pow(1 - t, 3),
      smoothWheel: true,
      // Sheets, dialogs and anything that scrolls itself keep their own scroll.
      prevent: (node: HTMLElement) => !!node.closest?.('.sw-sheet, .sw-dialog, [data-lenis-prevent]'),
    })
    let frame = requestAnimationFrame(function raf(time: number) {
      lenis.raf(time)
      frame = requestAnimationFrame(raf)
    })
    return () => {
      cancelAnimationFrame(frame)
      lenis.destroy()
    }
  }, [reduced])
}
