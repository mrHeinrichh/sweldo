import type { ReactNode } from 'react'
import { ShieldCheck, TriangleAlert, Wallet, type LucideIcon } from 'lucide-react'
import { useAccount } from '../../state/account'
import { formatAmount } from '../../state/amount'
import { MAX_OPERATIONS } from '../../state/config'
import { usePayrollForm } from '../../state/payroll-form'
import { useWallet } from '../../state/wallet'
import { Dial } from '../../ui/Dial'
import type { ScheduleStep } from './steps'
import type { useScheduleAnswer } from './useScheduleAnswer'

/** The schedule as three turns of one wheel: how often, how many, starting when. */
export function ScheduleAnswer({ step, title, direction, schedule }: {
  step: ScheduleStep; title: string; direction: 1 | -1; schedule: ReturnType<typeof useScheduleAnswer>
}) {
  const answer = schedule.answers[step]
  return (
    <Dial
      data-tour="dial"
      label={title}
      wheelKey={step}
      direction={direction}
      options={answer.options}
      index={answer.index}
      onChange={answer.onChange}
      spoken={answer.spoken}
      // Numbers are short, so they get the whole height of the wheel.
      size={step === 'many' ? 104 : 72}
      pitch={step === 'many' ? 1.16 : 1.5}
      hint={step === 'often'}
    />
  )
}

// ---------------------------------------------------------------------------
// Checks: the plan against the transaction limit and the wallet.

export type Tone = 'good' | 'neutral' | 'caution' | 'danger'

/** Live checks of the plan. What the slip already says isn't repeated here. */
export function ScheduleInsights({ children }: { children?: ReactNode }) {
  return <div className="checks" data-tour="insights"><Insights>{children}</Insights></div>
}

function Insights({ children }: { children?: ReactNode }) {
  const form = usePayrollForm()
  const { session } = useWallet()
  const { balances, asset, assetCode: assetLabel } = useAccount()
  const count = form.balanceCount

  const coverage = (): ReactNode => {
    if (!session) return null
    if (!balances) return <Check icon={Wallet} tone="neutral" text="Checking this wallet’s Testnet balance." />
    const total = Number(form.totalLockedUnits) / 1e7
    // Each payout reserves 0.5 XLM per claimant, and Sweldo uses two.
    const reserves = count * 1
    const spendableXlm = Math.max(0, balances.xlm - balances.reservedXlm)
    if (asset.isNative()) {
      const need = total + reserves
      if (spendableXlm >= need) return <Check icon={ShieldCheck} tone="good" text={`Your wallet covers it, with ${formatAmount(spendableXlm - need)} XLM to spare.`} />
      return <Check icon={TriangleAlert} tone="caution" text={`Short by ${formatAmount(need - spendableXlm)} XLM, including ${formatAmount(reserves)} XLM in payout reserves.`} />
    }
    if (balances.asset < total) return <Check icon={TriangleAlert} tone="caution" text={`Short by ${formatAmount(total - balances.asset)} ${assetLabel}.`} />
    if (spendableXlm < reserves) return <Check icon={TriangleAlert} tone="caution" text={`Needs ${formatAmount(reserves)} XLM for payout reserves. This wallet has ${formatAmount(spendableXlm)} free.`} />
    return <Check icon={ShieldCheck} tone="good" text={`Your wallet covers it, with ${formatAmount(balances.asset - total)} ${assetLabel} to spare.`} />
  }

  return (
    <>
      {children}
      {form.overOperationLimit && (
        <Check icon={TriangleAlert} tone="danger" text={`${count} payouts won’t fit in one signature. The most is ${MAX_OPERATIONS}.`} actionLabel="Make it fit" onAction={() => form.changeSchedule({ payouts: form.capacity })} />
      )}
      {coverage()}
    </>
  )
}

export function Check({ icon: Icon, tone, text, actionLabel, onAction }: { icon: LucideIcon; tone: Tone; text: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <div key={text} className={`check tone-${tone}`}>
      <Icon size={18} />
      <span>{text}</span>
      {onAction && <button type="button" className="text-button" onClick={onAction}>{actionLabel}</button>}
    </div>
  )
}
