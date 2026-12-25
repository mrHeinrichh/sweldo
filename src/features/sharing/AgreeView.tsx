import { Button } from '../../ui/Button'
import { PayrollPaper, PunchSlot } from '../../ui/Paper'
import { Trouble } from '../../ui/Trouble'
import { WalletPage } from '../wallet/WalletPage'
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
    <WalletPage
      title="Can we keep your test?"
      help="Sweldo is still being tested. Every test is saved and shown to the Stellar grant team."
      warning={blocked && <Trouble trigger={blocked} title="Your answer can’t be saved." text="This browser is blocking site storage. Allow it for this site, then try again." />}
      actions={(
        <>
          <Button label="Not now" tone="quiet" large onClick={onLeave} />
          <Button label="I agree" large onClick={onAgree} />
        </>
      )}
    >
      <PayrollPaper>
        {SHARED.map(({ title, note }) => (
          <div key={title} className="agree-line">
            <PunchSlot state="punched" />
            <span className="agree-text"><span className="t-subtitle">{title}</span><span className="t-body-sm">{note}</span></span>
          </div>
        ))}
      </PayrollPaper>
      <p className="agree-note">We never see your password or your secret words. To stop, disconnect your wallet.</p>
    </WalletPage>
  )
}
