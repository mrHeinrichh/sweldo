import assert from 'node:assert/strict'
import test from 'node:test'
import { keys } from './fixtures/sprint2-testnet.mjs'
import { verifyWalletReceipt } from './sprint2-wallet-receipts.mjs'

const hash = 'a'.repeat(64)
const balanceId = `00000000${'b'.repeat(64)}`
const worker = keys(31).publicKey()
const usdc = keys(32).publicKey()
const phpt = keys(33).publicKey()

function fixture({ trustlines = false } = {}) {
  const common = { transaction_hash: hash, transaction_successful: true, source_account: worker }
  const operations = [
    ...(trustlines ? [
      { type: 'change_trust', trustor: worker, asset_code: 'USDC', asset_issuer: usdc, limit: '1000' },
      { type: 'change_trust', trustor: worker, asset_code: 'PHPT', asset_issuer: phpt, limit: '1000' },
    ] : []),
    { type: 'claim_claimable_balance', claimant: worker, balance_id: balanceId },
    {
      type: 'path_payment_strict_send', from: worker, to: worker,
      source_asset_code: 'USDC', source_asset_issuer: usdc, asset_code: 'PHPT', asset_issuer: phpt,
      source_amount: '25.0000000', amount: '1425.0000000', destination_min: '1410.7500000',
    },
  ].map((operation) => ({ ...common, ...operation }))
  const result = {
    transaction: {
      hash, successful: true, source_account: worker, operation_count: operations.length,
      created_at: '2026-12-29T00:00:00Z', ledger: 954_000, fee_charged: '400',
    },
    operations,
    async read(path) {
      if (path === `/transactions/${hash}`) return result.transaction
      assert.equal(path, `/transactions/${hash}/operations?order=asc&limit=5`)
      return { _embedded: { records: operations } }
    },
  }
  return result
}

test('checks a single successful Testnet claim and conversion, with or without new trustlines', async () => {
  for (const trustlines of [false, true]) {
    const { read } = fixture({ trustlines })
    assert.deepEqual(await verifyWalletReceipt(hash.toUpperCase(), read), {
      hash, balanceId, ledger: 954_000, closedAt: '2026-12-29T00:00:00Z', fee: '400',
      source: `USDC:${usdc}`, destination: `PHPT:${phpt}`,
      sent: '25.0000000', received: '1425.0000000', minimum: '1410.7500000',
    })
  }
})

test('rejects missing or failed Testnet transactions before looking up operations', async () => {
  for (const [answer, expected] of [[null, /does not list/], [{ successful: false }, /failed/]]) {
    await assert.rejects(verifyWalletReceipt(hash, async (path) => {
      assert.equal(path, `/transactions/${hash}`)
      return answer
    }), expected)
  }
})

test('rejects a mismatched claim, another recipient, or PHPT below the reviewed minimum', async () => {
  const mismatch = fixture()
  mismatch.operations[0].transaction_hash = 'c'.repeat(64)
  await assert.rejects(verifyWalletReceipt(hash, mismatch.read), /complete worker conversion/)
  const wrongRecipient = fixture()
  wrongRecipient.operations[1].to = keys(34).publicKey()
  await assert.rejects(verifyWalletReceipt(hash, wrongRecipient.read), /same worker account/)
  const lowAmount = fixture()
  lowAmount.operations[1].amount = '1410.7499999'
  await assert.rejects(verifyWalletReceipt(hash, lowAmount.read), /reviewed minimum/)
})
