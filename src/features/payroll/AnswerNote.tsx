import type { ReactNode } from 'react'
import { Trouble } from '../../ui/Trouble'
import type { Problem } from './person'

/** Under the box: what's wrong with the answer, or a line about it. It keeps its place, so the button never moves. */
export function Note({ problem, trigger, children }: { problem?: Problem | null; trigger?: unknown; children?: ReactNode }) {
  return (
    <div id="answer-note" className="answer-note">
      {problem ? <Trouble trigger={trigger} title={problem.title} text={problem.text} /> : children && <p>{children}</p>}
    </div>
  )
}
