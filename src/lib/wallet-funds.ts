import type { Asset } from '@stellar/stellar-sdk'
import { amountUnits } from './claim-convert.ts'
import type { WalletKind } from './wallets/types.ts'

// What a wallet can really spend, and what a payroll really takes from it.
// Compared in stroops, so a wallet that is one short is short.

/** Stellar holds this much XLM for every entry an account has or pays for. */
const RESERVE_XLM = 0.5
/** A payday is held for its worker and for its employer until it's claimed or cancelled. */
const PAYDAY_RESERVE = 10_000_000n
const PAYDAY_FEE = 100n
const LEDGER_MS = 5000

/** What Friendbot gives at a time. A wallet that already holds this much gets nothing. */
export const FREE_XLM = 10_000
/** Under this, there's too little left for a payroll worth trying. */
const LOW_XLM = 100
/** How long a wallet app may still take a new account for an empty one. */
const CATCHING_UP_MS = 30 * 60_000

export type WalletBalances = {
  xlm: number
  asset: number
  /** XLM the account has to keep: its own minimum, one for each payday it still has open, and anything it's selling. */
  reservedXlm: number
  /** Whether it can hold the payroll's asset at all. */
  trusted?: boolean
  /** When it was put on the ledger, to within a few seconds. */
  openedAt?: number
}

/** The parts of a Horizon account that say what it can spend. */
export type LedgerAccount = {
  sequence: string
  subentry_count: number
  num_sponsoring: number
  num_sponsored: number
  last_modified_ledger: number
  last_modified_time: string
  balances: { asset_type: string; asset_code?: string; asset_issuer?: string; balance: string; selling_liabilities?: string }[]
}

export function walletBalances(account: LedgerAccount, asset: Asset): WalletBalances {
  const native = account.balances.find((line) => line.asset_type === 'native')
  const line = asset.isNative() ? native : account.balances.find((held) => held.asset_code === asset.getCode() && held.asset_issuer === asset.getIssuer())
  const xlm = Number(native?.balance ?? 0)
  // The first sequence number an account gets carries the ledger it was opened in.
  const ledgersSince = account.last_modified_ledger - Number(BigInt(account.sequence) >> 32n)
  return {
    xlm,
    asset: asset.isNative() ? xlm : Number(line?.balance ?? 0) - Number(line?.selling_liabilities ?? 0),
    reservedXlm: (2 + account.subentry_count + account.num_sponsoring - account.num_sponsored) * RESERVE_XLM + Number(native?.selling_liabilities ?? 0),
    trusted: asset.isNative() || line !== undefined,
    openedAt: Date.parse(account.last_modified_time) - ledgersSince * LEDGER_MS,
  }
}

const units = (amount: number) => BigInt(Math.round(amount * 1e7))
const spendable = ({ xlm, reservedXlm }: WalletBalances) => {
  const free = units(xlm) - units(reservedXlm)
  return free > 0n ? free : 0n
}

export const spendableXlm = (balances: WalletBalances) => Number(spendable(balances)) / 1e7
export const isRunningLow = (balances: WalletBalances) => spendableXlm(balances) < LOW_XLM
/** True while the wallet app may not have heard of this account's money yet. */
export const mayBeBehind = (balances: WalletBalances | null, now = Date.now()) =>
  balances?.openedAt !== undefined && now - balances.openedAt < CATCHING_UP_MS

/**
 * Varial's extension compares the fee with its own idea of the balance, which can be minutes behind Stellar's when a
 * wallet is new. Its message has one button, and the approval is behind it.
 */
export const LOW_FUNDS_TIP = 'If Varial says “Insufficient funds”, press Got it, then Confirm.'
/** The tip as one more sentence, for a wallet that is likely to need it. */
export const lowFundsTip = (kind: WalletKind | undefined, balances: WalletBalances | null) =>
  kind === 'freighter-extension' && mayBeBehind(balances) ? ` ${LOW_FUNDS_TIP}` : ''

export type PayrollCover = {
  covered: boolean
  /** How much more it takes, in stroops, and of what. */
  short: { units: bigint; of: 'xlm' | 'asset' } | null
  /** What is left of the payroll's own asset afterwards, in stroops. */
  spare: bigint
  /** The XLM Stellar holds until the paydays are claimed or cancelled, in stroops. */
  reserves: bigint
  /** One more helping of free test XLM covers it. */
  freeXlmCovers: boolean
}

/** Whether a wallet can pay for a payroll, before anybody is asked to approve it. `total` is in stroops. */
export function payrollCover(balances: WalletBalances, { total, paydays, native }: { total: bigint; paydays: number; native: boolean }): PayrollCover {
  const reserves = BigInt(paydays) * PAYDAY_RESERVE
  const xlmShort = reserves + BigInt(paydays) * PAYDAY_FEE + (native ? total : 0n) - spendable(balances)
  const assetShort = native ? 0n : total - units(balances.asset)
  const short = assetShort > 0n ? { units: assetShort, of: 'asset' as const } : xlmShort > 0n ? { units: xlmShort, of: 'xlm' as const } : null
  return {
    covered: short === null,
    short,
    spare: native ? (xlmShort < 0n ? -xlmShort : 0n) : assetShort < 0n ? -assetShort : 0n,
    reserves,
    freeXlmCovers: short?.of === 'xlm' && balances.xlm < FREE_XLM && xlmShort <= units(FREE_XLM),
  }
}

/** The wallet can't pay for this payroll. Found out before the wallet was asked for anything. */
export class NotEnoughFunds extends Error {
  constructor() { super('This wallet doesn’t hold enough for this payroll.') }
}

/** What a payroll takes in all, in stroops. */
export const payrollTotal = (recipients: { amountPerPayout: string }[], payouts: number) =>
  recipients.reduce((sum, { amountPerPayout }) => sum + amountUnits(amountPerPayout), 0n) * BigInt(payouts)
