import test, { after, mock } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Account, Asset, Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk'
import { createServer } from 'vite'
import { claimXlm, isRunningLow, mayBeBehind, NotEnoughFunds, payrollCover, spendableXlm, walletBalances } from '../src/lib/wallet-funds.ts'
import { friendlyError, wasDeclined } from '../src/state/errors.ts'

// A new wallet gets its test money before anything needs it, nobody is asked to
// approve a payroll their wallet can't pay for, and "nothing was locked" is only
// said when it's true.

const XLM = Asset.native()
const USDC = new Asset('USDC', Keypair.random().publicKey())
const xlm = (amount) => BigInt(Math.round(amount * 1e7))
/** An account as Horizon hands it over. */
const ledgerAccount = ({ held = '10000.0000000', lines = [], ...rest } = {}) => ({
  sequence: String(6382963n << 32n), subentry_count: lines.length, num_sponsoring: 0, num_sponsored: 0,
  last_modified_ledger: 6382974, last_modified_time: '2026-12-22T11:22:07Z',
  balances: [...lines, { asset_type: 'native', balance: held, selling_liabilities: '0.0000000' }], ...rest,
})

test('what a wallet can spend leaves out its minimum, its open paydays and what it is selling', () => {
  assert.equal(spendableXlm(walletBalances(ledgerAccount(), XLM)), 9999)
  assert.equal(spendableXlm(walletBalances(ledgerAccount({ held: '19599.9999200', num_sponsoring: 16 }), XLM)), 19590.99992, 'eight open paydays hold 8 XLM')
  assert.equal(spendableXlm(walletBalances(ledgerAccount({ num_sponsored: 2 }), XLM)), 10000, 'somebody else holds the minimum for it')
  const line = { asset_type: 'credit_alphanum4', asset_code: 'USDC', asset_issuer: USDC.getIssuer(), balance: '50.0000000', selling_liabilities: '20.0000000' }
  const trusted = walletBalances(ledgerAccount({ lines: [line] }), USDC)
  assert.deepEqual([trusted.asset, trusted.trusted, spendableXlm(trusted)], [30, true, 9998.5])
  assert.equal(walletBalances(ledgerAccount(), USDC).trusted, false)
  assert.equal(spendableXlm(walletBalances(ledgerAccount({ held: '0.9000000' }), XLM)), 0, 'never less than nothing')
})

test('a wallet that is one stroop short is short', () => {
  const balances = walletBalances(ledgerAccount({ held: '1000.0000000' }), XLM)
  // 999 to spend, less 4 XLM held for four paydays and their fees of 100 stroops each.
  const most = xlm(995) - 400n
  assert.deepEqual(payrollCover(balances, { total: most, paydays: 4, native: true }), { covered: true, short: null, spare: 0n, reserves: xlm(4), freeXlmCovers: false })
  const over = payrollCover(balances, { total: most + 1n, paydays: 4, native: true })
  assert.deepEqual([over.covered, over.short], [false, { units: 1n, of: 'xlm' }])
})

test('free test money is only offered where it settles the matter', () => {
  const cover = (held, total) => payrollCover(walletBalances(ledgerAccount({ held }), XLM), { total: xlm(total), paydays: 1, native: true })
  assert.equal(cover('180.0000000', 1200).freeXlmCovers, true)
  assert.equal(cover('9000.0000000', 25000).freeXlmCovers, false, 'one helping is not enough')
  assert.equal(cover('10000.0000000', 10000).freeXlmCovers, false, 'a wallet holding 10,000 gets no more')
  assert.equal(cover('9000.0000000', 300).freeXlmCovers, false, 'nothing is missing')
  const usdc = payrollCover(walletBalances(ledgerAccount(), USDC), { total: xlm(5), paydays: 1, native: false })
  assert.deepEqual([usdc.short, usdc.freeXlmCovers], [{ units: xlm(5), of: 'asset' }, false], 'test XLM is no answer to missing USDC')
  assert.equal(isRunningLow(walletBalances(ledgerAccount({ held: '40.0000000' }), XLM)), true)
  assert.equal(isRunningLow(walletBalances(ledgerAccount({ held: '400.0000000' }), XLM)), false)
})

