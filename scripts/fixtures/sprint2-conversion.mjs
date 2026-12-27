import { Asset, Horizon, Keypair } from '@stellar/stellar-sdk'
import { amountString, amountUnits } from '../../src/lib/claim-convert.ts'

// A payday that can be claimed as PHPT, in the shapes Horizon answers with. A test changes the one thing it's about.

const address = (byte) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, byte)).publicKey()
export const WORKER = address(1)
export const EMPLOYER = address(2)
export const PAIR = { source: new Asset('USDC', address(3)), destination: new Asset('PHPT', address(4)) }
export const BALANCE_ID = `00000000${'a'.repeat(64)}`
export const NOW = Date.parse('2026-12-28T02:00:00Z')
export const OPENED = NOW - 60 * 60_000
export const AMOUNT = '25.0000000'

const iso = (time) => new Date(time).toISOString().replace('.000Z', 'Z')

/** What `claimable_balances/:id` holds: the worker's from the moment it opens, the employer's to cancel before that. */
export const payday = ({ opens = OPENED, ...more } = {}) => ({
  id: BALANCE_ID, balance_id: BALANCE_ID, asset: `USDC:${PAIR.source.issuer}`, amount: AMOUNT, sponsor: EMPLOYER,
  claimants: [
    { destination: WORKER, predicate: { not: { abs_before: iso(opens), abs_before_epoch: String(opens / 1000) } } },
    { destination: EMPLOYER, predicate: { abs_before: iso(opens), abs_before_epoch: String(opens / 1000) } },
  ],
  ...more,
})

export const holds = (asset, more = {}) => ({
  asset_type: 'credit_alphanum4', asset_code: asset.code, asset_issuer: asset.issuer, balance: '0.0000000', limit: '922337203685.4775807',
  buying_liabilities: '0.0000000', selling_liabilities: '0.0000000', is_authorized: true, ...more,
})
export const BOTH = [holds(PAIR.source), holds(PAIR.destination)]

/** What `accounts/:id` holds, for a wallet with this much XLM to spend on top of what Stellar makes it keep. */
export const wallet = ({ spendable = '50', lines = [], ...more } = {}) => new Horizon.AccountResponse({
  id: WORKER, account_id: WORKER, sequence: '4100000000000001', subentry_count: lines.length, num_sponsoring: 0, num_sponsored: 0,
  last_modified_ledger: 954_000, last_modified_time: iso(OPENED),
  balances: [...lines, {
    asset_type: 'native', buying_liabilities: '0.0000000', selling_liabilities: '0.0000000',
    balance: amountString(amountUnits(spendable) + BigInt(2 + lines.length) * 5_000_000n),
  }],
  ...more,
})

/** One of the records `paths/strict-send` answers with. */
export const path = (more = {}) => ({
  source_asset_type: 'credit_alphanum4', source_asset_code: 'USDC', source_asset_issuer: PAIR.source.issuer, source_amount: AMOUNT,
  destination_asset_type: 'credit_alphanum4', destination_asset_code: 'PHPT', destination_asset_issuer: PAIR.destination.issuer, destination_amount: '1400.0000000',
  path: [], ...more,
})

export const refusal = (status) => Object.assign(new Error(`Horizon answered ${status}`), { response: { status } })

/** Stands in for Horizon. Each answer is a value, an error to fail with, or a function that decides, and `asked` counts them. */
export function ledger({ payout = payday(), account = wallet({ lines: BOTH }), closed = NOW - 3000, paths = [path()] } = {}) {
  const asked = []
  const answer = (what, value) => async () => {
    asked.push(what)
    const now = await (typeof value === 'function' ? value() : value)
    if (now instanceof Error) throw now
    return now
  }
  return {
    asked,
    claimableBalances: () => ({ claimableBalance: () => ({ call: answer('payout', payout) }) }),
    loadAccount: answer('account', account),
    ledgers: () => ({ order: () => ({ limit: () => ({ call: async () => ({ records: [{ closed_at: iso(await answer('ledgerTime', closed)()) }] }) }) }) }),
    strictSendPaths: () => ({ call: async () => ({ records: await answer('route', paths)() }) }),
  }
}
