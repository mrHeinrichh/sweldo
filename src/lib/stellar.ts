import {
  Address as StellarAddress,
  Asset,
  Claimant,
  Contract,
  Horizon,
  Networks,
  nativeToScVal,
  Operation,
  rpc,
  type Transaction,
  TransactionBuilder,
} from '@stellar/stellar-sdk'
import { buildRefill, NothingToGive, refillOffer, type RefillOffer } from './refill'
import { submitSigned } from './submission'
import { signXdr } from './wallets'
import type { TransactionProgress } from './transaction-progress'
import { canSpend, claimXlm, NotEnoughFunds, payrollCover, payrollTotal, walletBalances, type WalletBalances } from './wallet-funds'

export type { WalletState } from './wallets'
export type { WalletBalances } from './wallet-funds'

export const HORIZON_URL = 'https://horizon-testnet.stellar.org'
export const SOROBAN_RPC_URL = 'https://soroban-testnet.stellar.org'
export const NETWORK_PASSPHRASE = Networks.TESTNET
export const server = new Horizon.Server(HORIZON_URL)
export const rpcServer = new rpc.Server(SOROBAN_RPC_URL)

export type BalanceRecord = {
  id: string
  balance_id: string
  amount: string
  asset: string
  sponsor?: string
  last_modified_time?: string
  claimants: Array<{
    destination: string
    predicate: Record<string, unknown>
  }>
}

export type ClaimHistoryRecord = {
  id: string
  balanceId: string
  transactionHash?: string
  claimedAt: string
  amount?: string
  asset?: string
  source: 'stellar' | 'local'
}

export type ScheduleRecipient = {
  employee: string
  amountPerPayout: string
}

export async function loadAccount(address: string) {
  return server.loadAccount(address)
}

/** What a wallet holds and has to keep, or null for a new one: Testnet has never heard of it. */
export async function getBalances(address: string, asset: Asset): Promise<WalletBalances | null> {
  try {
    return walletBalances(await loadAccount(address), asset)
  } catch (error) {
    if (isNotFound(error)) return null
    throw error
  }
}

export async function getXlmBalance(address: string) {
  const account = await loadAccount(address)
  return account.balances.find((balance) => balance.asset_type === 'native')?.balance ?? '0'
}

/** Each account's transaction that is still on its way. One built meanwhile would claim the same sequence number. */
const underway = new Map<string, Promise<unknown>>()

async function accountInTurn(address: string) {
  await underway.get(address)
  return loadAccount(address)
}

/** An account read ahead of time is only worth using for a moment. */
const READ_AHEAD_MS = 8_000
let ahead: { address: string; at: number; account: ReturnType<typeof loadAccount> } | null = null

/** Reads the account while the finger is still on its way to the button, so the wallet opens at once. */
export function readAhead(address: string) {
  if (ahead?.address === address && Date.now() - ahead.at < READ_AHEAD_MS) return
  const account = accountInTurn(address)
  ahead = { address, at: Date.now(), account }
  // A failed read is simply done again when it matters.
  account.catch(() => { if (ahead?.account === account) ahead = null })
}

/** The account read ahead if it's fresh, once; otherwise a new read. */
async function accountForSigning(address: string) {
  const read = ahead
  ahead = null
  return read?.address === address && Date.now() - read.at < READ_AHEAD_MS ? read.account : accountInTurn(address)
}

async function signAndSubmit(transaction: Transaction, address: string, onProgress?: TransactionProgress, signal?: AbortSignal) {
  onProgress?.('approval')
  const signed = await signXdr(transaction.toXDR(), address, NETWORK_PASSPHRASE)
  // Someone who stopped waiting for their wallet may still approve in it. That is never sent.
  signal?.throwIfAborted()
  onProgress?.('submitting')
  const result = await submitSigned(server, TransactionBuilder.fromXDR(signed, NETWORK_PASSPHRASE) as Transaction, { onProgress })
  onProgress?.('receipt')
  return result
}

function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

function hexToBytes(hex: string) {
  const clean = hex.trim().replace(/^0x/, '')
  if (!/^[0-9a-fA-F]+$/.test(clean) || clean.length % 2 !== 0) {
    throw new Error('Expected a hex string.')
  }
  const bytes = new Uint8Array(clean.length / 2)
  for (let index = 0; index < clean.length; index += 2) {
    bytes[index / 2] = Number.parseInt(clean.slice(index, index + 2), 16)
  }
  return bytes
}

function bytesToHex(bytes: Uint8Array) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function amountToScaledInteger(value: string) {
  const [whole = '0', fraction = ''] = value.trim().split('.')
  const normalizedWhole = whole.replace(/[^\d]/g, '') || '0'
  const normalizedFraction = fraction.replace(/[^\d]/g, '').padEnd(7, '0').slice(0, 7)
  return BigInt(normalizedWhole) * 10_000_000n + BigInt(normalizedFraction || '0')
}

