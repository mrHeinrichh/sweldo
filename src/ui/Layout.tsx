import { forwardRef, type ReactNode } from 'react'
import { useNow } from './hooks'

/** Centers page content and caps its width: `px-4 sm:px-6 lg:px-8`. */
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
