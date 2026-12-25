import { Children, type ReactNode } from 'react'
import { ChevronLeft, X } from 'lucide-react'
import { Picture, type PictureName } from './Picture'
import './question.css'

/**
 * One question, one answer, one button. Every page in Sweldo is laid out by
 * this: the question at the top, the one thing to do about it beside a moving
 * picture, the answer in the middle, and what the answer means right above the
 * button that moves on.
 */
export function Question({ id, title, help, picture, notice, children, detail, actions, direction = 1, plain = false, steady = false }: {
  /** Changes with the question, so the next one rolls in. */
  id: string
  title: string
  /** What to do on this page, in one short line. */
  help?: ReactNode
  /** Shows it, too. With nothing to choose, a phone has room to show it large. */
  picture?: PictureName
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
  const kind = !answered ? 'is-bare' : plain ? 'is-plain' : 'has-wheel'
  return (
    <div className={`question ${kind} ${steady ? 'is-steady' : ''}`}>
      <div className="question-head" key={id} style={{ ['--roll' as string]: direction }}>
        <h1 className="question-title" id="question-title" tabIndex={-1}>{title}</h1>
        {help && <Ask picture={picture}>{help}</Ask>}
      </div>
      {notice && <div className="question-notice">{notice}</div>}
      {answered && <div className="question-body">{children}</div>}
      {(detail !== undefined || actions) && (
        <div className="question-foot">
          {detail !== undefined && <div className="question-detail"><span>{detail}</span></div>}
          <div className="question-actions">{actions}</div>
        </div>
      )}
    </div>
  )
}

/** What to do here, with a moving picture of it. */
export function Ask({ picture, children }: { picture?: PictureName; children: ReactNode }) {
  return (
    <div className="question-ask">
      {picture && <Picture name={picture} size={56} />}
      <p className="question-help">{children}</p>
    </div>
  )
}

/** Back, how far along you are, and a way out. Nothing else competes with the question. Past the last one, it's all done. */
export function QuestionBar({ at, of, word = 'Step', onBack, onClose, backLabel = 'Back', closeLabel = 'Close', disabled }: {
  at: number; of: number
  /** What is being counted. */
  word?: string
  onBack: () => void
  /** Left out where the questions can't be skipped. */
  onClose?: () => void
  backLabel?: string; closeLabel?: string; disabled?: boolean
}) {
  return (
    <div className="question-bar" data-tour="question-bar">
      <button type="button" className="question-bar-button" onClick={onBack} disabled={disabled} aria-label={backLabel} title={backLabel}><ChevronLeft size={24} /></button>
      <div className="question-count">
        <span>{at < of ? `${word} ${at + 1} of ${of}` : 'All done'}</span>
        <span className="question-slots" aria-hidden>
          {Array.from({ length: of }, (_, i) => (
            <span key={i} className={`question-slot ${i < at ? 'is-punched' : i === at ? 'is-ready' : ''}`} />
          ))}
        </span>
      </div>
      {onClose
        ? <button type="button" className="question-bar-button" onClick={onClose} disabled={disabled} aria-label={closeLabel} title={closeLabel}><X size={22} /></button>
        : <span className="question-bar-gap" />}
    </div>
  )
}
