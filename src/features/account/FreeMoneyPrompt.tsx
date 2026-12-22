import { PiggyBank } from 'lucide-react'
import { FREE_XLM, isRunningLow, spendableXlm } from '../../lib/wallet-funds'
import { useAccount } from '../../state/account'
import { formatAmount } from '../../state/amount'
import { useToast } from '../../state/toast'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { Collapse } from '../../ui/Notice'
import { AddingFunds, Prompt } from './AccountSetupPrompts'
import './account.css'

/**
 * Whether to offer free test money: always to a new wallet, and with `low` also to one with too little left to lock
 * anything. Not while the connect sheet is offering it in front of the page.
 */
export function useNeedsMoney(low = false) {
  const { needsFunding, balances } = useAccount()
  const { sheetOpen, offersMoney } = useWallet()
  if (sheetOpen && offersMoney) return false
  return needsFunding || (low && balances !== null && isRunningLow(balances))
}

export function FreeMoneyPrompt({ low = false }: { low?: boolean }) {
  const { balances, funding, fund, error } = useAccount()
  const toast = useToast()
  const open = useNeedsMoney(low)
  const state = balances ? `It has ${formatAmount(Math.floor(spendableXlm(balances)))} XLM left to spend.` : 'It’s still empty.'
  return (
    <Collapse open={open} className="free-money">
      {open && (
        <div className="account-prompts">
          <Prompt icon={<PiggyBank size={24} />} title={balances ? 'This wallet is running low' : 'This wallet is new'} body={`${state} Get ${formatAmount(FREE_XLM)} test XLM for free. It has no real value.`}>
            <Button label="Get free test XLM" loading={funding} onClick={async () => { if (await fund()) toast('Your test XLM is in. It has no real value.') }} />
          </Prompt>
          {funding && <AddingFunds />}
          {error && <p className="t-caption account-error" role="alert">{error}</p>}
        </div>
      )}
    </Collapse>
  )
}