test('a wallet’s age is read from the ledger it was opened in', () => {
  const balances = walletBalances(ledgerAccount(), XLM), changed = Date.parse('2026-12-22T11:22:07Z')
  assert.equal(balances.openedAt, changed - 55_000, 'eleven ledgers of five seconds')
  assert.equal(mayBeBehind(balances, changed + 60_000), true)
  assert.equal(mayBeBehind(balances, changed + 31 * 60_000), false)
  assert.equal(mayBeBehind(walletBalances(ledgerAccount({ last_modified_time: null }), XLM), changed), false, 'too old for Horizon to say')
  assert.equal(mayBeBehind(null), false)
})

test('a refusal in the wallet is told apart from one by Stellar', () => {
  for (const message of ['The user rejected this request.', 'You declined the request in Varial. Nothing was submitted.', 'Signing was cancelled. Nothing was submitted.']) assert.equal(wasDeclined(new Error(message)), true, message)
  assert.equal(wasDeclined(Object.assign(new Error('The transaction was rejected.'), { response: { status: 400 } })), false)
  assert.equal(wasDeclined(new Error('Varial did not respond. Unlock the extension and try again.')), false)
})

test('a request that got no answer is explained, whichever browser it was in', () => {
  const said = "Couldn't reach Stellar Testnet. Check your connection and retry."
  for (const message of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.', 'Network Error']) {
    assert.equal(friendlyError(new TypeError(message)), said, message)
    assert.equal(friendlyError(new Error(message)), said, message)
  }
  assert.equal(friendlyError(new Error('Load failed payroll 12')), 'Load failed payroll 12', 'nothing else is taken for one')
})

const seen = { account: {}, wallet: {} }
globalThis.__sweldoNewWallet = { sign: null, account: () => seen.account, wallet: () => seen.wallet }
const vite = await createServer({
  configFile: false, mode: 'test', logLevel: 'error', envDir: '/nonexistent',
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  plugins: [{
    name: 'new-wallet-test-doubles', enforce: 'pre',
    resolveId(source, importer) {
      if (importer?.endsWith('/src/lib/stellar.ts') && source === './wallets') return '\0new-wallet-signer'
      if (importer?.endsWith('/src/features/account/useFreeMoney.tsx') && source === '../../state/account') return '\0new-wallet-account'
      if (importer?.endsWith('/src/features/account/AccountSetupPrompts.tsx') && source === '../../state/account') return '\0new-wallet-account'
      if (importer?.endsWith('/src/features/account/useFreeMoney.tsx') && source === '../../state/wallet') return '\0new-wallet-wallet'
    },
    load(id) {
      if (id === '\0new-wallet-signer') return 'export const signXdr = (...args) => globalThis.__sweldoNewWallet.sign(...args)'
      if (id === '\0new-wallet-account') return 'export const useAccount = () => globalThis.__sweldoNewWallet.account()'
      if (id === '\0new-wallet-wallet') return 'export const useWallet = () => globalThis.__sweldoNewWallet.wallet()'
    },
  }],
})
const realFetch = globalThis.fetch
const { createBatchSchedule, fundWithFriendbot, getBalances, server } = await vite.ssrLoadModule('/src/lib/stellar.ts')
const { awaitingApproval } = await vite.ssrLoadModule('/src/ui/payment-run.ts')
const { useFreeMoney } = await vite.ssrLoadModule('/src/features/account/useFreeMoney.tsx')
// Only now: Node cleans up as soon as the tests above are done, even in the middle of loading.
after(async () => { delete globalThis.__sweldoNewWallet; globalThis.fetch = realFetch; await vite.close() })

