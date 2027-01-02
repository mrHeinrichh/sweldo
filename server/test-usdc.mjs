import { Asset, Horizon, Keypair, Networks, Operation, StrKey, TransactionBuilder } from '@stellar/stellar-sdk'
import { amountUnits } from '../src/lib/claim-convert.ts'

const origin = 'https://getsweldo.com'
const horizon = 'https://horizon-testnet.stellar.org'
const amount = '25'
const units = amountUnits(amount)
const refillInterval = 60
const minimumSequenceAge = 15n
const requestLimit = 512

const json = (body, status = 200) => Response.json(body, {
  status,
  headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
})
const problem = (error, message, status) => json({ error, message }, status)
const unavailable = () => problem('unavailable', 'Test-USDC refills are temporarily unavailable.', 503)
const statusOf = (error) => error?.response?.status

function configuration(env) {
  const issuer = env.VITE_ASSET_ISSUER?.trim()
  if (env.VERCEL_ENV !== 'production' || env.VITE_ASSET_CODE !== 'USDC'
    || !StrKey.isValidEd25519PublicKey(issuer ?? '')
    || !StrKey.isValidEd25519SecretSeed(env.SWELDO_TEST_USDC_DISPENSER_SECRET ?? '')) return null

  const dispenser = Keypair.fromSecret(env.SWELDO_TEST_USDC_DISPENSER_SECRET)
  // Deploy with a prefunded account, whose inventory bounds the loss from abuse.
  if (dispenser.publicKey() === issuer) return null
  return { dispenser, issuer, asset: new Asset('USDC', issuer) }
}

async function readAddress(request) {
  const reader = request.body?.getReader()
  if (!reader) return null

  const chunks = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > requestLimit) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }

  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (!body || typeof body !== 'object' || Object.keys(body).length !== 1
    || typeof body.address !== 'string' || !StrKey.isValidEd25519PublicKey(body.address)) return null
  return body.address
}

const trustline = (account, issuer) => account.balances.find((line) => line.asset_code === 'USDC' && line.asset_issuer === issuer)
const spendable = (line) => amountUnits(line.balance) - amountUnits(line.selling_liabilities ?? '0')
const receivingCapacity = (line) => amountUnits(line.limit) - amountUnits(line.balance) - amountUnits(line.buying_liabilities ?? '0')
const busy = () => problem('busy', 'The Testnet dispenser is busy. Wait a few seconds and try again.', 429)

async function confirmedOrPending(server, hash, expiresAt) {
  try {
    const receipt = await server.transactions().transaction(hash).call()
    if (receipt.hash === hash && receipt.successful === true) return json({ hash, amount })
    if (receipt.hash === hash && receipt.successful === false) {
      return problem('refill-rejected', 'Stellar rejected this refill. Check the wallet and try again.', 409)
    }
  } catch {
    // The submission may still be on its way to the ledger. Keep its original hash.
  }
  return json({ hash, amount, status: 'pending', expiresAt }, 202)
}

async function refill(server, { dispenser, issuer, asset }, address, now) {
  if (address === issuer || address === dispenser.publicKey()) {
    return problem('invalid-request', 'Use a separate Testnet wallet address.', 400)
  }

  let wallet
  try {
    wallet = await server.loadAccount(address)
  } catch (error) {
    if (statusOf(error) === 404) return problem('fund-xlm', 'Add free test XLM before refilling test-USDC.', 409)
    throw error
  }
  const line = trustline(wallet, issuer)
  if (!line || line.is_authorized !== true) return problem('enable-usdc', 'Enable test-USDC in this wallet first.', 409)
  if (spendable(line) >= units) return problem('already-funded', 'This wallet already has at least 25 spendable test-USDC.', 409)
  if (receivingCapacity(line) < units) {
    return problem('enable-usdc', 'This wallet’s test-USDC trustline needs room to receive 25 test-USDC.', 409)
  }

  const source = await server.loadAccount(dispenser.publicKey())
  const inventory = trustline(source, issuer)
  if (!inventory || inventory.is_authorized !== true || spendable(inventory) < units) return unavailable()

  // Account data and sequence come from the same ledger snapshot. With the
  // marker and payment in one transaction, a competing request at the same
  // sequence cannot both pay and update the allowance.
  const marker = `refill:${address}`
  const previous = source.data_attr[marker]
  const lastGrant = previous === undefined ? 0 : Number(Buffer.from(previous, 'base64').toString('utf8'))
  const timestamp = Math.floor(now() / 1000)
  if (!Number.isSafeInteger(lastGrant) || lastGrant < 0) return unavailable()
  if (lastGrant > 0 && timestamp < lastGrant + refillInterval) {
    return problem('refill-limit', 'This wallet received test-USDC recently. Wait a minute before requesting more.', 429)
  }

  const transaction = new TransactionBuilder(source, {
    fee: String(await server.fetchBaseFee()), networkPassphrase: Networks.TESTNET,
  })
    .setMinAccountSequenceAge(minimumSequenceAge)
    .addOperation(Operation.manageData({ name: marker, value: String(timestamp) }))
    .addOperation(Operation.payment({ destination: address, asset, amount }))
    .setTimeout(30)
    .build()
  transaction.sign(dispenser)
  const hash = transaction.hash().toString('hex')
  try {
    const receipt = await server.submitTransaction(transaction)
    if (receipt.hash === hash && receipt.successful === true) return json({ hash, amount })
  } catch (error) {
    const codes = error?.response?.data?.extras?.result_codes
    if (codes?.transaction === 'tx_bad_seq' || codes?.transaction === 'tx_bad_min_seq_age_or_gap') return busy()
    if (codes?.transaction === 'tx_insufficient_balance' || codes?.operations?.includes('op_low_reserve')
      || codes?.operations?.includes('op_underfunded')) return unavailable()
    if (codes?.operations?.includes('op_line_full') || codes?.operations?.includes('op_no_trust')
      || codes?.operations?.includes('op_not_authorized')) {
      return problem('enable-usdc', 'Check that this wallet can receive 25 test-USDC.', 409)
    }
    if (codes?.transaction) return problem('refill-rejected', 'Stellar rejected this refill. Check the wallet and try again.', 409)
  }
  return confirmedOrPending(server, hash, Number(transaction.timeBounds.maxTime) * 1000 + 15_000)
}

export function testUsdcHandlers({ env = process.env, server = new Horizon.Server(horizon, { timeout: 12_000 }), now = Date.now } = {}) {
  const config = configuration(env)
  return {
    GET(request) {
      return json({ available: Boolean(config) && new URL(request.url).origin === origin })
    },
    async POST(request) {
      if (new URL(request.url).origin !== origin || request.headers.get('origin') !== origin) {
        return problem('forbidden', 'Request test-USDC from getsweldo.com.', 403)
      }
      if (!config) return unavailable()

      const contentType = request.headers.get('content-type')?.split(';')[0].trim()
      if (contentType !== 'application/json') return problem('invalid-request', 'Expected a public Stellar wallet address.', 415)
      let address
      try { address = await readAddress(request) } catch { /* Malformed JSON */ }
      if (!address) return problem('invalid-request', 'Expected only a public Stellar wallet address.', 400)

      try {
        return await refill(server, config, address, now)
      } catch {
        console.error('Test-USDC refill failed before a receipt was available.')
        return unavailable()
      }
    },
  }
}
