import { isNamed } from '../../lib/schedule'
import { formatMoney, tryUnits } from '../../state/amount'
import { hasValidAddress, usePayrollForm } from '../../state/payroll-form'
import { formatDay, formatTime, plural, shortKey } from '../../ui/format'
import { useNow } from '../../ui/hooks'
import { ClaimedStamp, PunchSlot } from '../../ui/Paper'
import { Slip } from '../../ui/Stage'
import { firstName } from './person'
import { stepIndex, type PayrollStep } from './steps'

/**
 * The payroll being written, beside the questions on wide screens. It starts as blank greenbar paper with a line for
 * every payday, prints one answer at a time, and feeds out another line for every payday the wheel adds. From the first
 * question to the stamp it is the same paper in the same place.
 */
export function PaySlip({ step, locked, front = null }: {
  step: PayrollStep; locked: boolean
  /** The payday in front on the wheel while the payroll is being locked. */
  front?: number | null
}) {
  const form = usePayrollForm()
  const now = useNow()
  const { state, assetLabel } = form
  const people = state.recipients
  const one = people.length === 1 ? people[0] : null
  const at = stepIndex(step)

  const perPayday = people.reduce((sum, row) => sum + (tryUnits(form.amountPerPayout(row.total)) ?? 0n), 0n)
  const paydays = form.paydays(now)
  const scheduled = at >= stepIndex('often')
  const when = (day: Date) => (state.cadence === 'minute' ? formatTime(day) : formatDay(day))
  const title = one ? one.name.trim() : `${people.length} people`
  // A sample is only pencilled in while its question is open. Going on with it is what prints it.
  const sample = step === 'who' && one !== null && !isNamed(one)

  return (
    <Slip
      count={paydays.length}
      header={(
        <>
          <div className="slip-who">
            <span className={title ? `slip-name ${sample ? 'is-sample' : ''}` : 'slip-blank is-name'} data-private={one ? '' : undefined}>{title}</span>
            {one
              ? hasValidAddress(one) ? <span className="t-mono">{shortKey(one.employee, 6)}</span> : <span className="slip-blank" />
              : <span className="t-body-sm slip-team" data-private>{people.map((row) => firstName(row.name)).filter(Boolean).join(', ')}</span>}
          </div>
          {locked
            ? <ClaimedStamp label="Locked" animate />
            : at >= stepIndex('pay') && <span className="slip-total">{formatMoney(form.totalLockedUnits)} {assetLabel}</span>}
        </>
      )}
    >
      {(fit) => {
        if (!scheduled) return Array.from({ length: Math.min(fit, paydays.length) }, (_, index) => <div key={`blank${index}`} className="slip-line" />)
        // The last line stands for the rest when they don't all fit.
        const printed = paydays.length > fit ? paydays.slice(0, fit - 1) : paydays
        const more = paydays.length - printed.length
        return (
          <>
            {printed.map((payday, index) => (
              <div key={index} className={`slip-line is-printed ${front === index ? 'is-front' : ''}`} style={{ animationDelay: `${step === 'often' ? index * 45 : 0}ms` }}>
                <PunchSlot state="locked" />
                <span className="t-figures">{when(payday)}</span>
                <span className="t-figures slip-amount">{formatMoney(perPayday)} {assetLabel}</span>
              </div>
            ))}
            {more > 0 && (
              <div className={`slip-line ${front !== null && front >= printed.length ? 'is-front' : ''}`}>
                <span className="t-body-sm">and {more} more {plural(more, 'payday')}, the last on {when(paydays[paydays.length - 1])}</span>
              </div>
            )}
          </>
        )
      }}
    </Slip>
  )
}
