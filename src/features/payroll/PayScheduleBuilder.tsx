import type { ReactNode } from 'react'
import { PiggyBank, ShieldCheck, TriangleAlert, Wallet, type LucideIcon } from 'lucide-react'
import { useAccount } from '../../state/account'
import { formatUnits, roughUnits } from '../../state/amount'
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
export function ScheduleInsights({ children, onLower }: { children?: ReactNode; onLower: () => void }) {
  return <div className="checks" data-tour="insights"><Insights onLower={onLower}>{children}</Insights></div>
}

function Insights({ children, onLower }: { children?: ReactNode; onLower: () => void }) {
  const form = usePayrollForm()
  const { session } = useWallet()
  const { needsFunding, funding, assetCode: assetLabel } = useAccount()
  const { cover } = form
  const count = form.balanceCount

  const coverage = (): ReactNode => {
    if (!session?.onTestnet) return null
    if (funding) return <Check icon={PiggyBank} tone="neutral" text="Stellar is adding your test XLM. It takes about 5 seconds." />
    if (needsFunding) return <Check icon={PiggyBank} tone="caution" text="This wallet is new and still empty. Test XLM is free, and has no real value." />
    if (!cover) return <Check icon={Wallet} tone="neutral" text="Checking this wallet’s Testnet balance." />
    if (!cover.short) return <Check icon={ShieldCheck} tone="good" text={`Your wallet covers it, with ${roughUnits(cover.spare, 'less')} ${assetLabel} to spare.`} />
    const by = `Short by ${roughUnits(cover.short.units, 'more')} ${cover.short.of === 'xlm' ? 'XLM' : assetLabel}`
    if (cover.freeXlmCovers) return <Check icon={PiggyBank} tone="caution" text={`${by}. Get more test XLM for free, then lock it.`} />
    return <Check icon={TriangleAlert} tone="danger" text={cover.short.of === 'xlm' ? `${by}, including ${formatUnits(cover.reserves)} XLM in payout reserves.` : `${by}.`} actionLabel="Pay less" onAction={onLower} />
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
