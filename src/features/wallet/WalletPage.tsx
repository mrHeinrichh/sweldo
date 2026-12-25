import type { ReactNode } from 'react'
import { ChevronLeft, X } from 'lucide-react'
import { Picture, type PictureName } from '../../ui/Picture'

/** The way back, how far along you are, and the way out. */
export function WalletBar({ step, of, onBack, onClose }: { step?: number; of: number; onBack?: () => void; onClose: () => void }) {
  return (
    <div className="wallet-bar">
      {onBack ? <button type="button" className="question-bar-button" aria-label="Back" title="Back" onClick={onBack}><ChevronLeft size={26} /></button> : <span />}
      {step ? <span className="wallet-bar-step">Step {step} of {of}</span> : <span />}
      <button type="button" className="question-bar-button" aria-label="Close" title="Close" onClick={onClose}><X size={24} /></button>
    </div>
  )
}

/** One thing to do: what it is in big words, how it's done in moving pictures, and the button that goes on. */
export function WalletPage({ title, help, picture, bare, children, warning, actions }: {
  title: string
  help?: ReactNode
  /** Beside the title, for a page that has no other picture. */
  picture?: PictureName
  /** With next to nothing else on it, a phone shows the picture as large as it can, and one button under the other. */
  bare?: boolean
  children?: ReactNode
  /** What went wrong, right above the button. */
  warning?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className={`wallet-page ${bare ? 'is-bare' : ''}`}>
      <div className="wallet-page-head">
        <div>
          <h2 className="wallet-page-title">{title}</h2>
          {help && <p className="wallet-page-help">{help}</p>}
        </div>
        {picture && <Picture name={picture} size={72} />}
      </div>
      {children}
      {(warning || actions) && <div className="wallet-page-foot">{warning}{actions && <div className="wallet-page-actions">{actions}</div>}</div>}
    </div>
  )
}
