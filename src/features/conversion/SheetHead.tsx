import { X } from 'lucide-react'

/** What this is about, or what is happening now, and the way out where there is one. */
export function SheetHead({ title, onClose }: { title: string; onClose?: () => void }) {
  return (
    <div className="conversion-head">
      <h2 className="t-title m0">{title}</h2>
      {onClose && <button type="button" className="conversion-close" onClick={onClose} aria-label="Close" title="Close"><X size={24} /></button>}
    </div>
  )
}
