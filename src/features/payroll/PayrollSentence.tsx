import { Fragment, type ReactNode } from 'react'
import { CADENCES, type Cadence } from '../../lib/schedule'
import type { PayrollStep } from './steps'

export type Terms = {
  /** The one being paid, or `null` for a team. */
  person: { name: string; wallet: string | null } | null
  people: number
  total: string
  /** One payday's pay, for one person. */
  each: string
  payouts: number
  cadence: Cadence
  /** When the first payday is, or `null` for right away. */
  day: string | null
}

/**
 * The whole payroll in one sentence, the way you would say it out loud. Each
 * answer in it sits on its own ruled line, as it did when it was typed, and
 * tapping one opens that question and nothing else.
 */
export function PayrollSentence({ terms, onFix }: { terms: Terms; onFix: (step: PayrollStep) => void }) {
  const { person, people, total, each, payouts, cadence, day } = terms
  const name = person?.name.trim() || 'Someone'
  const answer = (step: PayrollStep, label: string, value: string, kind = '') => (
    <button
      type="button"
      className={`term ${kind}`}
      data-private={step === 'who' ? '' : undefined}
      aria-label={`${label}: ${value}. Change`}
      onClick={() => onFix(step)}
    >
      {value}
    </button>
  )
  const start = answer('start', 'Starting', day ?? 'right away')
  /** Said a phrase at a time, so a line never ends on "of" or "from". */
  const phrases: ReactNode[] = [
    person ? <>gets {answer('pay', 'Total', total)}</> : <>share {answer('team', 'Total', total)}</>,
    ...(payouts === 1
      ? [
        <>in {answer('many', 'How many', 'one payday')},</>,
        <>{day && (cadence === 'minute' ? 'at ' : 'on ')}{start}.</>,
      ]
      : [
        <>in {answer('many', 'How many', `${payouts} paydays`)}{!person && ','}</>,
        person && <>of {each},</>,
        <>{answer('often', 'How often', CADENCES[cadence].phrase)}{!day && ','}</>,
        <>{day ? 'from' : 'starting'} {start}.</>,
      ]),
  ]
  return (
    <div className="answer terms-answer">
      <p className={`terms ${(person && name.length > 24) || total.length > 18 ? 'is-long' : ''}`}>
        {person ? answer('who', 'For', name, 'is-name') : answer('team', 'For', `${people} people`)}
        {phrases.map((phrase, index) => phrase && <Fragment key={index}> <span className="terms-phrase">{phrase}</span></Fragment>)}
      </p>
      {person && (
        <p className="terms-into">
          Paid into {person.wallet ? answer('wallet', 'Their wallet', person.wallet, 'is-key') : answer('wallet', 'Their wallet', 'no wallet yet')}
        </p>
      )}
    </div>
  )
}
