import test from 'node:test'
import assert from 'node:assert/strict'
import { Account, Keypair, Networks } from '@stellar/stellar-sdk'
import { testUsdcHandlers } from '../server/test-usdc.mjs'

const origin = 'https://getsweldo.com'
const url = `${origin}/api/test-usdc`
const issuer = Keypair.random().publicKey()
const dispenser = Keypair.random()
const wallet = Keypair.random()
const env = {
  VERCEL_ENV: 'production',
  VITE_ASSET_CODE: 'USDC',
  VITE_ASSET_ISSUER: issuer,
  SWELDO_TEST_USDC_DISPENSER_SECRET: dispenser.secret(),
}
const now = () => 1_800_000_000_000

function request(body = { address: wallet.publicKey() }, headers = {}, endpoint = url) {
  return new Request(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin, ...headers },
    body: JSON.stringify(body),
  })
}

function fixture({ balance = '0', inventory = '100', data = {}, overrides = {}, environment = env } = {}) {
  const sent = []
  const credit = (balance) => ({ asset_code: 'USDC', asset_issuer: issuer, is_authorized: true, balance, limit: '1000' })
  const server = {
    loadAccount: async (address) => address === dispenser.publicKey()
      ? Object.assign(new Account(address, '100'), { data_attr: data, balances: [credit(inventory)] })
      : { balances: [credit(balance)] },
    fetchBaseFee: async () => 100,
    submitTransaction: async (tx) => {
      sent.push(tx)
      return { hash: tx.hash().toString('hex'), successful: true }
    },
    transactions: () => ({ transaction: () => ({ call: async () => { throw new Error('Not found yet') } }) }),
    ...overrides,
  }
  return { sent, ...testUsdcHandlers({ env: environment, server, now }) }
}

test('capabilities disclose no addresses or secrets and fail closed outside configured production', async () => {
  const configured = fixture()
  assert.deepEqual(await configured.GET(new Request(url)).json(), { available: true })
  assert.deepEqual(await configured.GET(new Request('https://preview.example/api/test-usdc')).json(), { available: false })

  for (const environment of [
    { ...env, VERCEL_ENV: 'preview' },
    { ...env, VITE_ASSET_CODE: 'XLM' },
    { ...env, VITE_ASSET_ISSUER: dispenser.publicKey() },
    { ...env, SWELDO_TEST_USDC_DISPENSER_SECRET: '' },
  ]) {
    const endpoint = fixture({ environment })
    assert.deepEqual(await endpoint.GET(new Request(url)).json(), { available: false })
    assert.equal((await endpoint.POST(request())).status, 503)
    assert.equal(endpoint.sent.length, 0)
  }
})

test('refills require the production host, first-party origin, and only a public Stellar address', async () => {
  const { POST, sent } = fixture()
  const attempts = [
    [request(undefined, { Origin: 'https://untrusted.example' }), 403],
    [request(undefined, {}, 'https://preview.example/api/test-usdc'), 403],
    [request(undefined, { 'Content-Type': 'text/plain' }), 415],
    [request({ address: wallet.secret() }), 400],
    [request({ address: wallet.publicKey(), amount: '5000' }), 400],
    [request({ address: 'G'.repeat(2048) }), 400],
    [request({ address: dispenser.publicKey() }), 400],
  ]
  for (const [input, status] of attempts) assert.equal((await POST(input)).status, status)
  assert.equal(sent.length, 0)
})

test('a funded and trusted wallet receives exactly 25 Testnet USDC with a durable allowance marker', async () => {
  const { POST, sent } = fixture({ balance: '24.9999999' })
  const response = await POST(request())
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(sent.length, 1)
  const [tx] = sent
  const [mark, payment] = tx.operations
  assert.equal(tx.source, dispenser.publicKey())
  assert.equal(tx.networkPassphrase, Networks.TESTNET)
  assert.equal(tx.minAccountSequenceAge, 15n)
  assert.equal(mark.type, 'manageData')
  assert.equal(mark.name, `refill:${wallet.publicKey()}`)
  assert.equal(mark.value.toString(), String(now() / 1000))
  assert.equal(payment.type, 'payment')
  assert.equal(payment.destination, wallet.publicKey())
  assert.equal(payment.amount, '25.0000000')
  assert.equal(payment.asset.getIssuer(), issuer)
  assert.equal(dispenser.verify(tx.hash(), tx.signatures[0].signature()), true)
  assert.deepEqual(await response.json(), { hash: tx.hash().toString('hex'), amount: '25' })
})

test('missing funding or trustline and sufficient spendable balances prevent submissions', async () => {
  const conditions = [
    [{ overrides: { loadAccount: async () => { throw { response: { status: 404 } } } } }, 'fund-xlm'],
    [{ overrides: { loadAccount: async () => ({ balances: [] }) } }, 'enable-usdc'],
    [{ balance: '25' }, 'already-funded'],
    [{ inventory: '24.9999999' }, 'unavailable'],
    [{
      data: { [`refill:${wallet.publicKey()}`]: Buffer.from(String(now() / 1000 - 59)).toString('base64') },
    }, 'refill-limit'],
  ]
  for (const [options, error] of conditions) {
    const { POST, sent } = fixture(options)
    const response = await POST(request())
    assert.equal((await response.json()).error, error)
    assert.equal(sent.length, 0)
  }
  const allowed = fixture({
    data: { [`refill:${wallet.publicKey()}`]: Buffer.from(String(now() / 1000 - 60)).toString('base64') },
  })
  assert.equal((await allowed.POST(request())).status, 200)
})

test('a conflicting sequence receives a retryable response without re-signing', async () => {
  let submissions = 0
  const { POST } = fixture({ overrides: {
    submitTransaction: async () => {
      submissions += 1
      throw { response: { data: { extras: { result_codes: { transaction: 'tx_bad_seq' } } } } }
    },
  } })
  const response = await POST(request())
  assert.equal(response.status, 429)
  assert.equal((await response.json()).error, 'busy')
  assert.equal(submissions, 1)
})

test('unconfirmed submissions include the original hash and expiry, with no resubmission', async () => {
  let tx
  let submissions = 0
  const { POST } = fixture({ overrides: {
    submitTransaction: async (value) => { tx = value; submissions += 1; throw new Error('Submission timed out') },
  } })
  const response = await POST(request())
  assert.equal(response.status, 202)
  assert.deepEqual(await response.json(), {
    hash: tx.hash().toString('hex'), amount: '25', status: 'pending',
    expiresAt: Number(tx.timeBounds.maxTime) * 1000 + 15_000,
  })
  assert.equal(submissions, 1)
})
