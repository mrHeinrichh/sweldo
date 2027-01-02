import type { ReactNode } from 'react'
import { LockKeyhole, PiggyBank, Wallet } from 'lucide-react'
import { MOST_AT_ONCE, refillFor, xlmForRefill } from '../../lib/refill'
import { canSpend } from '../../lib/wallet-funds'
import { walletName } from '../../lib/wallets/names'
import { useAccount } from '../../state/account'
import { explorer, MAX_OPERATIONS } from '../../state/config'
import { usePayrollForm } from '../../state/payroll-form'
import { useRefill } from '../../state/refill'
import { useWallet } from '../../state/wallet'
import { ActivityProgress, TransactionActivity } from '../../ui/ActivityProgress'
import { Button } from '../../ui/Button'
import { ExternalLink } from '../../ui/ExternalLink'
import { plural } from '../../ui/format'
import { Trouble } from '../../ui/Trouble'
import { setupNeeded } from '../account/setup'
import { useFeedbackDue } from '../sharing/useFeedbackDue'
import { Coverage } from './LockLine'
import { firstName, possessive } from './person'
import type { Fix } from './PayrollTerms'

/**
 * What stands right above the last button, and on it. One thing at a time, the
 * one most in the way first: an error, no wallet, how the last one went, an answer
 * that can't be used, a wallet that isn't set up, too little money. The button does whatever comes next, so
 * there is never a second one to choose from. With nothing in the way, the line says the
 * wallet covers the payroll and the button locks it.
 */
export function useLockStep(onFix: Fix): { detail: ReactNode; button: ReactNode } {
  const form = usePayrollForm()
  const wallet = useWallet()
  const account = useAccount()
  const refill = useRefill()
  const { state, cover } = form
  const { session } = wallet
  const asset = account.assetCode
  const { notice } = state
  /** How the last try went is said before anything else, wherever the button leads. */
  const step = (button: ReactNode, detail?: ReactNode) => ({
    button,
    detail: notice?.tone === 'error' || notice?.tone === 'caution'
      ? <Trouble trigger={notice} text={notice.text}>{notice.link && <ExternalLink href={notice.link} label={notice.linkLabel ?? 'View transaction'} />}</Trouble>
      // Saying no in the wallet is a choice, not something that went wrong.
      : notice?.tone === 'info' ? <span role="status">{notice.text}</span> : detail,
  })

  const problem = useProblem(onFix)
  const due = useFeedbackDue()
  // The sheet shows how to switch it, picture by picture.
  if (session && !session.onTestnet) return step(<Button data-tour="lock" label="Switch to Test Net" icon={<Wallet />} large onClick={wallet.openSheet} />, <Trouble trigger={session.network} text="Your wallet is on another network." />)
  if (!session) return step(<Button data-tour="lock" label="Connect wallet" icon={<Wallet />} large onClick={wallet.openSheet} />, 'You need a wallet to lock it.')

  if (due) return step(due.button, due.help)

  if (problem) return step(<Button data-tour="lock" label={problem.fix} large onClick={problem.go} />, <Trouble trigger={problem.text} text={problem.text} />)

  const setup = setupNeeded(account)
  const unsettled = account.error && <Trouble trigger={account.error} text={account.error} />
  // While it's being seen to, the strip stands where the button was: one sign of progress, and nothing to press twice.
  if (account.funding || account.fundingAsset) {
    return { button: null, detail: <ActivityProgress title="Adding your Testnet funds" steps={['Ask for test money', 'See it in your wallet']} current={0} detail="It takes a few seconds." /> }
  }
  if (account.enabling) {
    return { button: null, detail: <TransactionActivity phase={account.transactionPhase ?? 'preparing'} title={`Enabling ${asset} in your wallet`} wallet={walletName(session.kind)} /> }
  }
  const freeMoney = <Button data-tour="lock" label="Get free money" icon={<PiggyBank />} large onClick={() => { form.dismissNotice(); account.fund() }} />
  if (setup === 'fund') return step(freeMoney, unsettled || 'Your wallet is empty. Test money is free, and has no real value.')
  // The wallet gets the payroll's own asset in one approval, its room for it included. That takes a little XLM.
  const missing = cover?.short?.of === 'asset' ? cover.short.units : 0n
  if (account.balances && refill.gives && missing > 0n && missing <= MOST_AT_ONCE) {
    if (!canSpend(account.balances, xlmForRefill(refillFor(missing)))) return step(freeMoney, unsettled || `Your wallet needs a little XLM to get ${asset}. It’s free, and has no real value.`)
    return step(<Button data-tour="lock" label={`Get free ${asset}`} icon={<PiggyBank />} large onClick={() => { form.dismissNotice(); refill.getAsset(missing) }} />, unsettled || <Coverage />)
  }
  if (setup === 'trustline') {
    return step(
      <Button data-tour="lock" label={`Enable ${asset}`} large onClick={account.enableAsset} />,
      unsettled || `This wallet can’t hold ${asset} yet. Enabling it takes one approval.`,
    )
  }
  if (setup === 'test-usdc') {
    const receipt = account.fundingReceipt
    const arriving = receipt?.status === 'pending' && receipt.hash
    return step(
      <Button data-tour="lock" label="Get 25 test-USDC" large disabled={!!arriving} onClick={account.fundAsset} />,
      arriving
        ? <>Still arriving. <ExternalLink href={explorer.transaction(arriving)} label="Check it before you ask again" /></>
        : unsettled || `There’s no ${asset} in this wallet. Test ${asset} is free, and has no real value.`,
    )
  }

  // Nobody is asked to approve a payroll their wallet can't pay for.
  if (cover?.freeXlmCovers) return step(freeMoney, unsettled || <Coverage />)
  if (cover?.short) {
    const one = state.recipients.length === 1 ? state.recipients[0] : null
    return step(<Button data-tour="lock" label={one ? 'Change the amount' : 'Change the amounts'} large onClick={() => onFix(one ? 'pay' : 'team', one ?? undefined)} />, <Coverage />)
  }

  // A hand on its way to the button is enough notice to have the wallet ready.
  const ready = () => form.getReady(session)
  return step(
    <Button data-tour="lock" label="Lock payroll" icon={<LockKeyhole />} large onPointerEnter={ready} onPointerDown={ready} onFocus={ready} onClick={() => form.submit(session)} />,
    <Coverage />,
  )
}

