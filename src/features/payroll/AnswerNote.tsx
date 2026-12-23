import type { ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'

/** One line under the answer: what it is for, then what is wrong with it. It keeps its place, so the button never moves. */
export function Note({ error, children }: { error?: string | null; children: ReactNode }) {
  return <p id="answer-note" className={`answer-note ${error ? 'is-bad' : ''}`} role={error ? 'alert' : undefined}>{error ? <><CircleAlert size={18} />{error}</> : children}</p>
}
