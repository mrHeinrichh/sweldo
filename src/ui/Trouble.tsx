import { useEffect, useRef, type ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'
import './question.css'

/**
 * What went wrong and what to do about it, on the line above the button. In the same voice as a typed answer's: red,
 * and one shake each time it happens. Nothing on the page moves to make room for it.
 */
export function Trouble({ text, trigger, children }: { text: string; trigger: unknown; children?: ReactNode }) {
  const line = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const node = line.current
    if (!node) return
    node.classList.remove('shake')
    void node.offsetWidth // restart the animation
    node.classList.add('shake')
  }, [trigger])
  return (
    <span ref={line} className="question-trouble" role="alert">
      <CircleAlert size={18} />
      <span>{text}{children && <> {children}</>}</span>
    </span>
  )
}
