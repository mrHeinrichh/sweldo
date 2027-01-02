import type { ReactNode } from 'react'
import { PiggyBank } from 'lucide-react'
import { canSpend, isRunningLow, spendableXlm } from '../../lib/wallet-funds'
import { useAccount } from '../../state/account'
import { formatAmount } from '../../state/amount'
import { useToast } from '../../state/toast'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { Trouble } from '../../ui/Trouble'

/** The one thing to do on a page whose button is this one. */
export const MONEY_FIRST = 'Get free test money first.'

/**
 * Free test money for a wallet that needs it before anything else: the line to say above the button, and the button.
 * A new wallet always does, and so does one that can't spend what comes next. With `low`, so does one with too little left
 * to lock anything. `null` when there's nothing to offer, or while the connect sheet is offering it in front of the page.
 */
export function useFreeMoney({ low = false, needs = 0n, why = 'Your wallet is empty. Test money is free, and has no real value.' }: {
  low?: boolean
  /** What the next step takes in XLM, in stroops. */
  needs?: bigint
  /** What a new wallet is told. */
  why?: string
} = {}): { detail: ReactNode; button: ReactNode } | null {
  const { needsFunding, balances, funding, fund, error } = useAccount()
  const { sheetOpen, offersMoney } = useWallet()
  const toast = useToast()
  const left = low && balances !== null && isRunningLow(balances) ? Math.floor(spendableXlm(balances)) : null
  const short = balances !== null && !canSpend(balances, needs)
  if ((sheetOpen && offersMoney) || !(needsFunding || short || left !== null)) return null
  const says = needsFunding ? why : short ? 'Your wallet needs a little more XLM for this. It’s free.' : `Your wallet is running low. It has ${formatAmount(left ?? 0)} XLM left to spend. More is free.`
  return {
    detail: funding
      ? <span role="status">Adding your test money. It takes about 5 seconds.</span>
      : error ? <Trouble trigger={error} text={error} /> : says,
    button: <Button label="Get free money" icon={<PiggyBank />} large loading={funding} onClick={async () => { if (await fund()) toast('Your test money is in. It has no real value.') }} />,
  }
}
