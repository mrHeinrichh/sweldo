import { horizonRecords, payrollTerms, type HorizonRead, type LedgerOperation } from '../payroll-ledger.ts'
import type { LedgerActivityType } from './events.ts'

export type LedgerCheck =
  | { status: 'confirmed'; time: string }
  /** Horizon doesn't list the transaction, or not yet. */
  | { status: 'pending' }
  | { status: 'rejected'; reason: 'failed' | 'mismatch' }

type LedgerTransaction = { successful: boolean; source_account: string; created_at: string }

/** Asks Horizon whether a submitted transaction did what the app recorded. Throws if Horizon can't be read. */
export async function checkOnLedger(type: LedgerActivityType, hash: string, read: HorizonRead): Promise<LedgerCheck> {
  const transaction = await read<LedgerTransaction>(`/transactions/${hash}`, true)
  if (!transaction) return { status: 'pending' }
  // Horizon lists the operations of failed transactions too, so finding the operation proves nothing on its own.
  if (transaction.successful !== true) return { status: 'rejected', reason: 'failed' }
  const operations = await horizonRecords<LedgerOperation>(read, `/transactions/${hash}/operations?limit=100`)
  const found = type === 'schedule_funding_confirmed'
    ? operations.some((operation) => payrollTerms(operation, transaction.source_account) !== null)
    : await hasWorkerClaim(operations, read)
  return found
    ? { status: 'confirmed', time: new Date(transaction.created_at).toISOString() }
    : { status: 'rejected', reason: 'mismatch' }
}

/**
 * A worker's claim and an employer's cancellation are the same ledger
 * operation. Only the payroll that created the balance tells them apart.
 */
async function hasWorkerClaim(operations: LedgerOperation[], read: HorizonRead) {
  for (const claim of operations) {
    if (claim.type !== 'claim_claimable_balance' || !claim.balance_id) continue
    const claimant = claim.claimant ?? claim.source_account
    const history = await horizonRecords<LedgerOperation>(read, `/claimable_balances/${claim.balance_id}/operations?limit=100&order=asc`)
    if (history.some((operation) => payrollTerms(operation, operation.source_account)?.employee === claimant)) return true
  }
  return false
}
