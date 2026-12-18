// Horizon replies for the ledger checks behind the activity log. Their shapes were
// compared with real Testnet replies on 17 December 2026. The hashes are made up:
// these are development fixtures, not receipts.
import {
  CANCEL, CANCEL_HASH, CLAIM, CLAIM_HASH, CREATES, EMPLOYER, fixtureResponse, FUNDING_HASH, IDS, WORKER,
} from './week3-horizon.mjs'

const CLOSED_AT = '2026-12-17T04:30:05Z'
const CONFIRMED = { status: 'confirmed', time: '2026-12-17T04:30:05.000Z' }
const FAILED = { status: 'rejected', reason: 'failed' }
const MISMATCH = { status: 'rejected', reason: 'mismatch' }

const FAILED_FUNDING_HASH = '1'.repeat(64)
const FAILED_CLAIM_HASH = '2'.repeat(64)
const CONVERSION_HASH = '3'.repeat(64)
const GIFT_CLAIM_HASH = '4'.repeat(64)
const PAYMENT_HASH = '5'.repeat(64)
export const UNLISTED_HASH = 'f'.repeat(64)

// A claimable balance from outside Sweldo: no payday, no employer who can cancel.
const GIFT_ID = `00000000${'9'.repeat(64)}`
const GIFT = { ...CREATES[0], claimants: [{ destination: WORKER, predicate: { unconditional: true } }] }
const GIFT_CLAIM = { ...CLAIM, balance_id: GIFT_ID }

const transaction = (source, operations, successful = true) => ({
  source_account: source, successful, created_at: CLOSED_AT,
  operations: operations.map((operation) => ({ ...operation, transaction_successful: successful })),
})
const TRANSACTIONS = {
  [FUNDING_HASH]: transaction(EMPLOYER, CREATES.slice(0, 3)),
  // Horizon still lists the operations a failed transaction attempted.
  [FAILED_FUNDING_HASH]: transaction(EMPLOYER, [CREATES[0]], false),
  [CLAIM_HASH]: transaction(WORKER, [CLAIM]),
  [FAILED_CLAIM_HASH]: transaction(WORKER, [{ ...CLAIM, balance_id: IDS[1] }], false),
  [CONVERSION_HASH]: transaction(WORKER, [
    { type: 'change_trust', source_account: WORKER },
    { ...CLAIM, balance_id: IDS[1] },
    { type: 'path_payment_strict_send', source_account: WORKER },
  ]),
  [CANCEL_HASH]: transaction(EMPLOYER, [CANCEL]),
  [GIFT_CLAIM_HASH]: transaction(WORKER, [GIFT_CLAIM]),
  [PAYMENT_HASH]: transaction(EMPLOYER, [{ type: 'payment', source_account: EMPLOYER }]),
}

/** What Horizon should make of each reported transaction. */
export const LEDGER_CASES = [
  { name: 'a funded payroll is confirmed', type: 'schedule_funding_confirmed', hash: FUNDING_HASH, expected: CONFIRMED },
  { name: 'a funding that failed on the ledger is rejected', type: 'schedule_funding_confirmed', hash: FAILED_FUNDING_HASH, expected: FAILED },
  { name: 'an unrelated payment is not a funding', type: 'schedule_funding_confirmed', hash: PAYMENT_HASH, expected: MISMATCH },
  { name: 'a claim is not a funding', type: 'schedule_funding_confirmed', hash: CLAIM_HASH, expected: MISMATCH },
  { name: 'a worker claim is confirmed', type: 'worker_claim_confirmed', hash: CLAIM_HASH, expected: CONFIRMED },
  { name: 'a claim and PHPT conversion in one transaction is confirmed', type: 'worker_claim_confirmed', hash: CONVERSION_HASH, expected: CONFIRMED },
  { name: 'a claim that failed on the ledger is rejected', type: 'worker_claim_confirmed', hash: FAILED_CLAIM_HASH, expected: FAILED },
  { name: 'an employer cancellation is not a worker claim', type: 'worker_claim_confirmed', hash: CANCEL_HASH, expected: MISMATCH },
  { name: 'claiming a balance that was not payroll is not a worker claim', type: 'worker_claim_confirmed', hash: GIFT_CLAIM_HASH, expected: MISMATCH },
  { name: 'a transaction Horizon does not list stays pending', type: 'worker_claim_confirmed', hash: UNLISTED_HASH, expected: { status: 'pending' } },
]

/** Two transactions reported six times, as a retry, a second tab or a replay might. */
export const REPLAYED_REPORTS = [
  ['schedule_funding_confirmed', FUNDING_HASH],
  ['schedule_funding_confirmed', FUNDING_HASH],
  ['schedule_funding_confirmed', FUNDING_HASH.toUpperCase()],
  ['worker_claim_confirmed', CLAIM_HASH],
  ['worker_claim_confirmed', CLAIM_HASH],
  ['worker_claim_confirmed', FUNDING_HASH],
]
export const REPLAYED_HASHES = [FUNDING_HASH, CLAIM_HASH]

const page = (records) => ({ _embedded: { records }, _links: {} })
export async function activityReader(path, allowMissing = false) {
  const { pathname } = new URL(path, 'https://horizon-testnet.stellar.org')
  const [, hash, operations] = pathname.match(/^\/transactions\/([a-f0-9]{64})(\/operations)?$/) ?? []
  if (hash) {
    const found = TRANSACTIONS[hash]
    if (!found && allowMissing) return null
    if (!found) throw new Error(`Unexpected fixture read: ${path}`)
    return structuredClone(operations ? page(found.operations) : { ...found, operations: undefined })
  }
  if (pathname === `/claimable_balances/${GIFT_ID}/operations`) return page([GIFT, GIFT_CLAIM])
  return structuredClone(fixtureResponse(path))
}