export function registryContractId() {
  return import.meta.env.VITE_PAYROLL_REGISTRY_CONTRACT_ID?.trim() ?? ''
}

type Sequenced = Awaited<ReturnType<typeof loadAccount>>
export type ScheduleProof = { transaction: Transaction; contractId: string; scheduleId: string }

/**
 * Prepares the payroll's record in the Soroban registry. Given the account the
 * payroll was just built from, it can be ready before the payroll has landed:
 * it takes the next sequence number, so Stellar only accepts it afterwards.
 */
export async function prepareScheduleProof(input: {
  employer: string
  employee: string
  total: string
  asset: string
  cadenceSeconds: number
  claimableBalanceId: string
  payoutTxHash: string
  account?: Sequenced
}): Promise<ScheduleProof> {
  const contractId = registryContractId()
  const account = input.account ?? await accountInTurn(input.employer)
  const scheduleId = new Uint8Array(32)
  globalThis.crypto.getRandomValues(scheduleId)
  const contract = new Contract(contractId)
  const transaction = new TransactionBuilder(account, {
    fee: '1000000',
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(
      'record_schedule',
      nativeToScVal(scheduleId, { type: 'bytes' }),
      StellarAddress.fromString(input.employer).toScVal(),
      StellarAddress.fromString(input.employee).toScVal(),
      nativeToScVal(amountToScaledInteger(input.total), { type: 'i128' }),
      nativeToScVal(input.asset, { type: 'string' }),
      nativeToScVal(BigInt(input.cadenceSeconds), { type: 'u64' }),
      nativeToScVal(input.claimableBalanceId, { type: 'string' }),
      nativeToScVal(hexToBytes(input.payoutTxHash), { type: 'bytes' }),
    ))
    // It waits for the payroll's approval as well as its own.
    .setTimeout(600)
    .build()

  return { transaction: await rpcServer.prepareTransaction(transaction) as Transaction, contractId, scheduleId: bytesToHex(scheduleId) }
}

/** Asks the wallet for the record's approval, then sends it once the payroll has `landed`. */
export async function recordScheduleProof(employer: string, prepared: Promise<ScheduleProof>, { landed, onProgress, signal }: {
  landed?: Promise<unknown>
  onProgress?: (phase: 'approval' | 'recording') => void
  signal?: AbortSignal
} = {}) {
  const proof = await prepared
  signal?.throwIfAborted()
  onProgress?.('approval')
  const signed = TransactionBuilder.fromXDR(await signXdr(proof.transaction.toXDR(), employer, NETWORK_PASSPHRASE), NETWORK_PASSPHRASE)
  onProgress?.('recording')
  await landed
  signal?.throwIfAborted()
  const recording = sendToRegistry(signed)
  const settled = recording.catch(() => {})
  underway.set(employer, settled)
  void settled.then(() => { if (underway.get(employer) === settled) underway.delete(employer) })
  return { hash: await recording, contractId: proof.contractId, scheduleId: proof.scheduleId }
}

async function sendToRegistry(signed: ReturnType<typeof TransactionBuilder.fromXDR>) {
  for (let attempt = 1; ; attempt += 1) {
    const response = await rpcServer.sendTransaction(signed)
    if (response.status === 'PENDING' || response.status === 'DUPLICATE') break
    // This server may be a moment behind the one that just confirmed the payroll.
    const early = response.status === 'TRY_AGAIN_LATER' || response.errorResult?.result().switch().name === 'txBadSeq'
    if (!early || attempt >= 10) throw new Error('The payroll registry didn’t accept the record.')
    await wait(700)
  }
  const hash = signed.hash().toString('hex')
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const result = await rpcServer.getTransaction(hash)
    if (result.status === 'SUCCESS') return hash
    if (result.status === 'FAILED') throw new Error('The payroll registry didn’t accept the record.')
    await wait(500)
  }
  throw new Error('Stellar hasn’t confirmed the registry record.')
}

export async function createSchedule(input: {
  employer: string
  employee: string
  amountPerTranche: string
  tranches: number
  firstUnlock: Date
  intervalSeconds: number
  asset: Asset
}) {
  return createBatchSchedule({
    employer: input.employer,
    recipients: [{ employee: input.employee, amountPerPayout: input.amountPerTranche }],
    payouts: input.tranches,
    firstUnlock: input.firstUnlock,
    intervalSeconds: input.intervalSeconds,
    asset: input.asset,
  })
}

