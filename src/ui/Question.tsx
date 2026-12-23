import { Children, type ReactNode } from 'react'
import { ChevronLeft, X } from 'lucide-react'
import './question.css'

/**
 * One question, one answer, one button. Every choice in Sweldo is laid out by
 * this: the question at the top, its answer in the middle, and what the answer
 * means right above the button that moves on.
 */
export function Question({ id, title, help, art, notice, children, detail, actions, direction = 1, plain = false, steady = false }: {
  /** Changes with the question, so the next one rolls in. */
  id: string
  title: string
  help?: ReactNode
  /** The one thing to look at when there's nothing to choose; the words then sit by the button. */
  art?: ReactNode
  /** Anything in the way of answering: an error, a wallet to set up, a signature in progress. */
  notice?: ReactNode
  children?: ReactNode
  /** What the current answer means, updated as it changes. */
  detail?: ReactNode
  actions: ReactNode
  direction?: 1 | -1
  /** For answers that flow down the page (lists, text), rather than fill it. */
  plain?: boolean
  /** Keeps the middle where it is while the words around it change. */
  steady?: boolean
}) {
  // An answer that fills the page is a wheel. Without an answer, the button follows the words.
  const answered = Children.toArray(children).length > 0
  const kind = art ? 'has-art' : !answered ? 'is-bare' : plain ? 'is-plain' : 'has-wheel'
  return (
    <div className={`question ${kind} ${steady ? 'is-steady' : ''}`}>
      {art && <div className="question-art" key={`${id}-art`}>{art}</div>}
      <div className="question-head" key={id} style={{ ['--roll' as string]: direction }}>
        <h1 className="question-title" id="question-title" tabIndex={-1}>{title}</h1>
        {help && <p className="question-help">{help}</p>}
      </div>
      {notice && <div className="question-notice">{notice}</div>}
      {!art && answered && <div className="question-body">{children}</div>}
      {(detail !== undefined || actions) && (
        <div className="question-foot">
          {detail !== undefined && <div className="question-detail"><span>{detail}</span></div>}
          <div className="question-actions">{actions}</div>
        </div>
      )}
    </div>
  )
}

/** Back, how far along you are, and a way out. Nothing else competes with the question. */
export function QuestionBar({ at, of, onBack, onClose, backLabel = 'Back', closeLabel = 'Close', disabled }: {
  at: number; of: number; onBack: () => void
  /** Left out where the questions can't be skipped. */
  onClose?: () => void
  backLabel?: string; closeLabel?: string; disabled?: boolean
}) {
  return (
    <div className="question-bar" data-tour="question-bar">
      <button type="button" className="question-bar-button" onClick={onBack} disabled={disabled} aria-label={backLabel} title={backLabel}><ChevronLeft size={24} /></button>
      <div className="question-slots" role="img" aria-label={`Question ${at + 1} of ${of}`}>
        {Array.from({ length: of }, (_, i) => (
          <span key={i} className={`question-slot ${i < at ? 'is-punched' : i === at ? 'is-ready' : ''}`} />
        ))}
      </div>
      {onClose
        ? <button type="button" className="question-bar-button" onClick={onClose} disabled={disabled} aria-label={closeLabel} title={closeLabel}><X size={22} /></button>
        : <span className="question-bar-gap" />}
    </div>
  )
}