const missing = () => Object.assign(new Error('Not found'), { response: { status: 404 } })
const payroll = (employer, amountPerPayout) => ({
  employer: employer.publicKey(), recipients: [{ employee: Keypair.random().publicKey(), amountPerPayout }],
  payouts: 4, firstUnlock: new Date(Date.now() + 864e5), intervalSeconds: 604800, asset: XLM,
})

test('nobody is asked to approve a payroll their wallet can’t pay for', async () => {
  const employer = Keypair.random()
  const { sequence: _, ...held } = ledgerAccount({ held: '1000.0000000' })
  server.loadAccount = async () => Object.assign(new Account(employer.publicKey(), '7'), held)
  server.submitTransaction = async (transaction) => ({ hash: transaction.hash().toString('hex'), result_xdr: 'not what it should be' })
  let asked = 0
  globalThis.__sweldoNewWallet.sign = async (xdr) => {
    asked += 1
    const transaction = TransactionBuilder.fromXDR(xdr, Networks.TESTNET)
    transaction.sign(employer)
    return transaction.toXDR()
  }
  // 995 XLM less 400 stroops is the most this wallet can lock into four paydays.
  await assert.rejects(createBatchSchedule(payroll(employer, '248.7500000')), (error) => error.name === new NotEnoughFunds().name && /doesn’t hold enough/.test(error.message))
  assert.equal(asked, 0)
  const locked = await createBatchSchedule(payroll(employer, '248.7499900'))
  assert.equal(asked, 1)
  assert.equal(locked.balanceIds.length, 4, 'a locked payroll stays locked, however Stellar’s answer reads')
})

test('a new wallet has no balances, which is not the same as a lookup that failed', async () => {
  server.loadAccount = async () => { throw missing() }
  assert.equal(await getBalances('G', XLM), null)
  server.loadAccount = async () => { throw new TypeError('Failed to fetch') }
  await assert.rejects(getBalances('G', XLM), TypeError)
})

/** Friendbot and the ledger behind it. `shows` is how many looks it takes for the money to appear. */
function friendbot({ holds = null, answer, shows = 0 }) {
  let given = false, looks = 0
  const calls = { friendbot: 0 }
  globalThis.fetch = async (url) => {
    assert.match(String(url), /^https:\/\/friendbot\.stellar\.org\/\?addr=G/)
    calls.friendbot += 1
    const reply = answer()
    given = reply.gives ?? false
    if (reply.lost) throw new TypeError('Failed to fetch')
    return new Response(reply.body ?? '{}', { status: reply.status ?? 200 })
  }
  server.loadAccount = async () => {
    if (given) looks += 1
    const total = (holds ?? 0) + (given && looks > shows ? 10000 : 0)
    if (holds === null && total === 0) throw missing()
    return ledgerAccount({ held: `${total}.0000000` })
  }
  return calls
}
/** Runs `work` without really waiting between its looks at the ledger. */
async function hurried(work) {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    let settled = false
    const done = work().finally(() => { settled = true })
    done.catch(() => {})
    while (!settled) { await new Promise((resolve) => setImmediate(resolve)); mock.timers.tick(1000) }
    return await done
  } finally { mock.timers.reset() }
}
const address = Keypair.random().publicKey()

test('free test money is there once the ledger shows it, not when Friendbot says so', async () => {
  const calls = friendbot({ answer: () => ({ gives: true }), shows: 3 })
  await hurried(() => fundWithFriendbot(address))
  assert.equal((await getBalances(address, XLM)).xlm, 10000)
  assert.equal(calls.friendbot, 1, 'asked once')
  friendbot({ holds: 180, answer: () => ({ gives: true }) })
  await hurried(() => fundWithFriendbot(address))
  assert.equal((await getBalances(address, XLM)).xlm, 10180, 'a wallet with less than 10,000 gets another 10,000')
})

