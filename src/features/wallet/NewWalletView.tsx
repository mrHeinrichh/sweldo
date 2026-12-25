import { useEffect } from 'react'
import { PiggyBank } from 'lucide-react'
import { FREE_XLM } from '../../lib/wallet-funds'
import { useAccount } from '../../state/account'
import { formatAmount } from '../../state/amount'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { shortKey } from '../../ui/format'
import { PayrollPaper, PunchSlot } from '../../ui/Paper'
import { Trouble } from '../../ui/Trouble'
import { WalletPage } from './WalletPage'

/** Long enough to see the money land and read that it's ready. */
const READY_MS = 2600

/** A wallet Testnet has never heard of, right after it connects. Nothing works without a little XLM, and here it's free. */
export function NewWalletView() {
  const wallet = useWallet()
  const account = useAccount()
  const { session, isNew, closeSheet } = wallet
  const ready = !isNew
  useEffect(() => {
    if (!ready) return
    const timer = window.setTimeout(closeSheet, READY_MS)
    return () => window.clearTimeout(timer)
  }, [ready, closeSheet])
  return (
    <WalletPage
      title={ready ? 'Your wallet is ready.' : 'Your wallet is empty.'}
      help={(
        <span role="status">
          {ready
            ? 'The test money is in. It has no real value.'
            : account.funding
              ? 'Adding your test money. It takes about 5 seconds.'
              : `Get ${formatAmount(FREE_XLM)} XLM of free test money. It has no real value.`}
        </span>
      )}
      picture={ready ? 'done' : 'money'}
      bare
      warning={!ready && account.error && <Trouble trigger={account.error} text={account.error} />}
      actions={ready
        ? <Button key="next" label="Next" large onClick={closeSheet} />
        : (
          <>
            <Button label="Not now" tone="quiet" large disabled={account.funding} onClick={closeSheet} />
            <Button key="money" label="Get free money" icon={<PiggyBank />} large loading={account.funding} onClick={account.fund} />
          </>
        )}
    >
      <PayrollPaper>
        <div className="new-wallet-line">
          <PunchSlot state={ready ? 'punched' : account.funding ? 'working' : 'locked'} />
          <span className="t-mono">{shortKey(session?.address ?? '', 5)}</span>
          <span key={ready ? 'in' : 'empty'} className={`new-wallet-amount ${ready ? 'is-in' : ''}`}>{formatAmount(Math.floor(account.balances?.xlm ?? 0))} XLM</span>
        </div>
      </PayrollPaper>
    </WalletPage>
  )
}
