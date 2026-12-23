import type { ReactNode } from 'react'
import { PiggyBank } from 'lucide-react'
import { isRunningLow, spendableXlm } from '../../lib/wallet-funds'
import { useAccount } from '../../state/account'
import { formatAmount } from '../../state/amount'
import { useToast } from '../../state/toast'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { Trouble } from '../../ui/Trouble'

/**
 * Free test money for a wallet that needs it before anything else: the line to say above the button, and the button.
 * A new wallet always does. With `low`, so does one with too little left to lock anything. `null` when there's nothing
 * to offer, or while the connect sheet is offering it in front of the page.
 */
export function useFreeMoney({ low = false, why = 'This wallet is new and still empty. Test XLM is free, and has no real value.' }: {
  low?: boolean
  /** What a new wallet is told. */
  why?: string
} = {}): { detail: ReactNode; button: ReactNode } | null {
  const { needsFunding, balances, funding, fund, error } = useAccount()
  const { sheetOpen, offersMoney } = useWallet()
  const toast = useToast()
  const left = low && balances !== null && isRunningLow(balances) ? Math.floor(spendableXlm(balances)) : null
  if ((sheetOpen && offersMoney) || (!needsFunding && left === null)) return null
  const says = needsFunding ? why : `This wallet is running low. It has ${formatAmount(left ?? 0)} XLM left to spend. More is free.`
  return {
    detail: funding
      ? <span role="status">Stellar is adding your test XLM. It takes about 5 seconds.</span>
      : error ? <Trouble trigger={error} text={error} /> : says,
    button: <Button label="Get free test XLM" icon={<PiggyBank />} large loading={funding} onClick={async () => { if (await fund()) toast('Your test XLM is in. It has no real value.') }} />,
  }
}
