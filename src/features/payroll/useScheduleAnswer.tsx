import { useState, type ReactNode } from 'react'
import { CADENCE_ORDER, CADENCES, payoutsUntil, type Cadence } from '../../lib/schedule'
import { formatAmount, tryUnits } from '../../state/amount'
import { MAX_PAYOUTS_PER_EMPLOYEE } from '../../state/config'
import { usePayrollForm } from '../../state/payroll-form'
import { Button } from '../../ui/Button'
import { DatePickerDialog } from '../../ui/Dialog'
import { formatDay, formatDayTime, formatShortDate, formatTime, plural } from '../../ui/format'
import { useNow } from '../../ui/hooks'
import type { ScheduleStep } from './steps'

const DAY = 86_400_000
const units = (cadence: Cadence, n: number) => `${n} ${plural(n, CADENCES[cadence].unit)}`
const capitalized = (text: string) => text[0].toUpperCase() + text.slice(1)
/** When a payday falls, as precisely as its schedule needs. */
const when = (date: Date, cadence: Cadence) => (cadence === 'minute' ? formatTime(date) : formatDay(date))

const EVERY: Record<Cadence, string> = {
  minute: 'A payday every 60 seconds, for live demos.',
  day: 'A payday every 24 hours.',
  week: 'A payday every 7 days.',
  month: 'A payday every 30 days.',
}

/** On the last stop of the "first payday" wheel, the calendar takes over. */
const DATE_STOP = 4

/**
 * The schedule as three turns of one wheel: how often, how many, starting when.
 * `detail` is what the current answer means, worked out again at every hole.
 */
export function useScheduleAnswer() {
  const form = usePayrollForm()
  const now = useNow()
  const { state } = form
  const { cadence, payouts } = state
  const [picker, setPicker] = useState<'until' | 'start' | null>(null)
  const [wantsDate, setWantsDate] = useState(false)
  const [lastDate, setLastDate] = useState<Date | null>(null)

  const first = form.firstPayday(now)
  const last = form.paydays(now).at(-1) ?? first
  const people = state.recipients.length
  const onDate = state.firstPaydayAt !== null || wantsDate

  const each = () => {
    const perPayday = state.recipients.reduce((sum, row) => sum + (tryUnits(form.amountPerPayout(row.total)) ?? 0n), 0n)
    const amount = `${roughly(Number(perPayday) / 1e7)} ${form.assetLabel}`
    return people === 1 ? `${amount} each` : `${amount} each payday, for ${people} people`
  }

  const answers: Record<ScheduleStep, { options: string[]; index: number; onChange: (index: number) => void; spoken?: string; detail: ReactNode }> = {
    often: {
      options: CADENCE_ORDER.map((item) => capitalized(CADENCES[item].phrase)),
      index: CADENCE_ORDER.indexOf(cadence),
      onChange: (index) => form.changeSchedule({ cadence: CADENCE_ORDER[index] }),
      detail: EVERY[cadence],
    },
    many: {
      options: Array.from({ length: form.capacity }, (_, i) => String(i + 1)),
      index: Math.min(payouts, form.capacity) - 1,
      onChange: (index) => form.changeSchedule({ payouts: index + 1 }),
      spoken: `${payouts} ${plural(payouts, 'payday')}`,
      detail: payouts === 1
        ? `All of it at once, on ${when(first, cadence)}.`
        : <>{each()}. The last is {when(last, cadence)}.{payouts === form.capacity && form.capacity < MAX_PAYOUTS_PER_EMPLOYEE && ` That’s the most one signature can hold for ${people} people.`}</>,
    },
    start: {
      options: [
        'Right away',
        ...[1, 2, 3].map((n) => `In ${units(cadence, n)}`),
        state.firstPaydayAt ? `On ${formatShortDate(state.firstPaydayAt)}` : 'On a date',
      ],
      index: onDate ? DATE_STOP : Math.min(state.firstPaydayIn, DATE_STOP - 1),
      onChange: (index) => {
        setWantsDate(index === DATE_STOP)
        if (index === DATE_STOP) { if (lastDate) form.changeSchedule({ firstPaydayAt: lastDate }) }
        else form.changeSchedule({ firstPaydayIn: index })
      },
      detail: onDate && !state.firstPaydayAt
        ? 'Pick the day. Pay unlocks at 9:00 AM.'
        : state.firstPaydayIn === 0 && !state.firstPaydayAt ? 'Ready to claim as soon as it’s locked.' : `${cadence === 'minute' ? formatTime(first) : formatDayTime(first)}.`,
    },
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const calendar = picker === 'until'
    ? (
      <DatePickerDialog
        helpText="Last payday"
        initialDate={last}
        firstDate={first}
        lastDate={new Date(first.getTime() + CADENCES[cadence].seconds * 1000 * (form.capacity - 1))}
        onCancel={() => setPicker(null)}
        onPick={(end) => {
          setPicker(null)
          form.changeSchedule({ payouts: Math.max(1, Math.min(form.capacity, payoutsUntil(first, end, cadence))) })
        }}
      />
    )
    : picker === 'start'
      ? (
        <DatePickerDialog
          helpText="First payday"
          initialDate={state.firstPaydayAt ?? new Date(today.getTime() + DAY)}
          firstDate={today}
          lastDate={new Date(today.getTime() + 730 * DAY)}
          onCancel={() => setPicker(null)}
          onPick={(picked) => {
            setPicker(null)
            if (picked.getTime() === today.getTime()) { setWantsDate(false); form.changeSchedule({ firstPaydayIn: 0 }); return }
            const at = new Date(picked.getFullYear(), picked.getMonth(), picked.getDate(), 9)
            setLastDate(at)
            form.changeSchedule({ firstPaydayAt: at })
          }}
        />
      )
      : null

  return {
    answers,
    calendar,
    /** The date stop needs a date before anyone can move on. */
    needsDate: onDate && !state.firstPaydayAt,
    pickStart: () => setPicker('start'),
    /** A quieter way to answer the same question, where there is one. */
    other: (step: ScheduleStep) => {
      if (step === 'many' && cadence !== 'minute') return <Button label="Choose the last payday instead" tone="quiet" large onClick={() => setPicker('until')} />
      if (step === 'start' && state.firstPaydayAt) return <Button label="Change the date" tone="quiet" large onClick={() => setPicker('start')} />
      return null
    },
  }
}

/** Two decimals while the wheel turns; the review prints the exact amount. */
function roughly(amount: number) {
  const rounded = Math.round(amount * 100) / 100
  return `${Math.abs(rounded - amount) > 1e-9 ? 'About ' : ''}${formatAmount(rounded)}`
}
