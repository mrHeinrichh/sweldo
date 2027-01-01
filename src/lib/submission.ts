import type { Horizon, Transaction } from '@stellar/stellar-sdk'
import type { TransactionProgress } from './transaction-progress.ts'

// Sending a signed transaction, and what to do when the answer never arrives.
// A lost reply says nothing about the money: the transaction may well be in
// the ledger. Calling that a failure would invite someone to pay twice, so it
// is looked up by its hash until it is found, or has expired and can't land.

/** Nobody could say whether it landed. Trying again might do it twice. */
export class SubmissionUncertain extends Error {
  transactionHash: string
  constructor(hash: string) {
    super('Submission confirmation is unavailable. Check this transaction on Stellar Expert before retrying.')
    this.transactionHash = hash
  }
}

/** It expired without reaching the ledger. Nothing moved, so trying again is safe. */
export class SubmissionExpired extends Error {
  constructor() { super('Stellar didn’t take this in time, so nothing moved. Try again.') }
}

type Answer = { status?: number; data?: { extras?: { result_codes?: { transaction?: string } } } }
const answer = (error: unknown) => (error as { response?: Answer })?.response
const resultCode = (error: unknown) => answer(error)?.data?.extras?.result_codes?.transaction

/** Whether Stellar said no. Timeouts, rate limits and dropped connections aren't answers. */
function refused(error: unknown) {
  if (resultCode(error)) return true
  const status = answer(error)?.status ?? 0
  return status >= 400 && status < 500 && status !== 408 && status !== 429
}

/** Long enough for a ledger that closed right at the deadline to be published. */
const GRACE_MS = 15_000
const RETRY_MS = 2_000
/** Looks to take before believing a refusal of something that may already be in. */
const LOOKS = 4

export type Landed = Pick<Horizon.HorizonApi.SubmitTransactionResponse, 'hash' | 'result_xdr'>
type Seen = { status: 'landed'; record: Landed } | { status: 'failed' | 'absent' | 'unknown' }

export type SubmissionOptions = { onProgress?: TransactionProgress; now?: () => number; wait?: (milliseconds: number) => Promise<unknown> }

/**
 * Sends a signed transaction and waits until Stellar has it. Sending the same
 * one again is safe: a hash is only ever applied once.
 */
export async function submitSigned(server: Horizon.Server, transaction: Transaction, {
  onProgress,
  now = Date.now,
  wait = (milliseconds) => new Promise((resolve) => { setTimeout(resolve, milliseconds) }),
}: SubmissionOptions = {}): Promise<Landed> {
  const hash = transaction.hash().toString('hex')
  const deadline = Number(transaction.timeBounds?.maxTime ?? 0) * 1000 + GRACE_MS

  const look = async (): Promise<Seen> => {
    try {
      const record = await server.transactions().transaction(hash).call()
      return record.successful ? { status: 'landed', record } : { status: 'failed' }
    } catch (error) {
      return { status: answer(error)?.status === 404 ? 'absent' : 'unknown' }
    }
  }

  for (let attempt = 1; ; attempt += 1) {
    let problem: unknown
    try { return await server.submitTransaction(transaction) } catch (error) { problem = error }
    const no = refused(problem)
    // Nothing of this transaction was out there before the first try, so a refusal is final.
    if (attempt === 1 && no) throw problem
    if (attempt === 1) onProgress?.('checking')

    // Later on it can mean that an earlier try got in and isn't listed yet.
    let seen = await look()
    for (let looks = 1; no && seen.status === 'absent' && looks < LOOKS; looks += 1) {
      await wait(RETRY_MS)
      seen = await look()
    }
    if (seen.status === 'landed') return seen.record
    if (no && seen.status !== 'unknown') throw resultCode(problem) === 'tx_too_late' ? new SubmissionExpired() : problem
    if (now() > deadline) throw seen.status === 'absent' ? new SubmissionExpired() : new SubmissionUncertain(hash)
    await wait(RETRY_MS)
  }
}
