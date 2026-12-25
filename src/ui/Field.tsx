import { useId, type ReactNode, type Ref } from 'react'
import './field.css'

/**
 * A box to type in that looks like one. What goes in it is written above in bold, an example waits inside in gray, and its
 * edge says how it's going: green once it can be used, red when it can't.
 */
export function Field({ label, optional = false, state, end, boxRef, className = '', children }: {
  label: string
  optional?: boolean
  state?: 'good' | 'bad' | null
  /** At the end of the box: a button that fills it in, or what the number stands for. */
  end?: ReactNode
  boxRef?: Ref<HTMLDivElement>
  className?: string
  /** The input, which gets this id so the label belongs to it. */
  children: (id: string) => ReactNode
}) {
  const id = useId()
  return (
    <div className="answer-field">
      <label className="answer-label" htmlFor={id}>{label}{optional && <span> (optional)</span>}</label>
      <div ref={boxRef} className={`answer-box ${state ? `is-${state}` : ''} ${className}`}>{children(id)}{end}</div>
    </div>
  )
}