export async function createBatchSchedule(input: {
  employer: string
  recipients: ScheduleRecipient[]
  payouts: number
  firstUnlock: Date
  intervalSeconds: number
  asset: Asset
  onProgress?: TransactionProgress
  /** The payroll as it's about to be approved. Its hash and balance IDs are already certain. */
  onBuilt?: (payroll: { hash: string; balanceIds: string[]; account: Sequenced }) => void
  /** Aborting stops it before it is sent. Afterwards it has no effect. */
  signal?: AbortSignal
}) {
  input.onProgress?.('preparing')
  const operationCount = input.recipients.length * input.payouts
  if (operationCount < 1) throw new Error('Add at least one employee before locking payroll.')
  if (operationCount > 100) throw new Error('A Stellar transaction can include up to 100 payroll payouts. Reduce employees or payouts.')

  const account = await accountForSigning(input.employer)
  input.signal?.throwIfAborted()
  // Nobody is asked to approve a payroll their wallet can't pay for.
  const cover = payrollCover(walletBalances(account, input.asset), {
    total: payrollTotal(input.recipients, input.payouts), paydays: operationCount, native: input.asset.isNative(),
  })
  if (!cover.covered) throw new NotEnoughFunds()
  let builder = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase: NETWORK_PASSPHRASE,
  })

  for (const recipient of input.recipients) {
    for (let index = 0; index < input.payouts; index += 1) {
      const unlockUnix = Math.floor(input.firstUnlock.getTime() / 1000) + index * input.intervalSeconds
      const employeeClaimant = new Claimant(
        recipient.employee,
        Claimant.predicateNot(Claimant.predicateBeforeAbsoluteTime(String(unlockUnix))),
      )
      const employerClaimant = new Claimant(
        input.employer,
        Claimant.predicateBeforeAbsoluteTime(String(unlockUnix)),
      )
      builder = builder.addOperation(
        Operation.createClaimableBalance({
          asset: input.asset,
          amount: recipient.amountPerPayout,
          claimants: [employeeClaimant, employerClaimant],
        }),
      )
    }
  }

  const transaction = builder.setTimeout(180).build()
  const balanceIds = transaction.operations.map((_, index) => transaction.getClaimableBalanceId(index))
  input.onBuilt?.({ hash: transaction.hash().toString('hex'), balanceIds, account })
  // Nothing is read from the answer: whatever it looks like, the money has moved by then.
  return { ...await signAndSubmit(transaction, input.employer, input.onProgress, input.signal), balanceIds }
}

/**
 * Claims one payday. The first time somebody is paid in an asset, the same approval lets their wallet hold it.
 * Aborting `signal` stops the claim before it is sent. Afterwards it has no effect.
 */
export async function claimBalance(address: string, balanceId: string, onProgress?: TransactionProgress, signal?: AbortSignal, paidIn = Asset.native()) {
  onProgress?.('preparing')
  const account = await accountForSigning(address)
  signal?.throwIfAborted()
  const builder = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase: NETWORK_PASSPHRASE,
  })
  if (!paidIn.isNative()) {
    const balances = walletBalances(account, paidIn)
    if (!balances.trusted) {
      if (!canSpend(balances, claimXlm(true))) throw new Error(`Your wallet needs a little more XLM to hold ${paidIn.getCode()}. Get free test money first.`)
      builder.addOperation(Operation.changeTrust({ asset: paidIn }))
    }
  }
  const transaction = builder
    .addOperation(Operation.claimClaimableBalance({ balanceId }))
    .setTimeout(180)
    .build()
  return signAndSubmit(transaction, address, onProgress, signal)
}

export async function cancelBalances(address: string, balanceIds: string[], onProgress?: TransactionProgress) {
  onProgress?.('preparing')
  if (balanceIds.length < 1) throw new Error('There are no future payouts available to cancel.')
  if (balanceIds.length > 100) throw new Error('A Stellar transaction can cancel up to 100 payouts at once.')
  const account = await accountInTurn(address)
  let builder = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase: NETWORK_PASSPHRASE,
  })
  for (const balanceId of balanceIds) {
    builder = builder.addOperation(Operation.claimClaimableBalance({ balanceId }))
  }
  return signAndSubmit(builder.setTimeout(180).build(), address, onProgress)
}

export async function addTrustline(address: string, asset: Asset, onProgress?: TransactionProgress) {
  onProgress?.('preparing')
  if (asset.isNative()) throw new Error('XLM does not need a trustline.')
  const account = await accountInTurn(address)
  const transaction = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(Operation.changeTrust({ asset }))
    .setTimeout(180)
    .build()
  return signAndSubmit(transaction, address, onProgress)
}

