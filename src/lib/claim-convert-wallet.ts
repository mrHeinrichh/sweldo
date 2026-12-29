import { currentAccount, signXdr } from './wallets'
import { Horizon, Networks, TransactionBuilder } from '@stellar/stellar-sdk'
import { ConversionProblem, prepareClaimConversion, type ConversionQuote, type ConversionReceipt } from './claim-convert.ts'
import { SubmissionUncertain } from './submission'
import { pendingWallet } from './wallets/pending'
import { requireTestnetAccount } from './wallets/signing'
import type { TransactionProgress } from './transaction-progress'

export { SubmissionUncertain }

export async function claimAndConvert(server: Horizon.Server, quote: ConversionQuote, onProgress?: TransactionProgress): Promise<ConversionReceipt> {
  onProgress?.('preparing')
  const account = await currentAccount()
  requireTestnetAccount(account, quote.address)
  const transaction = await prepareClaimConversion(server, quote)
  onProgress?.('approval')
  // Stellar turns down an approval that comes after the quote has run out, so nobody waits for one.
  const over = new AbortController()
  const timer = setTimeout(() => over.abort(new ConversionProblem({ is: 'expired' }, 'Your quote expired while signing. Nothing was claimed. Refresh the quote.')), quote.expiresAt - Date.now())
  const signed = await pendingWallet(signXdr(transaction.toXDR(), quote.address, Networks.TESTNET), over.signal).finally(() => clearTimeout(timer))
  const signedTransaction = TransactionBuilder.fromXDR(signed, Networks.TESTNET)
  if (signedTransaction.hash().toString('hex') !== transaction.hash().toString('hex')) {
    throw new Error('The signed transaction did not match the reviewed payout. Nothing was submitted.')
  }
  const hash = transaction.hash().toString('hex')
  onProgress?.('submitting')
  try {
    await server.submitTransaction(signedTransaction)
  } catch (error) {
    const codes = (error as { response?: { data?: { extras?: { result_codes?: unknown } } } })?.response?.data?.extras?.result_codes
    if (codes) throw error
    throw new SubmissionUncertain(hash)
  }
  // A delayed Horizon receipt must not turn a successful submission into a retry.
  onProgress?.('receipt')
  let receivedAmount: string | null = null
  try {
    const operations = await server.operations().forTransaction(hash).call()
    const payment = operations.records.find((operation) => operation.type === 'path_payment_strict_send')
    if (payment && 'amount' in payment) receivedAmount = payment.amount
  } catch { /* The hash remains the authoritative receipt if Horizon indexing is delayed. */ }
  return { hash, balanceId: quote.balanceId, sentAmount: quote.sendAmount, receivedAmount, minimumAmount: quote.minimumAmount }
}
