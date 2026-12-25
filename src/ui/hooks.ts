import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type RefObject } from 'react'
import { showAboveButton } from './scroll'

// Tailwind's breakpoints, matching the Flutter app's `Breakpoint` enum.
export const BREAKPOINTS = { sm: 640, md: 768, lg: 1024, xl: 1280 } as const
export type Breakpoint = keyof typeof BREAKPOINTS

function subscribeResize(callback: () => void) {
  window.addEventListener('resize', callback)
  return () => window.removeEventListener('resize', callback)
}

export function useWidth() {
  return useSyncExternalStore(subscribeResize, () => window.innerWidth, () => 1280)
}

/** `true` from the breakpoint up, like Tailwind's `md:` prefix. */
export function useUp(bp: Breakpoint) {
  return useWidth() >= BREAKPOINTS[bp]
}

/** Desktop layout from `lg` (1024px) up, as in the Flutter app. */
export function useWide() {
  return useUp('lg')
}

/** Mobile-first cascade: `responsive(16, { sm: 24, lg: 32 })`. */
export function useResponsive<T>(base: T, overrides: Partial<Record<Breakpoint, T>>): T {
  const width = useWidth()
  let value = base
  for (const bp of ['sm', 'md', 'lg', 'xl'] as Breakpoint[]) {
    if (overrides[bp] !== undefined && width >= BREAKPOINTS[bp]) value = overrides[bp] as T
  }
  return value
}

function subscribeMotion(callback: () => void) {
  const query = window.matchMedia('(prefers-reduced-motion: reduce)')
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}

export function useReducedMotion() {
  return useSyncExternalStore(subscribeMotion, () => window.matchMedia('(prefers-reduced-motion: reduce)').matches, () => false)
}

/** The current time, ticking once a second. */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(timer)
  }, [intervalMs])
  return now
}

/**
 * True once `stage` has lasted `milliseconds` in front of somebody. Time away from the page doesn't count: whoever
 * comes back from their wallet app has only just started to wait.
 */
export function useOverdue(stage: string | number, milliseconds: number) {
  const [late, setLate] = useState<string | number>()
  useEffect(() => {
    const wait = () => window.setTimeout(() => setLate(stage), milliseconds)
    let timer = wait()
    const moved = () => {
      window.clearTimeout(timer)
      setLate(undefined)
      if (document.visibilityState === 'visible') timer = wait()
    }
    document.addEventListener('visibilitychange', moved)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', moved)
    }
  }, [stage, milliseconds])
  return late === stage
}

export function isPhonePlatform() {
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
}

/** What's being typed, and what's said about it, in view above the button. */
function showTyped() {
  const box = document.activeElement
  if (!(box instanceof HTMLInputElement || box instanceof HTMLTextAreaElement)) return
  const about = document.getElementById(box.getAttribute('aria-describedby') ?? '')
  showAboveButton(about ?? box, !window.matchMedia('(prefers-reduced-motion: reduce)').matches, box)
}

/**
 * Keeps the button above the phone keyboard. iOS lays its keyboard over the
 * page, so the space it covers is measured and given back as `--keyboard`.
 * Little of the page is left then: it rolls up to what's being typed.
 */
export function useKeyboardSpace() {
  useEffect(() => {
    const view = window.visualViewport
    if (!view) return
    const root = document.documentElement
    // Small differences are the browser's own bars, not a keyboard.
    const KEYBOARD = 120
    // Android makes the whole page shorter instead. Either way less of it is seen than a moment ago.
    let width = 0, tallest = 0, frame = 0
    const measure = () => {
      const covered = window.innerHeight - view.height - view.offsetTop
      root.style.setProperty('--keyboard', `${covered > KEYBOARD ? Math.round(covered) : 0}px`)
      tallest = width === window.innerWidth ? Math.max(tallest, view.height) : view.height
      width = window.innerWidth
    }
    const show = () => {
      cancelAnimationFrame(frame)
      if (tallest - view.height > KEYBOARD) frame = requestAnimationFrame(showTyped)
    }
    const resized = () => { measure(); show() }
    measure()
    view.addEventListener('resize', resized)
    view.addEventListener('scroll', measure)
    document.addEventListener('focusin', show)
    document.addEventListener('input', show)
    return () => {
      cancelAnimationFrame(frame)
      view.removeEventListener('resize', resized)
      view.removeEventListener('scroll', measure)
      document.removeEventListener('focusin', show)
      document.removeEventListener('input', show)
      root.style.removeProperty('--keyboard')
    }
  }, [])
}

/** Gives a text box the height its text needs, in browsers where `field-sizing: content` doesn't. */
export function useGrowingBox(ref: RefObject<HTMLTextAreaElement | null>, text: string) {
  useLayoutEffect(() => {
    const box = ref.current
    if (!box || CSS.supports('field-sizing', 'content')) return
    const fit = () => {
      box.style.height = 'auto'
      box.style.height = `${box.scrollHeight}px`
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [ref, text])
}