/** Fills a wallet with this much of a test asset from Stellar's own test market. Aborting stops it before it is sent. */
export async function refillAsset(address: string, asset: Asset, units: bigint, { onProgress, onOffer, signal }: {
  onProgress?: TransactionProgress
  /** What it costs, before the wallet is asked. */
  onOffer?: (offer: RefillOffer) => void
  signal?: AbortSignal
} = {}) {
  onProgress?.('preparing')
  const [account, offer] = await Promise.all([accountInTurn(address), refillOffer(server, asset, units)])
  signal?.throwIfAborted()
  if (!offer) throw new NothingToGive(asset.getCode())
  const transaction = buildRefill(account, offer)
  onOffer?.(offer)
  await signAndSubmit(transaction, address, onProgress, signal)
  // An account read before this would sign the next transaction with a number that's taken.
  ahead = null
  // The money counts once the wallet shows it, and whoever answers may be a moment behind.
  const shown = () => loadAccount(address).then((now) => BigInt(now.sequence) >= BigInt(transaction.sequence), () => false)
  for (let look = 0; look < 6 && !await shown(); look += 1) await wait(700)
}

/** Friendbot usually takes one ledger. After this, its answer isn't coming. */
const FRIENDBOT_MS = 30_000
const xlmHeld = async (address: string) => (await getBalances(address, Asset.native()))?.xlm ?? -1

/**
 * Friendbot is Stellar's public Testnet faucet; it only works on Testnet and sends valueless test XLM.
 * It gives a wallet 10,000 at a time, for as long as the wallet holds less than that. Done once the
 * money can be seen on the ledger, whatever became of Friendbot's own answer.
 */
export async function fundWithFriendbot(address: string) {
  const before = await xlmHeld(address)
  let given = false
  try {
    const response = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(address)}`, { signal: AbortSignal.timeout(FRIENDBOT_MS) })
    const refusal = response.ok ? '' : await response.text().catch(() => '')
    if (refusal.includes('already funded')) return
    given = response.ok || refusal.includes('op_already_exists')
  } catch { /* A lost answer says nothing about the money. The ledger does. */ }
  for (let look = 0; look < (given ? 10 : 2); look += 1) {
    if (look > 0) await wait(1000)
    if (await xlmHeld(address) <= before) continue
    // An account read before it arrived would still look empty.
    ahead = null
    return
  }
  throw new Error(given ? 'Your test money isn’t showing yet. Wait a moment and try again.' : 'The free practice money service is busy. Wait a moment and try again.')
}

export async function getClaimableBalances(address: string): Promise<BalanceRecord[]> {
  const page = await server.claimableBalances().claimant(address).limit(100).order('desc').call()
  return page.records.map((record) => {
    const claimableBalance = record as unknown as Omit<BalanceRecord, 'balance_id'> & { balance_id?: string }
    return {
      ...claimableBalance,
      balance_id: claimableBalance.balance_id ?? claimableBalance.id,
    }
  })
}

export async function getClaimHistory(address: string): Promise<ClaimHistoryRecord[]> {
  let page
  try {
    page = await server.operations().forAccount(address).limit(50).order('desc').call()
  } catch (error) {
    // Horizon answers 404 for an account that has never been funded; it simply has no history yet.
    if (isNotFound(error)) return []
    throw error
  }
  return page.records
    .filter((record) => record.type === 'claim_claimable_balance')
    .map((record) => {
      const operation = record as unknown as {
        id: string
        transaction_hash?: string
        created_at: string
        claimable_balance_id?: string
        balance_id?: string
      }
      return {
        id: operation.id,
        balanceId: operation.balance_id ?? operation.claimable_balance_id ?? '',
        transactionHash: operation.transaction_hash,
        claimedAt: operation.created_at,
        source: 'stellar' as const,
      }
    })
}

export function configuredAsset() {
  const code = import.meta.env.VITE_ASSET_CODE?.trim()
  const issuer = import.meta.env.VITE_ASSET_ISSUER?.trim()
  return code && issuer ? new Asset(code, issuer) : Asset.native()
}

export function assetLabel(asset: Asset) {
  return asset.isNative() ? 'XLM' : asset.getCode()
}

export function parseUnlockTime(predicate: Record<string, unknown>): Date | null {
  const not = predicate.not as Record<string, unknown> | undefined
  if (!not) return null
  const value = not.abs_before ?? not.before_absolute_time
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const asNumber = Number(value)
  return Number.isFinite(asNumber) ? new Date(asNumber * 1000) : new Date(String(value))
}

function isNotFound(error: unknown) {
  const status = (error as { response?: { status?: number } })?.response?.status
  return status === 404 || (error as { name?: string })?.name === 'NotFoundError'
}

export function friendlyError(error: unknown) {
  if (isNotFound(error)) {
    return 'This wallet is not funded on Stellar Testnet yet. Fund it with Friendbot (laboratory.stellar.org → Fund account), then refresh.'
  }
  const fallback = error instanceof Error ? error.message : String(error)
  const response = (error as { response?: { data?: { extras?: { result_codes?: unknown } } } })?.response
  const codes = response?.data?.extras?.result_codes
  if (codes) return `Stellar rejected the transaction: ${JSON.stringify(codes)}`
  return fallback
}
