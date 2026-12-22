import { useEffect } from 'react'
import { useAccount } from '../../state/account'
import { formatAmount, formatUnits } from '../../state/amount'
import { hasValidAddress, usePayrollForm, type PayrollRecipient } from '../../state/payroll-form'
import { formatDay, formatTime, shortKey } from '../../ui/format'
import { useNow } from '../../ui/hooks'
import { PayrollSentence } from './PayrollSentence'
import type { PayrollStep } from './steps'

export type Fix = (step: PayrollStep, person?: PayrollRecipient) => void

/** The payroll as it stands, said back in one sentence before it's locked. */
export function PayrollTerms({ onFix }: { onFix: Fix }) {
  const form = usePayrollForm()
  const { refresh } = useAccount()
  // What the wallet holds may have changed since it was last read, and here it decides something.
  useEffect(() => { refresh() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const now = useNow()
  const { state, assetLabel } = form
  const people = state.recipients
  const one = people.length === 1 ? people[0] : null
  const first = form.firstPayday(now)
  const rightAway = state.firstPaydayIn === 0 && !state.firstPaydayAt
  return (
    <PayrollSentence
      onFix={(step) => onFix(step, one ?? undefined)}
      terms={{
        person: one && { name: one.name, wallet: hasValidAddress(one) ? shortKey(one.employee, 6) : null },
        people: people.length,
        total: `${formatUnits(form.totalLockedUnits)} ${assetLabel}`,
        each: one ? `${roughly(Number(form.amountPerPayout(one.total)))} ${assetLabel}` : '',
        payouts: state.payouts,
        cadence: state.cadence,
        day: rightAway ? null : state.cadence === 'minute' ? formatTime(first) : formatDay(first),
      }}
    />
  )
}

/** The paper carries every decimal; the sentence needs no more than two. */
function roughly(amount: number) {
  const rounded = Math.round(amount * 100) / 100
  return `${Math.abs(rounded - amount) > 1e-9 ? 'about ' : ''}${formatAmount(rounded)}`
}
