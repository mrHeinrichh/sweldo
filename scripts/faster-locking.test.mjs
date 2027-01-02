import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk'
import { createServer } from 'vite'
import { SubmissionExpired, SubmissionUncertain, submitSigned } from '../src/lib/submission.ts'
import { closingFor, LEDGER_MS, trustedClose } from '../src/lib/ledger-clock.ts'

// Locking a payroll takes one ledger, not three, and a lost reply is never
// mistaken for a failure that invites paying twice.

const key = Keypair.random()
const signedPayment = (maxTime = Math.floor(Date.now() / 1000) + 180) => {
  const transaction = new TransactionBuilder(new Account(key.publicKey(), '1'), { fee: '100', networkPassphrase: Networks.TESTNET, timebounds: { minTime: 0, maxTime } })
    .addOperation(Operation.payment({ destination: Keypair.random().publicKey(), asset: Asset.native(), amount: '1' })).build()
  transaction.sign(key)
  return transaction
}
const refusal = (code) => Object.assign(new Error('Transaction submission failed.'), { response: { status: 400, data: { extras: { result_codes: { transaction: code } } } } })
const missing = () => Object.assign(new Error('Not found'), { response: { status: 404 } })
const lost = () => new TypeError('Failed to fetch')
/** A stand-in Horizon: `sends` and `looks` answer one call each, in order. */
function horizon({ sends, looks = [] }) {
  const calls = { sends: 0, looks: 0 }
  const answer = async (list, index) => { const next = list[Math.min(index, list.length - 1)]; if (next instanceof Error) throw next; return next }
  return {
    calls,
    server: {
      submitTransaction: () => answer(sends, calls.sends++),
      transactions: () => ({ transaction: () => ({ call: () => answer(looks, calls.looks++) }) }),
    },
  }
}
const quick = { wait: async () => {} }

test('a refusal on the first try is final, and nothing is looked up', async () => {
  const { server, calls } = horizon({ sends: [refusal('tx_failed')] })
  await assert.rejects(submitSigned(server, signedPayment(), quick), (error) => error.response.data.extras.result_codes.transaction === 'tx_failed')
  assert.deepEqual(calls, { sends: 1, looks: 0 })
})

test('a lost reply is looked up by its hash, and a payment that landed counts as landed', async () => {
  const transaction = signedPayment()
  const phases = []
  const { server, calls } = horizon({ sends: [lost()], looks: [{ hash: transaction.hash().toString('hex'), successful: true, result_xdr: 'AAAA' }] })
  const landed = await submitSigned(server, transaction, { ...quick, onProgress: (phase) => phases.push(phase) })
  assert.equal(landed.hash, transaction.hash().toString('hex'))
  assert.deepEqual(phases, ['checking'])
  assert.deepEqual(calls, { sends: 1, looks: 1 })
})

test('a payment that never arrived is sent again, which is safe because a hash lands only once', async () => {
  const transaction = signedPayment()
  const { server, calls } = horizon({ sends: [lost(), { hash: 'second-try', result_xdr: 'AAAA' }], looks: [missing()] })
  assert.equal((await submitSigned(server, transaction, quick)).hash, 'second-try')
  assert.deepEqual(calls, { sends: 2, looks: 1 })
})

test('an earlier try that landed is found even when the next try is refused for its sequence number', async () => {
  const transaction = signedPayment()
  const { server } = horizon({ sends: [lost(), refusal('tx_bad_seq')], looks: [missing(), missing(), { hash: 'landed-first', successful: true }] })
  assert.equal((await submitSigned(server, transaction, quick)).hash, 'landed-first')
})

test('one that can no longer land says nothing moved; one nobody can check says to look first', async () => {
  let clock = Date.now()
  const later = { wait: async () => { clock += 60_000 }, now: () => clock }
  const absent = horizon({ sends: [lost()], looks: [missing()] })
  await assert.rejects(submitSigned(absent.server, signedPayment(), later), SubmissionExpired)
  clock = Date.now()
  const transaction = signedPayment()
  const offline = horizon({ sends: [lost()], looks: [lost()] })
  await assert.rejects(submitSigned(offline.server, transaction, later), (error) => error instanceof SubmissionUncertain && error.transactionHash === transaction.hash().toString('hex'))
})

test('the countdown is to the ledger that carries the payment, not just the next one', () => {
  const closedAt = Date.UTC(2026, 11, 19, 3, 44, 30)
  assert.equal(closingFor(closedAt + 2000, closedAt), closedAt + LEDGER_MS, 'sent with three seconds to spare: the next ledger')
  assert.equal(closingFor(closedAt + LEDGER_MS - 100, closedAt), closedAt + 2 * LEDGER_MS, 'sent in its last moment: the one after')
  assert.equal(closingFor(closedAt + 61_000, closedAt), closedAt + 65_000, 'any earlier ledger keeps the rhythm')
  assert.equal(closingFor(closedAt + 2000, closedAt, 1), closedAt + 2 * LEDGER_MS, 'a missed ledger moves it on by one')
})

