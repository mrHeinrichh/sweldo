import { Asset, type Horizon, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk'
import { amountString, amountUnits, type Account } from './claim-convert.ts'
import { canSpend, refillXlm, walletBalances } from './wallet-funds.ts'

// Free test money in the payroll's own asset. Stellar's Testnet has a market of its own, and there the asset's issuer
// sells it for next to no test XLM, which is free as well. So a wallet fills itself: one approval, no server in between,
// and no key of ours anywhere near the website.

/** What a wallet gets at a time, in stroops. As much as Friendbot gives in XLM. */
export const HELPING = 100_000_000_000n
/** The most it gets at once. A payroll over this is a slip of the finger, not a test. */
export const MOST_AT_ONCE = 100n * HELPING
/** It's only free if it costs next to nothing. At most this many stroops of XLM for a whole helping. */
const MOST_FOR_A_HELPING = 20_000_000n
/** What it costs may go up this much while somebody approves it. */
const ROOM_PERCENT = 1n

/** Enough for what is missing, in whole helpings. */
export const refillFor = (missing = 0n) => (missing <= HELPING ? HELPING : ((missing + HELPING - 1n) / HELPING) * HELPING)
/** The XLM a wallet needs before it can get that much, whatever the market asks. In stroops. */
export const xlmForRefill = (units: bigint) => refillXlm(units / HELPING * MOST_FOR_A_HELPING, true)

/** What the market asks for `amount` of an asset, both as Stellar writes them. */
export type RefillOffer = { asset: Asset; amount: string; asks: string; most: string; path: Asset[] }

/** Nobody is giving any away at the moment. */
export class NothingToGive extends Error {
  constructor(code: string) { super(`There’s no free test ${code} right now. Try again later, or pay in XLM.`) }
}
/** The wallet can't even pay the little it costs. */
export class RefillNeedsXlm extends Error {
  constructor(code: string) { super(`Your wallet needs a little more XLM to get ${code}. Get free XLM first.`) }
}

/** What the market asks for exactly this much, or null when it has none to give away. */
export async function refillOffer(server: Horizon.Server, asset: Asset, units: bigint): Promise<RefillOffer | null> {
  const { records } = await server.strictReceivePaths([Asset.native()], asset, amountString(units)).call()
  const [best] = records
    .filter((route) => route.source_asset_type === 'native' && route.destination_asset_code === asset.code && route.destination_asset_issuer === asset.issuer
      && amountUnits(route.destination_amount) === units && amountUnits(route.source_amount) * HELPING <= units * MOST_FOR_A_HELPING)
    .sort((a, b) => (amountUnits(a.source_amount) < amountUnits(b.source_amount) ? -1 : 1))
  if (!best) return null
  const asks = amountUnits(best.source_amount)
  return {
    asset, amount: amountString(units), asks: amountString(asks), most: amountString(asks + (asks * ROOM_PERCENT + 99n) / 100n),
    path: best.path.map((step) => (step.asset_type === 'native' ? Asset.native() : new Asset(step.asset_code!, step.asset_issuer!))),
  }
}

/** The one transaction to approve. Either all of it happens or none of it. */
export function buildRefill(account: Account, { asset, amount, most, path }: RefillOffer) {
  const balances = walletBalances(account, asset)
  /** The first time, the same approval lets the wallet hold it. */
  const isNew = !balances.trusted
  if (!canSpend(balances, refillXlm(amountUnits(most), isNew))) throw new RefillNeedsXlm(asset.code)
  const builder = new TransactionBuilder(account, { fee: '100', networkPassphrase: Networks.TESTNET })
  if (isNew) builder.addOperation(Operation.changeTrust({ asset }))
  return builder
    .addOperation(Operation.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: most, destination: account.account_id, destAsset: asset, destAmount: amount, path }))
    .setTimeout(180)
    .build()
}
