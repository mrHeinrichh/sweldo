import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { Account, Asset, Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false,
  mode: 'test', logLevel: 'error',
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  plugins: [{
    name: 'transaction-progress-test-wallet', enforce: 'pre',
    resolveId(source, importer) {
      if (importer?.endsWith('/src/lib/stellar.ts') && source === './wallets') return '\0progress-wallet'
    },
    load(id) {
      if (id === '\0progress-wallet') return 'export const signXdr = (...args) => globalThis.__sweldoProgressSign(...args)'
    },
  }],
})
after(async () => {
  delete globalThis.__sweldoProgressSign
  await vite.close()
})
const { claimBalance, server } = await vite.ssrLoadModule('/src/lib/stellar.ts')
const address = Keypair.random().publicKey()
const balanceId = `00000000${'ab'.repeat(32)}`
const deferred = () => {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}
const turn = () => new Promise((resolve) => setImmediate(resolve))

test('progress advances only when account preparation, wallet approval and ledger submission finish', async () => {
  const account = deferred()
  const approval = deferred()
  const submission = deferred()
  const phases = []
  server.loadAccount = () => account.promise
  globalThis.__sweldoProgressSign = async (xdr) => { await approval.promise; return xdr }
  server.submitTransaction = () => submission.promise

  const result = claimBalance(address, balanceId, (phase) => phases.push(phase))
  assert.deepEqual(phases, ['preparing'])
  account.resolve(new Account(address, '1'))
  await turn()
  assert.deepEqual(phases, ['preparing', 'approval'])
  approval.resolve()
  await turn()
  assert.deepEqual(phases, ['preparing', 'approval', 'submitting'])
  submission.resolve({ hash: 'confirmed-hash' })
  assert.equal((await result).hash, 'confirmed-hash')
  assert.deepEqual(phases, ['preparing', 'approval', 'submitting', 'receipt'])
})

test('a rejected wallet approval never reports submission or receipt progress', async () => {
  const phases = []
  server.loadAccount = async () => new Account(address, '1')
  globalThis.__sweldoProgressSign = async () => { throw new Error('Approval cancelled') }
  server.submitTransaction = () => assert.fail('Rejected transactions must never submit')
  await assert.rejects(claimBalance(address, balanceId, (phase) => phases.push(phase)), /cancelled/)
  assert.deepEqual(phases, ['preparing', 'approval'])
})

test('a failed ledger submission never reports a completed receipt', async () => {
  const phases = []
  server.loadAccount = async () => new Account(address, '1')
  globalThis.__sweldoProgressSign = async (xdr) => xdr
  // A refusal is an answer. A reply that never came is looked up instead (scripts/faster-locking.test.mjs).
  server.submitTransaction = async () => { throw Object.assign(new Error('Ledger unavailable'), { response: { status: 400, data: { extras: { result_codes: { transaction: 'tx_failed' } } } } }) }
  await assert.rejects(claimBalance(address, balanceId, (phase) => phases.push(phase)), /unavailable/)
  assert.deepEqual(phases, ['preparing', 'approval', 'submitting'])
})

/** What a wallet is asked to approve when somebody claims, or null when it's never asked. */
async function asked({ paidIn, holds = [], xlm = '2.0000000' }) {
  const balances = [...holds.map((asset) => ({ asset_type: 'credit_alphanum4', asset_code: asset.code, asset_issuer: asset.issuer, balance: '0.0000000' })), { asset_type: 'native', balance: xlm }]
  server.loadAccount = async () => Object.assign(new Account(address, '1'), { balances, subentry_count: holds.length, num_sponsoring: 0, num_sponsored: 0, last_modified_ledger: 1, last_modified_time: '2027-01-02T00:00:00Z' })
  let transaction = null
  globalThis.__sweldoProgressSign = async (xdr) => { transaction = TransactionBuilder.fromXDR(xdr, Networks.TESTNET); return xdr }
  server.submitTransaction = async () => ({ hash: 'in' })
  const error = await claimBalance(address, balanceId, undefined, undefined, paidIn).then(() => null, ({ message }) => message)
  return { steps: transaction?.operations.map(({ type, line }) => (line ? `${type} ${line.code}` : type)) ?? null, error }
}

test('the first time somebody is paid in USDC, the same approval lets their wallet hold it', async () => {
  const [USDC, OTHER] = [1, 2].map((byte) => new Asset('USDC', Keypair.fromRawEd25519Seed(Buffer.alloc(32, byte)).publicKey()))
  const claim = 'claimClaimableBalance'
  assert.deepEqual(await asked({ paidIn: USDC }), { steps: ['changeTrust USDC', claim], error: null })
  assert.deepEqual(await asked({ paidIn: USDC, holds: [USDC] }), { steps: [claim], error: null })
  assert.deepEqual(await asked({ paidIn: USDC, holds: [OTHER], xlm: '3.0000000' }), { steps: ['changeTrust USDC', claim], error: null }, 'another issuer’s USDC is another asset')
  assert.deepEqual(await asked({}), { steps: [claim], error: null }, 'every wallet holds XLM')
})

test('nobody is asked to approve a claim their wallet has too little XLM for, down to the last stroop', async () => {
  const USDC = new Asset('USDC', Keypair.fromRawEd25519Seed(Buffer.alloc(32, 1)).publicKey())
  // 1 XLM is the wallet's own minimum. Holding one asset more takes 0.5, and each of the two steps its fee.
  assert.deepEqual((await asked({ paidIn: USDC, xlm: '1.5000200' })).error, null)
  assert.deepEqual(await asked({ paidIn: USDC, xlm: '1.5000199' }), { steps: null, error: 'Your wallet needs a little more XLM to hold USDC. Get free test money first.' })
  assert.deepEqual((await asked({ paidIn: USDC, holds: [USDC], xlm: '1.5000100' })).error, null)
})
