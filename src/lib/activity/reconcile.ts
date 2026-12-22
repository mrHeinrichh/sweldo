import { mapLimited } from '../payroll-ledger.ts'
import { addEvent, isLedgerActivity, type ActivityEvent, type LedgerActivityType } from './events.ts'
import type { LedgerCheck } from './ledger.ts'

export type Reconciled = {
  /** Every connection, and every payment Stellar confirms today. Each one once, oldest first. */
  events: ActivityEvent[]
  /** Payments in the log that Stellar doesn't confirm. They are never counted or exported. */
  unconfirmed: ActivityEvent[]
}

/**
 * Compares the log with Stellar once more before anyone relies on it. A record was confirmed when it was made, but
 * people can edit what their own browser keeps, and Testnet is wiped a few times a year. Throws if Horizon can't be
 * read, so nothing is ever exported on trust.
 */
export async function reconcile(
  records: ActivityEvent[],
  check: (type: LedgerActivityType, transactionHash: string) => Promise<LedgerCheck>,
  onProgress: (checked: number, of: number) => void = () => {},
): Promise<Reconciled> {
  const log = records.reduce<ActivityEvent[]>((events, event) => addEvent(events, event), [])
  const payments = log.filter((event) => isLedgerActivity(event.type))
  let checked = 0
  onProgress(0, payments.length)
  const answers = new Map(await mapLimited(payments, async (event) => {
    const answer = await check(event.type as LedgerActivityType, event.transactionHash!)
    onProgress(checked += 1, payments.length)
    return [event.eventId, answer] as const
  }))

  const events: ActivityEvent[] = []
  const unconfirmed: ActivityEvent[] = []
  for (const event of log) {
    const answer = answers.get(event.eventId)
    if (!answer) events.push(event)
    // The ledger's own time, whatever the record says.
    else if (answer.status === 'confirmed') events.push({ ...event, time: answer.time })
    else unconfirmed.push(event)
  }
  return { events: events.sort((a, b) => a.time.localeCompare(b.time)), unconfirmed }
}
