import { useLayoutEffect, useRef } from 'react'
import { formatAmount, formatUnits, tryUnits } from '../../state/amount'
import { hasValidAddress, usePayrollForm } from '../../state/payroll-form'
import { formatDay, formatTime, plural, shortKey } from '../../ui/format'
import { useNow, useReducedMotion } from '../../ui/hooks'
import { ClaimedStamp, PayrollPaper, PunchSlot } from '../../ui/Paper'
import { firstName } from './person'
import { stepIndex, type PayrollStep } from './steps'

const LINES = 9

/**
 * The payroll being written, beside the questions on wide screens. It starts
 * as blank greenbar paper and prints one answer at a time, then feeds out
 * another line for every payday the wheel adds. At the review it's finished:
 * it feeds up level with the question and comes off the machine whole.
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
  const paydays = at >= stepIndex('often') ? form.paydays(now) : []
  // The last line stands for the rest when they don't all fit.
  const printed = paydays.length > LINES ? paydays.slice(0, LINES - 1) : paydays
  const more = paydays.length - printed.length
  const whole = step === 'review'
  const blank = whole ? 0 : Math.max(0, LINES - printed.length - (more > 0 ? 1 : 0))
  const feed = useFeed(whole)
  const title = one ? one.name.trim() : `${people.length} people`

  return (
    <div ref={feed} className={`pay-slip ${whole ? 'is-whole' : ''}`} aria-hidden>
      <PayrollPaper
        elevated
        header={(
          <div className="pay-slip-head">
            <div className="pay-slip-who">
              <span className={`pay-slip-name ${title ? '' : 'is-blank'}`} data-private={one ? '' : undefined}>{title}</span>
              {one
                ? hasValidAddress(one) ? <span className="t-mono">{shortKey(one.employee, 6)}</span> : <span className="pay-slip-blank" />
                : <span className="t-body-sm pay-slip-team" data-private>{people.map((row) => firstName(row.name)).filter(Boolean).join(', ')}</span>}
            </div>
            {locked
              ? <ClaimedStamp label="Locked" animate />
              : at >= stepIndex('pay') && <span className="pay-slip-total">{formatUnits(form.totalLockedUnits)} {assetLabel}</span>}
          </div>
        )}
      >
        {printed.map((payday, index) => (
          <div key={index} className={`pay-slip-line is-printed ${front === index ? 'is-front' : ''}`} style={{ animationDelay: `${step === 'often' ? index * 45 : 0}ms` }}>
            <PunchSlot state="locked" />
            <span className="t-figures">{state.cadence === 'minute' ? formatTime(payday) : formatDay(payday)}</span>
            <span className="t-figures pay-slip-amount">{formatAmount(Number(perPayday) / 1e7)} {assetLabel}</span>
          </div>
        ))}
        {more > 0 && (
          <div className={`pay-slip-line ${front !== null && front >= printed.length ? 'is-front' : ''}`}>
            <span className="t-body-sm">and {more} more {plural(more, 'payday')}, the last on {state.cadence === 'minute' ? formatTime(paydays[paydays.length - 1]) : formatDay(paydays[paydays.length - 1])}</span>
          </div>
        )}
        {Array.from({ length: blank }, (_, index) => <div key={`blank${index}`} className="pay-slip-line" />)}
      </PayrollPaper>
    </div>
  )
}

/** Runs the paper from where it was to where it belongs now, instead of jumping there. */
function useFeed(whole: boolean) {
  const paper = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const last = useRef<{ whole: boolean; top: number } | null>(null)
  useLayoutEffect(() => {
    const node = paper.current
    if (!node) return
    const top = node.getBoundingClientRect().top
    const before = last.current
    last.current = { whole, top }
    if (!before || before.whole === whole || reduced) return
    node.animate([{ transform: `translateY(${before.top - top}px)` }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.645, .045, .355, 1)' })
  })
  return paper
}
