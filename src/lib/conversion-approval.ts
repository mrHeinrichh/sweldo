import { Networks, TransactionBuilder, type Horizon, type Transaction } from '@stellar/stellar-sdk'
import { ConversionProblem, prepareClaimConversion, type ConversionQuote, type ConversionReceipt } from './claim-convert.ts'
import { submitSigned, type SubmissionOptions } from './submission.ts'
import type { TransactionProgress } from './transaction-progress.ts'
import { pendingWallet } from './wallets/pending.ts'
import { requireTestnetAccount } from './wallets/signing.ts'
import type { WalletAccount } from './wallets/types.ts'

// One conversion, from the press of the button to Stellar's answer. The wallet is asked once, and waited for as long as
// the rate holds. What it says after that, or after somebody stopped waiting, is never sent.

export type ConversionWallet = {
  /** The account it's on. Null from a wallet that can't say so without opening itself: that one is asked when it signs. */
  account: () => Promise<WalletAccount | null>
  sign: (xdr: string, address: string) => Promise<string>
}

export type ApprovalOptions = {
  onProgress?: TransactionProgress
  /** Aborted when somebody stops waiting for their wallet. Once it's on its way to Stellar this does nothing. */
  signal?: AbortSignal
  /** How a lost answer is asked for again. */
  sending?: Omit<SubmissionOptions, 'onProgress'>
}

export async function approveConversion(wallet: ConversionWallet, server: Horizon.Server, quote: ConversionQuote, { onProgress, signal, sending }: ApprovalOptions = {}): Promise<ConversionReceipt> {
  onProgress?.('preparing')
  const account = await wallet.account()
  if (account) requireTestnetAccount(account, quote.address)
  const transaction = await prepareClaimConversion(server, quote)
  signal?.throwIfAborted()

  onProgress?.('approval')
  // Stellar turns down an approval that comes after the quote has run out, so nobody waits for one.
  const over = new AbortController()
  const stop = () => over.abort(signal?.reason)
  signal?.addEventListener('abort', stop)
  const timer = setTimeout(() => over.abort(new ConversionProblem({ is: 'expired' }, 'Your quote expired while signing. Nothing was claimed. Refresh the quote.')), quote.expiresAt - Date.now())
  let signed: string
  try {
    signed = await pendingWallet(wallet.sign(transaction.toXDR(), quote.address), over.signal)
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', stop)
  }
  over.signal.throwIfAborted()
  const signedTransaction = TransactionBuilder.fromXDR(signed, Networks.TESTNET) as Transaction
  const hash = transaction.hash().toString('hex')
  if (signedTransaction.hash().toString('hex') !== hash) {
    throw new Error('The signed transaction did not match the reviewed payout. Nothing was submitted.')
  }

  onProgress?.('submitting')
  await submitSigned(server, signedTransaction, { ...sending, onProgress })
  onProgress?.('receipt')
  let receivedAmount: string | null = null
  try {
    const operations = await server.operations().forTransaction(hash).call()
    const payment = operations.records.find((operation) => operation.type === 'path_payment_strict_send')
    if (payment && 'amount' in payment) receivedAmount = payment.amount
  } catch { /* The hash remains the authoritative receipt if Horizon indexing is delayed. */ }
  return { hash, balanceId: quote.balanceId, sentAmount: quote.sendAmount, receivedAmount, minimumAmount: quote.minimumAmount }
}
