import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as nextTurn } from 'node:timers/promises'
import { Asset, Networks, TransactionBuilder } from '@stellar/stellar-sdk'
import { createServer } from 'vite'
import { browser, keys, signer, testnet } from './fixtures/sprint2-testnet.mjs'

// Swap only the external wallet transport. The app still selects each wallet,
// verifies account and signed envelope, and sends its own XDR through Horizon.
const kitPackage = '@creit.tech/stellar-wallets-kit/'
const kitModules = {
  sdk: `
    export const StellarWalletsKit = {
      init() {},
      setWallet(id) { globalThis.walletMatrix.select(id) },
      get selectedModule() {
        return {
          isAvailable: async () => true,
          getAddress: (options) => globalThis.walletMatrix.address(options.skipRequestAccess),
        }
      },
      fetchAddress: () => globalThis.walletMatrix.address(false),
      getNetwork: () => globalThis.walletMatrix.network(),
      signTransaction: (xdr, options) => globalThis.walletMatrix.sign(xdr, options),
    }
  `,
  'modules/varial': 'export class VarialModule {}',
  'modules/xbull': 'export class xBullModule {}',
  'varial-direct': `
    function unexpected() { throw new Error('Use the Kit transport for this matrix') }
    export { unexpected as getAddress, unexpected as getNetwork, unexpected as isAllowed,
      unexpected as isConnected, unexpected as requestAccess, unexpected as setAllowed,
      unexpected as signTransaction }
  `,
}
const vite = await createServer({
  configFile: false,
  mode: 'test',
  ssr: { noExternal: ['@stellar/varial-sdk'] },
  logLevel: 'error',
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  plugins: [{
    name: 'wallet-matrix-transport',
    enforce: 'pre',
    transform(source, id) {
      // Vite's SSR runner resolves dynamic absolute paths through this plugin.
      if (id.endsWith('/src/lib/wallets/kit.ts')) return source.replaceAll(kitPackage, '/@wallet-matrix/')
    },
    resolveId(source) {
      if (source === '@stellar/varial-sdk') return '\0wallet-matrix:varial-direct'
      const prefix = '/@wallet-matrix/'
      const entry = source.slice(prefix.length)
      if (source.startsWith(prefix) && Object.hasOwn(kitModules, entry)) return `\0wallet-matrix:${entry}`
    },
    load(id) {
      if (id.startsWith('\0wallet-matrix:')) return kitModules[id.slice('\0wallet-matrix:'.length)]
    },
  }],
})
after(() => vite.close())

const stellar = await vite.ssrLoadModule('/src/lib/stellar.ts')
const wallets = await vite.ssrLoadModule('/src/lib/wallets/index.ts')
const { claimAndConvert } = await vite.ssrLoadModule('/src/lib/claim-convert-wallet.ts')
const { allAnswered, conversionReadiness, readConversion } = await vite.ssrLoadModule('/src/lib/conversion-readiness.ts')
const { howItWent } = await vite.ssrLoadModule('/src/features/conversion/words.ts')
const PAIR = {
  source: new Asset('USDC', keys(23).publicKey()),
  destination: new Asset('PHPT', keys(24).publicKey()),
}
const PAYDAY_AMOUNT = '25'
const SPENDABLE_XLM = 10_000_400n // two trustline reserves and the fees for four operations
const CONNECT = { onWays: () => {}, signal: new AbortController().signal }

function kitFixture(wallet, moduleId) {
  let selected
  const replies = {
    addressReads: [],
    networks: [],
    approvals: [],
    reply: () => {},
    select(id) { selected = id },
    async address(skipRequestAccess) {
      replies.addressReads.push({ selected, skipRequestAccess })
      return { address: wallet.address }
    },
    async network() {
      replies.networks.push(selected)
      return { network: 'TESTNET', networkPassphrase: Networks.TESTNET }
    },
    async sign(xdr, options) {
      replies.approvals.push({ selected, xdr, options })
      assert.equal(selected, moduleId, 'the connected wallet receives the request')
      assert.deepEqual(options, { address: wallet.address, networkPassphrase: Networks.TESTNET })
      await replies.reply()
      return { signedTxXdr: await wallet.sign(xdr), signerAddress: wallet.address }
    },
  }
  return replies
}

