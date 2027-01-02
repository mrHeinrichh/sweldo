#!/usr/bin/env node
// The test market that "Refill my wallet" buys from. Whoever issues the test assets puts up two standing offers on
// Stellar Testnet: test-USDC for next to no test XLM, and PHPT for that test-USDC. From then on every wallet fills itself,
// with no server and no key of ours in between.
//
//   npm run market:check                    says what the market gives right now, and changes nothing
//   npm run market:open [-- --state FILE]   puts up what is missing, signed with the Testnet keys of `npm run week1:setup`

import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Asset, Horizon, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk'
import { HELPING, refillOffer } from '../src/lib/refill.ts'

const HORIZON = 'https://horizon-testnet.stellar.org'
const EXPLORER = 'https://stellar.expert/explorer/testnet'
const KEYS = new URL('../.sweldo-local/week1-testnet.json', import.meta.url)
/** More than anybody will ever test with, so nobody finds the market empty. */
const STOCK = '1000000000'
const XLM = Asset.native()

/** What should be standing: 1 XLM for 10,000 USDC, and the rate the PHPT market has always had. */
const wanted = ({ usdc, phpt }) => [
  { seller: usdc.getIssuer(), selling: usdc, buying: XLM, price: { n: 1, d: 10_000 } },
  { seller: phpt.getIssuer(), selling: phpt, buying: usdc, price: { n: 1, d: 1 } },
]

const isAsset = (record, asset) => (asset.isNative() ? record.asset_type === 'native' : record.asset_code === asset.getCode() && record.asset_issuer === asset.getIssuer())

/**
 * What is still to be done, given the offers the two issuers have and the assets each can hold. An offer that stands at
 * this price with at least half its stock is left alone; any other one for the same two assets is set right, never doubled.
 */
export function marketOperations(assets, { offers, phptIssuerHoldsUsdc }) {
  const todo = wanted(assets).flatMap(({ seller, selling, buying, price }) => {
    const own = offers.find((offer) => offer.seller === seller && isAsset(offer.selling, selling) && isAsset(offer.buying, buying))
    if (own && own.price_r.n * price.d === own.price_r.d * price.n && Number(own.amount) >= Number(STOCK) / 2) return []
    return Operation.manageSellOffer({ source: seller, selling, buying, amount: STOCK, price, offerId: own?.id ?? '0' })
  })
  // Whoever takes an asset in exchange has to be able to hold it. Its own issuer always can.
  if (todo.length && !phptIssuerHoldsUsdc) todo.unshift(Operation.changeTrust({ source: assets.phpt.getIssuer(), asset: assets.usdc }))
  return todo
}

async function look(server, { usdc, phpt }) {
  const [issuer, ...books] = await Promise.all([
    server.loadAccount(phpt.getIssuer()),
    ...[usdc, phpt].map((asset) => server.offers().forAccount(asset.getIssuer()).limit(200).call()),
  ])
  return { offers: books.flatMap(({ records }) => records), phptIssuerHoldsUsdc: issuer.balances.some((line) => isAsset(line, usdc)) }
}

/** Asks the market what the website asks it. Offers that were just put up can take Horizon a few seconds to find. */
async function report(server, { usdc, phpt }, looks) {
  const [money, pesos] = await Promise.all([refillOffer(server, usdc, HELPING), server.strictSendPaths(usdc, '10000', [phpt]).call()])
  const most = pesos.records.reduce((best, { destination_amount: amount }) => Math.max(best, Number(amount)), 0)
  if (!(money && most) && looks > 1) {
    await new Promise((later) => setTimeout(later, 1000))
    return report(server, { usdc, phpt }, looks - 1)
  }
  console.log(money ? `Refill my wallet: 10,000 test-USDC for ${money.asks} test XLM.` : 'Refill my wallet: nobody gives any test-USDC away. The website leaves the button out.')
  console.log(most ? `Claim as PHPT: 10,000 test-USDC turns into ${most.toLocaleString('en-US')} PHPT.` : 'Claim as PHPT: nobody has 10,000 PHPT to trade.')
}

async function open(server, assets, keys) {
  const operations = marketOperations(assets, await look(server, assets))
  if (operations.length === 0) return console.log('Both offers stand already. Nothing was sent.')
  const [source, fee] = await Promise.all([server.loadAccount(assets.usdc.getIssuer()), server.fetchBaseFee()])
  const builder = new TransactionBuilder(source, { fee: String(fee), networkPassphrase: Networks.TESTNET })
  for (const operation of operations) builder.addOperation(operation)
  const transaction = builder.setTimeout(180).build()
  transaction.sign(...keys)
  const { hash } = await server.submitTransaction(transaction)
  console.log(`The test market is open: ${EXPLORER}/tx/${hash}`)
}

/** What went wrong, and what to do about it. Running it again is always safe. */
export function inWords(error) {
  const { status, data } = error.response ?? {}
  if (data?.extras?.result_codes) return `Stellar refused it: ${JSON.stringify(data.extras.result_codes)}`
  if (status === 404) return 'The issuers aren’t on Stellar Testnet. It may have been reset: run `npm run week1:setup` first.'
  if (status || error.message === 'fetch failed') return 'Stellar didn’t answer. Run it again: an offer that stands already is left alone, never doubled.'
  return error.message
}

async function main(args) {
  const at = args.indexOf('--state')
  const { network, accounts } = JSON.parse(await readFile(at < 0 ? KEYS : args[at + 1], 'utf8'))
  if (network !== 'Stellar Testnet') throw new Error('These keys aren’t marked for Stellar Testnet. Nothing was sent.')
  const { usdcIssuer, phptIssuer } = accounts
  const assets = { usdc: new Asset('USDC', usdcIssuer.publicKey), phpt: new Asset('PHPT', phptIssuer.publicKey) }
  const server = new Horizon.Server(HORIZON)
  const opens = args.includes('--open')
  if (opens) await open(server, assets, [usdcIssuer, phptIssuer].map(({ secret }) => Keypair.fromSecret(secret)))
  await report(server, assets, opens ? 15 : 1)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main(process.argv.slice(2))
  } catch (error) {
    console.error(inWords(error))
    process.exitCode = 1
  }
}
