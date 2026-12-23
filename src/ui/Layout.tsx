import { forwardRef, type ReactNode } from 'react'
import { useNow } from './hooks'

/** Holds content to the page's margins, the same ones the questions sit on. */
export const ContentWidth = forwardRef<HTMLDivElement, { children: ReactNode; className?: string; flush?: boolean }>(
  function ContentWidth({ children, className = '', flush }, ref) {
    return <div ref={ref} className={`sw-content ${flush ? 'flush' : ''} ${className}`}>{children}</div>
  },
)

/** Rebuilds once a second with the current time. */
export function SecondTicker({ children }: { children: (now: Date) => ReactNode }) {
  const now = useNow()
  return <>{children(now)}</>
}
