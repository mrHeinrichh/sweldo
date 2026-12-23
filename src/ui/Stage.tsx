import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useWide } from './hooks'
import { PayrollPaper } from './Paper'
import './question.css'

/**
 * The page every question sits on. The question is on the left. From `lg` the paper it is about is on the right,
 * level with the title, in the same place on every page. `children` is the question's own column, a `.stage-main`.
 * With `flows` the paper is as long as it likes and the page scrolls, instead of the paper.
 */
export function Stage({ paper, flows = false, children }: { paper?: ReactNode; flows?: boolean; children: ReactNode }) {
  const wide = useWide()
  return (
    <div className={`stage ${flows ? 'is-flowing' : ''}`}>
      {children}
      {wide && paper && <aside className="stage-paper">{paper}</aside>}
    </div>
  )
}

/** The paper's own measurements, which `question.css` prints it at. */
const HEAD = 85
const LINE = 46

/**
 * Paper beside a question: a heading, then one line after another. It is exactly as long as what is on it, so it
 * feeds out a line when one is added and draws back when one goes.
 */
export function Slip({ header, count, children, label, scrolls = false }: {
  header: ReactNode
  /** Lines the paper has altogether. */
  count: number
  /** Prints the lines, given how many fit down the page. */
  children: (fit: number) => ReactNode
  /** Names the paper for screen readers. Without it, the paper only repeats what the question already says. */
  label?: string
  /** Lines past the end are scrolled to, instead of being left to the last line to sum up. */
  scrolls?: boolean
}) {
  const slip = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(9)
  const [fed, setFed] = useState(false)
  useLayoutEffect(() => {
    const column = slip.current?.parentElement
    if (!column) return
    const measure = () => {
      const style = getComputedStyle(column)
      const room = column.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
      if (room > 0) setFit(Math.max(3, Math.floor((room - HEAD) / LINE)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(column)
    const frame = requestAnimationFrame(() => setFed(true))
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [])
  // Half a line at the end says there is more to scroll to.
  const lines = !fed ? 0 : count <= fit ? count : scrolls ? fit - 0.5 : fit
  return (
    <div ref={slip} className={`slip ${scrolls ? 'is-scrolling' : ''}`} style={{ ['--lines' as string]: lines }} role={label ? 'region' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <PayrollPaper header={<div className="slip-head">{header}</div>}>{children(fit)}</PayrollPaper>
    </div>
  )
}

/** The same paper for lines of any height, like records that open. It scrolls once it reaches the end of the page. */
export function OpenSlip({ header, label, children }: { header: ReactNode; label?: string; children: ReactNode }) {
  return (
    <div className="slip is-open" role={label ? 'region' : undefined} aria-label={label}>
      <PayrollPaper header={<div className="slip-head">{header}</div>}>{children}</PayrollPaper>
    </div>
  )
}

/** Paper with nothing on it yet, headed with what it will hold. */
export function BlankPaper({ title, lines = 6 }: { title?: string; lines?: number }) {
  return (
    <Slip count={lines} header={title ? <span className="t-title">{title}</span> : <span className="slip-who"><span className="slip-blank is-name" /><span className="slip-blank" /></span>}>
      {(fit) => Array.from({ length: Math.min(fit, lines) }, (_, index) => <div key={index} className="slip-line" />)}
    </Slip>
  )
}
