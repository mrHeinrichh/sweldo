import { PAYROLL_HORIZON } from './payroll-ledger.ts'

// When the ledger carrying a payment closes. Stellar Testnet closes one on
// every fifth second, so a single look at the newest ledger is enough to know
// all the ones that follow.

export const LEDGER_MS = 5000
/** A payment sent later than this before a ledger closes goes into the next one. */
const CUT_OFF_MS = 300
/** From a ledger's close until Horizon answers for what is in it: 1.1 to 1.9 seconds, rarely more. */
export const ANSWER_MS = 1500

/**
 * The close of the ledger that carries something sent at `sentAt`, worked out
 * from the close of any earlier one. `missed` counts ledgers that went by
 * without it after all.
 */
export function closingFor(sentAt: number, closedAt: number, missed = 0) {
  const ahead = Math.max(1, Math.ceil((sentAt + CUT_OFF_MS - closedAt) / LEDGER_MS))
  return closedAt + (ahead + missed) * LEDGER_MS
}

/**
 * A ledger's close time, if this device's own clock agrees with it. A published
 * ledger is always a second or more old and never much older than the next one.
 * Anything else means the device's clock is off, and a countdown would be too.
 */
export function trustedClose(closedAt: number, now: number) {
  const age = now - closedAt
  return age > 500 && age < LEDGER_MS + 3000 ? closedAt : null
}

/** The newest ledger's close time, read straight from Horizon without the wallet code. */
export async function newestClose() {
  const response = await fetch(`${PAYROLL_HORIZON}/ledgers?order=desc&limit=1`)
  if (!response.ok) throw new Error(`Horizon answered ${response.status}`)
  const page = await response.json() as { _embedded?: { records?: { closed_at?: string }[] } }
  return Date.parse(page._embedded?.records?.[0]?.closed_at ?? '')
}
