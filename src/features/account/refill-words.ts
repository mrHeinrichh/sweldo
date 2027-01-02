import { SubmissionUncertain } from '../../lib/submission.ts'
import { friendlyError, resultCodes, wasDeclined } from '../../state/errors.ts'

/** How a try at getting test money went. Only something that went wrong is a warning: saying no is a choice. */
export type Outcome = { wrong: boolean; text: string }

const said = (text: string): Outcome => ({ wrong: false, text })
export const CANCELLED = said('You cancelled it, so nothing was added.')
export const added = (amount: string, code: string) => said(`You got ${amount} ${code}.`)

/** What Stellar's codes come down to. It takes back everything it turns down. */
const REFUSALS: [string[], string][] = [
  [['op_over_source_max', 'op_over_sendmax', 'op_too_few_offers'], 'Somebody else took it first. Try again.'],
  [['tx_insufficient_balance', 'op_low_reserve', 'op_underfunded'], 'Your wallet needs a little more XLM for this. Get free XLM first.'],
  [['op_line_full'], 'Your wallet has no room for more of it.'],
]

/** When it didn't go through. `tip` is for a wallet that may have warned them off. */
export function whyNot(error: unknown, tip = ''): Outcome {
  if (wasDeclined(error)) return said(`You didn’t approve it, so nothing was added.${tip}`)
  if (error instanceof SubmissionUncertain) return { wrong: true, text: 'We can’t tell yet if it went in. Look at your balance in a moment, before you try again.' }
  const answer = resultCodes(error)
  const codes = [answer?.transaction, ...(answer?.operations ?? [])]
  const known = REFUSALS.find(([some]) => some.some((code) => codes.includes(code)))
  return { wrong: true, text: known?.[1] ?? friendlyError(error) }
}