async function scenario(t, { kind, moduleId }) {
  const net = testnet()
  const employer = signer(keys(21))
  const worker = signer(keys(22))
  const page = browser()
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const savedGlobals = {
    fetch: globalThis.fetch,
    document: globalThis.document,
    walletMatrix: globalThis.walletMatrix,
  }
  Object.assign(globalThis, { fetch: net.fetch, document: page.document })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: page.localStorage })
  t.after(async () => {
    try {
      await wallets.disconnect()
      assert.ifError(net.trouble)
    } finally {
      Object.assign(globalThis, savedGlobals)
      if (storage) Object.defineProperty(globalThis, 'localStorage', storage)
      else delete globalThis.localStorage
    }
  })

  net.holds(employer.address, { spendable: 500_000_000n, lines: [{ asset: PAIR.source, balance: 1_000_000_000n }] })
  const setWorkerFunds = (spendable) => net.holds(worker.address, { spendable })
  setWorkerFunds(50_000_000n)
  net.paths = [{
    source_asset_type: 'credit_alphanum4',
    source_asset_code: 'USDC',
    source_asset_issuer: PAIR.source.issuer,
    destination_asset_type: 'credit_alphanum4',
    destination_asset_code: 'PHPT',
    destination_asset_issuer: PAIR.destination.issuer,
    destination_amount: '1425.0000000',
    path: [],
  }]
  globalThis.walletMatrix = kitFixture(employer, 'varial')
  await wallets.connect('freighter-extension', CONNECT)
  const { balanceIds: [balanceId] } = await stellar.createBatchSchedule({
    employer: employer.address,
    recipients: [{ employee: worker.address, amountPerPayout: PAYDAY_AMOUNT }],
    payouts: 1,
    firstUnlock: new Date(Date.now() - 60_000),
    intervalSeconds: 60,
    asset: PAIR.source,
  })

  const kit = kitFixture(worker, moduleId)
  globalThis.walletMatrix = kit
  const connected = await wallets.connect(kind, CONNECT)
  const openedBeforeRead = kit.addressReads.length
  const before = net.asked.length
  async function readiness() {
    const facts = await new Promise((resolve) => {
      const stop = readConversion(stellar.server, {
        address: worker.address,
        balanceId,
        amount: PAYDAY_AMOUNT,
        opensAt: null,
        pair: PAIR,
        wallet: async () => await wallets.quietAccount() ?? connected,
      }, (answers) => {
        if (allAnswered(answers)) {
          stop()
          resolve(answers)
        }
      })
    })
    if (kind === 'xbull') {
      assert.equal(kit.addressReads.length, openedBeforeRead, 'checking does not open xBull')
      assert.deepEqual(kit.networks, [], 'xBull has no quiet network read')
    }
    return conversionReadiness(facts, { address: worker.address, amount: PAYDAY_AMOUNT, pair: PAIR })
  }

  async function quote() {
    const result = await readiness()
    assert.equal(result.state, 'ready')
    assert.ok(result.quote)
    return result.quote
  }

  const posts = () => net.asked.slice(before).filter((request) => request === 'POST /transactions')
  const assertNoConversion = () => {
    assert.deepEqual(posts(), [])
    assert.equal(net.balances.get(balanceId).open, true)
  }
  const run = (quote, options) => claimAndConvert(stellar.server, quote, options)
  return { net, worker, kit, balanceId, readiness, quote, run, setWorkerFunds, posts, assertNoConversion }
}

function holdApproval(kit) {
  const pending = Promise.withResolvers()
  const asked = Promise.withResolvers()
  kit.reply = () => {
    asked.resolve()
    return pending.promise
  }
  return { asked: asked.promise, approve: pending.resolve }
}

const WALLETS = [
  { label: 'Varial', kind: 'freighter-extension', moduleId: 'varial', decline: new Error('The user rejected this request.') },
  { label: 'xBull', kind: 'xbull', moduleId: 'xbull', decline: { code: -1, message: 'no elements in sequence' } },
]

