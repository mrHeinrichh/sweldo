import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useReducedMotion } from './hooks'

/** Tailwind's `animate-ping`: a solid dot with a ring that keeps radiating. */
export function PingDot({ color = 'var(--payday)', size = 8 }: { color?: string; size?: number }) {
  return (
    <span className="sw-ping" style={{ width: size, height: size, ['--ping' as string]: color }} aria-hidden>
      <span />
      <span />
    </span>
  )
}

/** Fades and rises a section into place the first time it scrolls into view. */
export function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const node = ref.current
    if (!node || shown) return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.intersectionRatio >= 0.12)) {
        window.setTimeout(() => setShown(true), delay)
        observer.disconnect()
      }
    }, { threshold: [0, 0.12, 0.5] })
    observer.observe(node)
    return () => observer.disconnect()
  }, [delay, shown])
  return <div ref={ref} className={`sw-reveal ${shown || reduced ? 'shown' : ''} ${className}`}>{children}</div>
}

/** Whether `node` has scrolled into view (fraction ≥ threshold). */
export function useInView<T extends Element>(threshold = 0.3) {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) setInView(entry.intersectionRatio >= threshold)
    }, { threshold: [0, threshold, 1] })
    observer.observe(node)
    return () => observer.disconnect()
  }, [threshold])
  return [ref, inView] as const
}

/** Animates a number toward `target` (Flutter's TweenAnimationBuilder). */
export function useTween(target: number, duration: number, curve: (t: number) => number = (t) => t) {
  const reduced = useReducedMotion()
  const [value, setValue] = useState(target)
  const current = useRef(target)
  useEffect(() => {
    if (reduced || duration <= 0) {
      current.current = target
      setValue(target)
      return
    }
    const begin = current.current
    if (begin === target) return
    const started = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / duration)
      const next = begin + (target - begin) * curve(t)
      current.current = next
      setValue(next)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, duration, reduced])
  return value
}
