import { Coins, PiggyBank, X } from 'lucide-react'
import { FREE_XLM, spendableXlm } from '../../lib/wallet-funds'
import { AccountProvider, useAccount } from '../../state/account'
import { formatAmount } from '../../state/amount'
import { payrollAssets } from '../../state/config'
import { ActivityProgress, TransactionActivity } from '../../ui/ActivityProgress'
import { Button, IconButton } from '../../ui/Button'
import { Sheet } from '../../ui/Sheet'
import { FundingReceipt } from './AccountSetupPrompts'
import { canRefillTestUsdc, needsXlmForTrustline } from './setup'
import './account.css'

const usdcAsset = payrollAssets.find(({ asset }) => asset.getCode() === 'USDC')?.asset

/** Look at test-USDC without changing the asset selected for a payroll. */
export function WalletRefillSheet({ onClose, onUpdated }: { onClose: () => void; onUpdated: () => void }) {
  return (
    <Sheet open label="Refill test wallet" onClose={onClose} maxWidth={480}>
      <AccountProvider assetOverride={usdcAsset}>
        <RefillFunds onClose={onClose} onUpdated={onUpdated} />
      </AccountProvider>
    </Sheet>
  )
}

function RefillFunds({ onClose, onUpdated }: { onClose: () => void; onUpdated: () => void }) {
  const account = useAccount()
  const { balances, funding, enabling, fundingAsset, fundingReceipt, checking } = account
  const busy = funding || enabling || fundingAsset
  const waiting = fundingReceipt?.status === 'pending'
  const canAddXlm = account.needsFunding || (balances !== null && balances.xlm < FREE_XLM)
  const addXlmFirst = account.needsFunding || needsXlmForTrustline(account)
  const usdcBalance = account.needsFunding || account.needsTrustline ? 'Enable USDC after adding test XLM for reserves.' : 'Checking your balance…'
  const doFunding = (action: () => Promise<unknown>) => { void action().finally(onUpdated) }

  return (
    <div className="wallet-refill">
      <header className="wallet-refill-heading">
        <h2 className="t-title m0">Refill test wallet</h2>
        <IconButton icon={<X />} label="Close wallet refill" onClick={onClose} />
      </header>
      <p className="t-body-sm m0">Practice funds on Stellar Testnet.</p>
      <div className="wallet-refill-assets">
        <section className="wallet-refill-row" aria-label="Test XLM">
          <div>
            <h3 className="t-subtitle m0">Test XLM</h3>
            <p className="t-body-sm m0">{balances ? `${formatAmount(spendableXlm(balances))} XLM to spend` : account.needsFunding ? 'Fund this wallet for the first time.' : 'Checking your balance…'}</p>
          </div>
          {canAddXlm && <Button label="Get test XLM" icon={<PiggyBank size={18} />} tone="secondary"
            loading={funding} disabled={busy && !funding} onClick={() => doFunding(account.fund)} />}
        </section>
        {usdcAsset && (
          <section className="wallet-refill-row" aria-label="Test USDC">
            <div>
              <h3 className="t-subtitle m0">Test-USDC</h3>
              <p className="t-body-sm m0">{addXlmFirst ? usdcBalance : account.needsTrustline ? 'Add a trustline to receive test-USDC.' : balances ? `${formatAmount(balances.asset)} test-USDC to spend` : usdcBalance}</p>
            </div>
            {!addXlmFirst && account.needsTrustline
              ? <Button label="Enable USDC" tone="secondary" loading={enabling} disabled={busy && !enabling}
                onClick={() => doFunding(account.enableAsset)} />
              : !addXlmFirst && (waiting || canRefillTestUsdc(account))
                ? <Button label={waiting ? 'Check refill' : 'Get 25 test-USDC'} icon={<Coins size={18} />} tone="secondary"
                  loading={waiting ? checking : fundingAsset} disabled={busy && !fundingAsset}
                  onClick={waiting ? account.refresh : () => doFunding(account.fundAsset)} />
                : null}
          </section>
        )}
      </div>
      {enabling && <TransactionActivity phase={account.transactionPhase ?? 'preparing'} title="Enabling USDC in your wallet" />}
      {(funding || fundingAsset) && <ActivityProgress title="Adding your Testnet funds"
        steps={['Ask for test money', 'See it in your wallet']} current={0} detail="This takes a few seconds." />}
      {account.error && <p className="account-error t-caption m0" role="alert">{account.error}</p>}
      {account.unanswered && <Button label="Check balance" tone="quiet" loading={checking} onClick={account.refresh} />}
      <FundingReceipt receipt={fundingReceipt} />
    </div>
  )
}