/** The first answer that can't be signed as it is, and the button that goes and fixes it. */
function useProblem(onFix: Fix): { text: string; fix: string; go: () => void } | null {
  const form = usePayrollForm()
  const { state, problems } = form
  const people = state.recipients
  const one = people.length === 1 ? people[0] : null
  const count = (n: number, single: string, several: string) => `${n} ${plural(n, single, several)}`

  if (problems.missingAddresses > 0) {
    return one
      ? { text: `${firstName(one.name) || 'This person'} needs a wallet address.`, fix: `Add ${possessive(one.name)} wallet`, go: () => onFix('wallet', one) }
      : { text: `${count(problems.missingAddresses, 'person needs', 'people need')} a wallet address.`, fix: 'See who', go: () => onFix('team') }
  }
  if (problems.ownWallet > 0) {
    return one
      ? { text: `That’s your own wallet, not ${possessive(one.name)}.`, fix: `Change ${possessive(one.name)} wallet`, go: () => onFix('wallet', one) }
      : { text: `${count(problems.ownWallet, 'person has', 'people have')} your own wallet address.`, fix: 'See who', go: () => onFix('team') }
  }
  if (problems.invalidAmounts > 0) {
    return one
      ? { text: `That amount can’t be split into ${state.payouts} paydays.`, fix: 'Change the amount', go: () => onFix('pay', one) }
      : { text: `${count(problems.invalidAmounts, 'amount', 'amounts')} can’t be split into ${state.payouts} paydays.`, fix: 'See which', go: () => onFix('team') }
  }
  if (problems.overLimit) {
    return { text: `${form.balanceCount} payouts won’t fit in one signature. The most is ${MAX_OPERATIONS}.`, fix: 'Make it fit', go: () => form.changeSchedule({ payouts: form.capacity }) }
  }
  return null
}