test('a lost answer doesn’t matter if the money arrived, and is said plainly if it didn’t', async () => {
  friendbot({ answer: () => ({ gives: true, lost: true }) })
  await hurried(() => fundWithFriendbot(address))
  friendbot({ answer: () => ({ lost: true }) })
  await assert.rejects(hurried(() => fundWithFriendbot(address)), /service is busy/)
  friendbot({ answer: () => ({ status: 503, body: 'busy' }) })
  await assert.rejects(hurried(() => fundWithFriendbot(address)), /service is busy/)
  friendbot({ answer: () => ({ gives: true }), shows: 99 })
  await assert.rejects(hurried(() => fundWithFriendbot(address)), /isn’t showing yet/)
})

test('a wallet that already holds 10,000 is simply ready', async () => {
  friendbot({ holds: 12000, answer: () => ({ status: 400, body: '{"detail":"account already funded to starting balance"}' }) })
  await hurried(() => fundWithFriendbot(address))
})

test('Varial’s message about funds is explained to those who may see it', () => {
  const now = Date.now(), next = 'Next: Stellar locks it.', on = { late: false, lost: false }
  const young = { xlm: 10000, asset: 10000, reservedXlm: 1, openedAt: now - 60_000 }, old = { ...young, openedAt: now - 864e5 }
  assert.match(awaitingApproval(next, on, 'freighter-extension', young), /“Insufficient funds”, press Got it, then Confirm/)
  assert.equal(awaitingApproval(next, on, 'freighter-extension', old), next)
  assert.equal(awaitingApproval(next, on, 'freighter-mobile', young), next, 'the phone app doesn’t show it')
  assert.match(awaitingApproval(next, { late: true, lost: false }, 'freighter-extension', old), /toolbar\. If Varial says/)
  assert.doesNotMatch(awaitingApproval(next, { late: true, lost: false }, 'xbull', young), /Varial/)
  for (const kind of ['freighter-extension', 'freighter-mobile', 'xbull']) assert.match(awaitingApproval(next, { late: true, lost: true }, kind, old), /Nothing has moved\.$/)
})

test('free money is offered to a new or nearly empty wallet, and to nobody else', () => {
  const Offer = (props) => { const money = useFreeMoney(props); return money && createElement('div', null, money.detail, money.button) }
  const show = (account, props = { low: true }, wallet = {}) => {
    seen.account = { needsFunding: false, balances: null, funding: false, error: null, fund: () => assert.fail('Rendering must not ask for money'), ...account }
    seen.wallet = { sheetOpen: false, offersMoney: false, ...wallet }
    return renderToStaticMarkup(createElement(Offer, props))
  }
  const holding = (held) => ({ balances: walletBalances(ledgerAccount({ held }), XLM) })
  assert.match(show({ needsFunding: true }), /Your wallet is empty\. Test money is free, and has no real value\..*Get free money/)
  assert.match(show({ needsFunding: true }, { why: 'It needs a little to claim with.' }), /needs a little to claim with.*Get free money/)
  assert.match(show({ needsFunding: true, funding: true }), /role="status">Adding your test money\..*<button[^>]*disabled/, 'and once is enough')
  assert.match(show(holding('40.0000000')), /running low\. It has 39 XLM left to spend\..*Get free money/)
  assert.doesNotMatch(show(holding('40.0000000'), {}), /Get free money/, 'a worker with 40 XLM can claim')
  assert.doesNotMatch(show(holding('5000.0000000')), /Get free money/)
  const needs = claimXlm(true)
  assert.match(show(holding('1.5000199'), { needs }), /Your wallet needs a little more XLM for this\. It’s free\..*Get free money/, 'one stroop short of holding its pay')
  assert.doesNotMatch(show(holding('1.5000200'), { needs }), /Get free money/)
  assert.doesNotMatch(show({}), /Get free money/, 'nothing is known yet')
  assert.doesNotMatch(show({ needsFunding: true }, { low: true }, { sheetOpen: true, offersMoney: true }), /Get free money/, 'the connect sheet is already asking')
  assert.match(show({ needsFunding: true, error: 'The free practice money service is busy. Wait a moment and try again.' }), /role="alert".*service is busy/)
})
