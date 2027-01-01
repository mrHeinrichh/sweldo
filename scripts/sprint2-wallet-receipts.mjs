#!/usr/bin/env node
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { StrKey } from '@stellar/stellar-sdk'
import { amountUnits } from '../src/lib/claim-convert.ts'
import { explorer } from '../src/lib/explorer.ts'
import { horizonReader, mapLimited } from '../src/lib/payroll-ledger.ts'

const HASH = /^[a-f0-9]{64}$/i
const USAGE = 'Use: npm run sprint2:wallet-receipts -- TRANSACTION_HASH [TRANSACTION_HASH ...]'

export async function verifyWalletReceipt(input, read = horizonReader()) {
  if (!HASH.test(input)) throw new Error('Enter a 64-character hexadecimal transaction hash.')
  const hash = input.toLowerCase()
  const path = `/transactions/${hash}`
  const transaction = await read(path, true)
  if (!transaction) throw new Error('Stellar Testnet Horizon does not list this hash.')
  if (transaction.successful !== true) throw new Error('The transaction failed on Stellar Testnet.')

  const { source_account: worker, created_at: closedAt, ledger, fee_charged: fee } = transaction
  if (transaction.hash !== hash || !StrKey.isValidEd25519PublicKey(worker)
    || !Number.isFinite(Date.parse(closedAt)) || !Number.isSafeInteger(ledger) || ledger < 1
    || !/^\d+$/.test(String(fee))) {
    throw new Error('Horizon returned incomplete transaction details.')
  }

  const page = await read(`${path}/operations?order=asc&limit=5`)
  const operations = page?._embedded?.records
  if (!Array.isArray(operations) || operations.length !== transaction.operation_count
    || operations.length < 2 || operations.length > 4
    || operations.some((operation) => operation.transaction_hash !== hash
      || operation.transaction_successful !== true || operation.source_account !== worker)) {
    throw new Error('Horizon did not list a complete worker conversion transaction.')
  }

  const trustlines = operations.slice(0, -2)
  const [claim, conversion] = operations.slice(-2)
  if (claim.type !== 'claim_claimable_balance' || claim.claimant !== worker
    || !/^00000000[a-f0-9]{64}$/i.test(claim.balance_id)) {
    throw new Error('The transaction did not claim a payout for the worker before converting.')
  }
  if (conversion.type !== 'path_payment_strict_send' || conversion.from !== worker || conversion.to !== worker
    || conversion.source_asset_code !== 'USDC' || conversion.asset_code !== 'PHPT'
    || !StrKey.isValidEd25519PublicKey(conversion.source_asset_issuer)
    || !StrKey.isValidEd25519PublicKey(conversion.asset_issuer)) {
    throw new Error('The transaction did not convert test-USDC to PHPT in the same worker account.')
  }

  const source = `USDC:${conversion.source_asset_issuer}`
  const destination = `PHPT:${conversion.asset_issuer}`
  const trustlineAssets = trustlines.map(({ asset_code, asset_issuer }) => `${asset_code}:${asset_issuer}`)
  if (trustlines.some((operation, index) => operation.type !== 'change_trust' || operation.trustor !== worker
    || ![source, destination].includes(trustlineAssets[index]) || amountUnits(operation.limit) <= 0n)
    || new Set(trustlineAssets).size !== trustlines.length) {
    throw new Error('Unexpected trustline changes before the claim.')
  }

  const { source_amount: sent, amount: received, destination_min: minimum } = conversion
  if (amountUnits(sent) <= 0n || amountUnits(minimum) <= 0n || amountUnits(received) < amountUnits(minimum)) {
    throw new Error('Horizon did not confirm a positive conversion at or above the reviewed minimum.')
  }

  return { hash, ledger, closedAt, fee, balanceId: claim.balance_id, source, destination, sent, received, minimum }
}

function formatWalletReceipt(receipt) {
  return [
    `PASS  ${explorer.transaction(receipt.hash)}`,
    `      Testnet ledger ${receipt.ledger}, closed at ${receipt.closedAt}`,
    `      Payout ${receipt.balanceId}`,
    `      Sent ${receipt.sent} ${receipt.source}`,
    `      Received ${receipt.received} ${receipt.destination} (minimum ${receipt.minimum})`,
    `      Fee ${receipt.fee} stroops`,
  ].join('\n')
}

async function main(inputs) {
  if (inputs.length === 1 && inputs[0] === '--help') {
    console.log(USAGE)
    return
  }
  if (!inputs.length || inputs.some((hash) => !HASH.test(hash))) throw new Error(USAGE)
  const hashes = inputs.map((hash) => hash.toLowerCase())
  if (new Set(hashes).size !== hashes.length) throw new Error('Provide a different transaction hash for each receipt.')
  const read = horizonReader()
  const results = await mapLimited(hashes, async (hash) => {
    try {
      return { receipt: await verifyWalletReceipt(hash, read) }
    } catch (error) {
      return { problem: `FAIL  ${hash} — ${error.message}` }
    }
  })
  for (const result of results) console.log(result.receipt ? formatWalletReceipt(result.receipt) : result.problem)
  console.log('Record the wallet brand and app build from the manual test alongside each receipt.')
  if (results.some((result) => result.problem)) process.exitCode = 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main(process.argv.slice(2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