for (const wallet of WALLETS) {
  test(`${wallet.label}: approves once and Horizon lists the claim and conversion together`, { timeout: 8_000 }, async (t) => {
    const check = await scenario(t, wallet)
    const quote = await check.quote()
    assert.deepEqual(check.kit.approvals, [], 'review does not request a signature')

    const progress = []
    const receipt = await check.run(quote, { onProgress: (phase) => progress.push(phase) })
    assert.deepEqual(progress, ['preparing', 'approval', 'submitting', 'receipt'])
    assert.equal(check.kit.approvals.length, 1)
    assert.equal(check.posts().length, 1)
    const transaction = TransactionBuilder.fromXDR(check.kit.approvals[0].xdr, Networks.TESTNET)
    assert.equal(transaction.hash().toString('hex'), receipt.hash)
    const [usdcTrust, phptTrust, claim, convert] = transaction.operations
    assert.deepEqual(transaction.operations.map(({ type }) => type), [
      'changeTrust', 'changeTrust', 'claimClaimableBalance', 'pathPaymentStrictSend',
    ])
    assert.equal(usdcTrust.line.equals(PAIR.source), true)
    assert.equal(phptTrust.line.equals(PAIR.destination), true)
    assert.equal(claim.balanceId, check.balanceId)
    assert.equal(convert.sendAsset.equals(PAIR.source), true)
    assert.equal(convert.destAsset.equals(PAIR.destination), true)
    assert.equal(convert.destination, check.worker.address)
    assert.equal(convert.destMin, '1410.7500000')

    const record = await stellar.server.transactions().transaction(receipt.hash).call()
    const { records } = await stellar.server.operations().forTransaction(receipt.hash).call()
    assert.equal(record.successful, true)
    assert.deepEqual(records.map(({ type }) => type), [
      'change_trust', 'change_trust', 'claim_claimable_balance', 'path_payment_strict_send',
    ])
    assert.equal(records[2].balance_id, check.balanceId)
    assert.equal(records[3].amount, receipt.receivedAmount)
    assert.equal(check.net.balances.get(check.balanceId).open, false)
  })

  test(`${wallet.label}: declines or closes its wallet request without submitting`, { timeout: 8_000 }, async (t) => {
    const check = await scenario(t, wallet)
    check.kit.reply = () => { throw wallet.decline }
    await assert.rejects(check.run(await check.quote()), (error) => {
      assert.deepEqual(howItWent(error, 'approval'), {
        declined: true,
        text: 'You didn’t approve it, so nothing was claimed.',
      })
      return true
    })
    assert.equal(check.kit.approvals.length, 1)
    check.assertNoConversion()
  })

  test(`${wallet.label}: cancels while the wallet is open and discards a late approval`, { timeout: 8_000 }, async (t) => {
    const check = await scenario(t, wallet)
    const held = holdApproval(check.kit)
    const stop = new AbortController()
    const pending = check.run(await check.quote(), { signal: stop.signal })
    const rejected = assert.rejects(pending, { name: 'AbortError' })
    await held.asked
    stop.abort()
    await rejected
    held.approve()
    await nextTurn()
    assert.equal(check.worker.asked.length, 1, 'wallet answered after cancellation')
    check.assertNoConversion()
  })

  test(`${wallet.label}: expires during approval and discards the late signature`, { timeout: 8_000 }, async (t) => {
    const check = await scenario(t, wallet)
    const quote = await check.quote()
    const held = holdApproval(check.kit)
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() })
    const pending = check.run(quote)
    const rejected = assert.rejects(pending, { why: { is: 'expired' } })
    await held.asked
    t.mock.timers.tick(quote.expiresAt - Date.now())
    await rejected
    held.approve()
    await nextTurn()
    assert.equal(check.worker.asked.length, 1, 'wallet answered after expiry')
    check.assertNoConversion()
  })

  test(`${wallet.label}: blocks one stroop short and permits the exact reserve and fee amount`, { timeout: 8_000 }, async (t) => {
    const check = await scenario(t, wallet)
    check.setWorkerFunds(SPENDABLE_XLM - 1n)
    const short = await check.readiness()
    assert.equal(short.state, 'attention')
    assert.equal(short.quote, null)
    assert.deepEqual(short.checks.assets.why, { is: 'xlm', short: 1n, freeXlmCovers: true })
    assert.deepEqual(check.kit.approvals, [])
    check.assertNoConversion()

    check.setWorkerFunds(SPENDABLE_XLM)
    const sufficient = await check.quote()
    assert.deepEqual(sufficient.missingTrustlines, [PAIR.source, PAIR.destination])
    const receipt = await check.run(sufficient)
    const transaction = TransactionBuilder.fromXDR(check.kit.approvals[0].xdr, Networks.TESTNET)
    assert.equal(transaction.fee, '400')
    assert.equal(check.kit.approvals.length, 1)
    assert.equal(check.posts().length, 1)
    assert.equal(check.net.transactions.get(receipt.hash).successful, true)
  })
}
