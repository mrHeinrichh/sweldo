import { Button } from '../../ui/Button'
import { AnimatedNotice } from '../../ui/Notice'
import { PayrollPaper, PunchSlot } from '../../ui/Paper'
import './sharing.css'

/** Everything that is shared, in the order it happens. */
const SHARED = [
  { title: 'What you do', note: 'Connecting, locking and claiming' },
  { title: 'Your Stellar receipts', note: 'They publicly show wallets and amounts' },
  { title: 'Your answers', note: 'Four quick questions after your first payroll or claim' },
  { title: 'Screenshots and a recording', note: 'Of this page only, with names you type into a payroll hidden' },
]

/**
 * Asked before the wallet choices while Sweldo is on Testnet. Without a yes no
 * wallet connects, and nothing is sent.
 */
export function AgreeView({ blocked, onAgree, onLeave }: { blocked?: boolean; onAgree: () => void; onLeave: () => void }) {
  return (
    <div className="agree">
      <h2 className="t-title m0">Can we keep your test?</h2>
      <p className="t-body-sm m0 agree-lede">
        Sweldo is still being tested, so every test is saved and shown to the Stellar grant team. You can connect a wallet once you agree.
      </p>
      <PayrollPaper>
        {SHARED.map(({ title, note }) => (
          <div key={title} className="agree-line">
            <PunchSlot state="locked" />
            <span className="agree-text"><span className="t-subtitle">{title}</span><span className="t-body-sm">{note}</span></span>
          </div>
        ))}
      </PayrollPaper>
      <p className="t-body-sm m0 agree-note">Never your password or recovery phrase. To stop, disconnect your wallet.</p>
      <AnimatedNotice data={blocked ? { tone: 'error', text: 'This browser is blocking site storage, so your answer can’t be saved. Allow it for this site, then try again.' } : null} />
      <div className="agree-actions">
        <Button label="Agree and choose a wallet" large expand onClick={onAgree} />
        <Button label="Not now" tone="quiet" large expand onClick={onLeave} />
      </div>
    </div>
  )
}
