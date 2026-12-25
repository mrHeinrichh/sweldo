import { useEffect, useRef, type ReactNode } from 'react'
import { useReducedMotion } from './hooks'
import { Picture } from './Picture'
import { showAboveButton } from './scroll'
import './question.css'

/**
 * A warning, right beside the button that ran into it: the sign everybody knows, what's wrong in bold, and what to do
 * about it. It shakes each time it happens, and is never left behind the button. `stop` is for what must never be done, like handing over a secret key.
 */
export function Trouble({ title, text, trigger, stop = false, children }: {
  /** What's wrong. Left out when `text` is all there is to say. */
  title?: string
  text: string
  trigger: unknown
  stop?: boolean
  /** Something to press that helps. */
  children?: ReactNode
}) {
  const box = useRef<HTMLSpanElement>(null)
  const still = useReducedMotion()
  useEffect(() => {
    const node = box.current
    if (!node) return
    node.classList.remove('shake')
    void node.offsetWidth // restart the animation
    node.classList.add('shake')
    showAboveButton(node, !still)
  }, [trigger]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span ref={box} className={`trouble ${stop ? 'is-stop' : ''}`} role="alert">
      <Picture name={stop ? 'stop' : 'warning'} size={38} />
      <span className="trouble-words">
        {title && <strong>{title}</strong>}
        <span>{text}{children && <> {children}</>}</span>
      </span>
    </span>
  )
}