test('a device whose clock is off gets no countdown at all', () => {
  const closedAt = Date.UTC(2026, 11, 19, 3, 44, 30)
  assert.equal(trustedClose(closedAt, closedAt + 1400), closedAt)
  assert.equal(trustedClose(closedAt, closedAt - 30_000), null)
  assert.equal(trustedClose(closedAt, closedAt + 90_000), null)
})

const REGISTRY = 'CDAGOOIBW7EUHHHOXXNMFT23YWPE5F352HGKJOFCURU6S2KDG3XQLHUC'
const vite = await createServer({
  configFile: false, mode: 'test', logLevel: 'error', envDir: '/nonexistent',
  define: { 'import.meta.env.VITE_PAYROLL_REGISTRY_CONTRACT_ID': JSON.stringify(REGISTRY) },
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  plugins: [{
    name: 'faster-locking-test-wallet', enforce: 'pre',
    resolveId(source, importer) { if (importer?.endsWith('/src/lib/stellar.ts') && source === './wallets') return '\0locking-wallet' },
    load(id) { if (id === '\0locking-wallet') return 'export const signXdr = (...args) => globalThis.__sweldoLockingSign(...args)' },
  }],
})
const { createBatchSchedule, prepareScheduleProof, recordScheduleProof, rpcServer, server } = await vite.ssrLoadModule('/src/lib/stellar.ts')
// Only now: Node cleans up as soon as the tests above are done, even in the middle of loading.
after(async () => { delete globalThis.__sweldoLockingSign; await vite.close() })
/** An account as Horizon hands it over, with enough in it to lock a payroll. */
const funded = (keys, sequence) => Object.assign(new Account(keys.publicKey(), sequence), {
  balances: [{ asset_type: 'native', balance: '10000.0000000', selling_liabilities: '0.0000000' }],
  subentry_count: 0, num_sponsoring: 0, num_sponsored: 0, last_modified_ledger: 6300000, last_modified_time: '2026-12-01T00:00:00Z',
})

test('the registry record is asked for while the payroll lands, and sent only once it has', async () => {
  const employer = Keypair.random()
  const events = []
  let land
  server.loadAccount = async () => funded(employer, '100')
  server.submitTransaction = (transaction) => { events.push(`payroll sent at ${transaction.sequence}`); return new Promise((resolve) => { land = () => resolve({ hash: transaction.hash().toString('hex'), result_xdr: undefined }) }) }
  globalThis.__sweldoLockingSign = async (xdr) => {
    const transaction = TransactionBuilder.fromXDR(xdr, Networks.TESTNET)
    events.push(`approval for ${transaction.sequence}`)
    transaction.sign(employer)
    return transaction.toXDR()
  }
  rpcServer.prepareTransaction = async (transaction) => transaction
  rpcServer.sendTransaction = async (transaction) => { events.push(`record sent at ${transaction.sequence}`); return { status: 'PENDING', hash: transaction.hash().toString('hex') } }
  rpcServer.getTransaction = async () => ({ status: 'SUCCESS' })

  let built, proof
  const locking = createBatchSchedule({
    employer: employer.publicKey(),
    recipients: [{ employee: Keypair.random().publicKey(), amountPerPayout: '10' }],
    payouts: 3, firstUnlock: new Date(Date.now() + 864e5), intervalSeconds: 604800, asset: Asset.native(),
    onBuilt: (payroll) => {
      built = payroll
      proof = prepareScheduleProof({ employer: employer.publicKey(), employee: Keypair.random().publicKey(), total: '30', asset: 'XLM', cadenceSeconds: 604800, claimableBalanceId: payroll.balanceIds[0], payoutTxHash: payroll.hash, account: payroll.account })
    },
    onProgress: (phase) => { if (phase === 'submitting') recording = recordScheduleProof(employer.publicKey(), proof, { landed: locking }) },
  })
  let recording
  await new Promise((resolve) => setTimeout(resolve, 50))
  assert.deepEqual(events, ['approval for 101', 'payroll sent at 101', 'approval for 102'], 'both approvals come before the payroll has landed')
  land()
  const result = await locking
  const record = await recording
  assert.deepEqual(events.slice(3), ['record sent at 102'], 'the record goes out only after the payroll')
  assert.equal(result.hash, built.hash)
  assert.equal(built.balanceIds.length, 3)
  assert.deepEqual(result.balanceIds, built.balanceIds, 'known beforehand, so an unreadable answer changes nothing')
  assert.equal(record.contractId, REGISTRY)
})

test('someone who stops waiting for their wallet never has the late approval sent', async () => {
  const employer = Keypair.random()
  let approve
  server.loadAccount = async () => funded(employer, '7')
  server.submitTransaction = () => assert.fail('A stopped payroll must never be sent')
  globalThis.__sweldoLockingSign = (xdr) => new Promise((resolve) => { approve = () => resolve(xdr) })
  const stop = new AbortController()
  const locking = createBatchSchedule({
    employer: employer.publicKey(), recipients: [{ employee: Keypair.random().publicKey(), amountPerPayout: '10' }],
    payouts: 1, firstUnlock: new Date(Date.now() + 864e5), intervalSeconds: 604800, asset: Asset.native(), signal: stop.signal,
  })
  await new Promise((resolve) => setTimeout(resolve, 20))
  stop.abort()
  approve()
  await assert.rejects(locking, (error) => error.name === 'AbortError')
})
