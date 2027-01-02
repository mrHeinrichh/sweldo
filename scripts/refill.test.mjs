import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { Account, Asset, Horizon, Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { buildRefill, HELPING, MOST_AT_ONCE, NothingToGive, refillFor, refillOffer, RefillNeedsXlm, xlmForRefill } from '../src/lib/refill.ts'
import { walletBalances } from '../src/lib/wallet-funds.ts'
import { SubmissionUncertain } from '../src/lib/submission.ts'
import { added, CANCELLED, whyNot } from '../src/features/account/refill-words.ts'
import { inWords, marketOperations } from './test-market.mjs'

// Whoever has too little test money gets more of it on the website: XLM from Stellar's own service, and the payroll's
// asset from Stellar's own test market. Everything here is built and read, and nothing is sent.

const key = (byte) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, byte)).publicKey()
const ME = key(1), USDC = new Asset('USDC', key(2)), OTHER = new Asset('USDC', key(3)), PHPT = new Asset('PHPT', key(4))
const xlm = (amount) => BigInt(Math.round(amount * 1e7))

/** A wallet as Horizon lists it. Two reserves are its own, and one for each asset it can hold. */
const wallet = (held = '10000.0000000', lines = []) => {
  const base = new Account(ME, '27414600000000000')
  return {
    account_id: ME, sequence: '27414600000000000', subentry_count: lines.length, num_sponsoring: 0, num_sponsored: 0, last_modified_ledger: 6_382_974, last_modified_time: '2027-01-02T02:00:00Z',
    balances: [...lines.map(({ asset, balance = '0.0000000' }) => ({ asset_type: 'credit_alphanum4', asset_code: asset.code, asset_issuer: asset.issuer, balance, selling_liabilities: '0.0000000' })), { asset_type: 'native', balance: held, selling_liabilities: '0.0000000' }],
    accountId: () => base.accountId(), sequenceNumber: () => base.sequenceNumber(), incrementSequenceNumber: () => base.incrementSequenceNumber(),
  }
}
const route = (source_amount, { asset = USDC, amount = '10000.0000000', path = [], source_asset_type = 'native' } = {}) => ({
  source_asset_type, source_amount, destination_asset_type: 'credit_alphanum4', destination_asset_code: asset.code, destination_asset_issuer: asset.issuer, destination_amount: amount, path,
})
/** Stellar's market, answering with these. Remembers what it was asked for. */
const market = (...records) => { const asked = []; return { asked, strictReceivePaths: (from, asset, amount) => { asked.push([from.map(String), String(asset), amount]); return { call: async () => ({ records }) } } } }

test('a wallet gets 10,000 at a time, or as many times that as its payroll is short of', () => {
  assert.deepEqual([undefined, 0n, xlm(1200), HELPING, HELPING + 1n, xlm(24_999), xlm(1_000_000)].map((missing) => Number(refillFor(missing) / 10_000_000n)), [10_000, 10_000, 10_000, 10_000, 20_000, 30_000, 1_000_000])
  assert.equal(MOST_AT_ONCE, xlm(1_000_000))
})

test('the market is asked for exactly that much, and the cheapest answer is taken', async () => {
  const server = market(route('1.4000000'), route('1.0000000', { path: [{ asset_type: 'credit_alphanum4', asset_code: 'PHPT', asset_issuer: PHPT.issuer }] }))
  const offer = await refillOffer(server, USDC, HELPING)
  assert.deepEqual(server.asked, [[['native'], `USDC:${USDC.issuer}`, '10000']])
  assert.deepEqual([offer.amount, offer.asks, offer.most, offer.path.map(String)], ['10000', '1', '1.01', [`PHPT:${PHPT.issuer}`]])
  assert.ok(offer.asset.equals(USDC))
})

test('it’s only taken when it’s next to free, and exactly what was asked for', async () => {
  const none = async (...records) => assert.equal(await refillOffer(market(...records), USDC, HELPING), null)
  await none()
  await none(route('2.0000001'))
  await none(route('1.0000000', { asset: OTHER }))
  await none(route('1.0000000', { asset: PHPT }))
  await none(route('1.0000000', { amount: '9999.9999999' }))
  await none(route('1.0000000', { source_asset_type: 'credit_alphanum4' }))
  assert.equal((await refillOffer(market(route('2.0000000')), USDC, HELPING)).asks, '2', 'two XLM for 10,000 is still next to nothing')
  assert.equal((await refillOffer(market(route('5.0000000', { amount: '30000.0000000' })), USDC, 3n * HELPING)).most, '5.05', 'three times as much may cost three times that')
})

const offerOf = (asks = '1.0000000', units = HELPING) => refillOffer(market(route(asks, { amount: `${units / 10_000_000n}.0000000` })), USDC, units)
const build = async (account, offer = offerOf()) => buildRefill(account, await offer)

test('one approval does all of it: room for the asset, then the asset, paid to the wallet itself', async () => {
  const transaction = TransactionBuilder.fromXDR((await build(wallet())).toXDR(), Networks.TESTNET)
  assert.deepEqual(transaction.operations.map(({ type }) => type), ['changeTrust', 'pathPaymentStrictReceive'])
  const [room, money] = transaction.operations
  assert.ok(room.line.equals(USDC) && money.destAsset.equals(USDC) && money.sendAsset.isNative())
  assert.deepEqual([money.destAmount, money.sendMax, money.destination], ['10000.0000000', '1.0100000', ME])
  assert.deepEqual([transaction.source, transaction.fee], [ME, '200'])
  assert.ok(Number(transaction.timeBounds.maxTime) - Date.now() / 1000 <= 180, 'an approval found later can’t be sent anymore')
})

test('a wallet that can hold it already only gets the money', async () => {
  const transaction = await build(wallet('9000.0000000', [{ asset: USDC }]))
  assert.deepEqual(transaction.operations.map(({ type }) => type), ['pathPaymentStrictReceive'])
  assert.deepEqual((await build(wallet('9000.0000000', [{ asset: OTHER }]))).operations.map(({ type }) => type), ['changeTrust', 'pathPaymentStrictReceive'], 'another issuer’s USDC is another asset')
})

test('nobody is asked to approve it with too little XLM, down to the last stroop', async () => {
  // 1 XLM is the wallet's own minimum. Then the price, 0.5 for the new asset and two fees.
  await build(wallet('2.5100200'))
  await assert.rejects(build(wallet('2.5100199')), (error) => error instanceof RefillNeedsXlm && /Get free XLM first/.test(error.message))
  await build(wallet('2.5100100', [{ asset: USDC }]))
  await assert.rejects(build(wallet('2.5100099', [{ asset: USDC }])), RefillNeedsXlm)
  assert.ok(xlmForRefill(HELPING) >= xlm(2.0200000 + 0.5) - xlm(0.02), 'what the page asks for first is enough for any price it takes')
})

test('what came of it is said in words, and saying no is never a warning', () => {
  const refused = (...operations) => ({ response: { data: { extras: { result_codes: { transaction: 'tx_failed', operations } } } } })
  assert.deepEqual(added('10,000', 'USDC'), { wrong: false, text: 'You got 10,000 USDC.' })
  assert.equal(CANCELLED.wrong, false)
  assert.deepEqual(whyNot(new Error('The user rejected this request.'), ' A tip.'), { wrong: false, text: 'You didn’t approve it, so nothing was added. A tip.' })
  assert.deepEqual(whyNot(refused('op_success', 'op_over_source_max')), { wrong: true, text: 'Somebody else took it first. Try again.' })
  assert.match(whyNot(refused('op_too_few_offers')).text, /took it first/)
  assert.match(whyNot(refused('op_low_reserve', 'op_success')).text, /needs a little more XLM/)
  assert.match(whyNot(new SubmissionUncertain('a'.repeat(64))).text, /can’t tell yet if it went in/)
  assert.match(whyNot(new NothingToGive('USDC')).text, /no free test USDC right now/)
  assert.match(whyNot(new TypeError('Failed to fetch')).text, /Check your connection/)
  for (const error of [refused('op_something_new'), new Error('x')]) assert.equal(whyNot(error).wrong, true)
})

// The two offers it lives on, which the issuers of the test assets put up once.

const standing = (selling, buying, { price = { n: 1, d: 1 }, amount = '1000000000.0000000', id = '77' } = {}) => {
  const written = (asset) => (asset.isNative() ? { asset_type: 'native' } : { asset_type: 'credit_alphanum4', asset_code: asset.code, asset_issuer: asset.issuer })
  return { id, seller: selling.issuer, selling: written(selling), buying: written(buying), price_r: price, amount }
}
const CHEAP = { price: { n: 1, d: 10_000 } }, XLM = Asset.native()

test('the market is opened with one transaction, and what stands already is never put up twice', () => {
  const todo = (offers, phptIssuerHoldsUsdc = true) => {
    const transaction = new TransactionBuilder(new Account(USDC.issuer, '1'), { fee: '100', networkPassphrase: Networks.TESTNET })
    marketOperations({ usdc: USDC, phpt: PHPT }, { offers, phptIssuerHoldsUsdc }).forEach((operation) => transaction.addOperation(operation))
    return TransactionBuilder.fromXDR(transaction.setTimeout(30).build().toXDR(), Networks.TESTNET).operations.map(({ type, source, selling, buying, amount, price, offerId }) =>
      (type === 'changeTrust' ? [type, source] : [type, source, `${selling.code} for ${buying.code}`, amount, price, offerId]))
  }
  const money = (id = '0') => ['manageSellOffer', USDC.issuer, 'USDC for XLM', '1000000000.0000000', '0.0001', id]
  const pesos = (id = '0') => ['manageSellOffer', PHPT.issuer, 'PHPT for USDC', '1000000000.0000000', '1', id]
  assert.deepEqual(todo([], false), [['changeTrust', PHPT.issuer], money(), pesos()], 'the peso issuer has to be able to take dollars')
  assert.deepEqual(todo([standing(USDC, XLM, CHEAP), standing(PHPT, USDC)]), [])
  assert.deepEqual(todo([standing(USDC, XLM, CHEAP)]), [pesos()])
  assert.deepEqual(todo([standing(USDC, XLM, { ...CHEAP, amount: '499999999.0000000' }), standing(PHPT, USDC)]), [money('77')], 'nearly sold out: filled up in place')
  assert.deepEqual(todo([standing(USDC, XLM), standing(PHPT, USDC)]), [money('77')], 'put up at the wrong price: set right')
  assert.deepEqual(todo([{ ...standing(USDC, XLM, CHEAP), seller: key(9) }, standing(PHPT, USDC)]), [money()], 'somebody else’s offer isn’t ours to count on')
})

test('whoever opens the market reads what went wrong, and what to do', async () => {
  const dropped = await new Horizon.Server('http://127.0.0.1:1', { allowHttp: true }).fetchBaseFee().catch((error) => error)
  const answered = (status, data) => Object.assign(new Error('x'), { response: { status, data } })
  for (const error of [dropped, answered(504)]) assert.match(inWords(error), /^Stellar didn’t answer\. Run it again: an offer that stands already is left alone/)
  assert.match(inWords(answered(404)), /run `npm run week1:setup` first/)
  assert.equal(inWords(answered(400, { extras: { result_codes: { transaction: 'tx_bad_auth' } } })), 'Stellar refused it: {"transaction":"tx_bad_auth"}')
  assert.equal(inWords(new Error('ENOENT: no such file')), 'ENOENT: no such file')
})

// The sheet behind "Refill my wallet".

const server = await createServer({
  configFile: false, mode: 'test', logLevel: 'error', envDir: '/nonexistent', optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  plugins: [{
    name: 'refill-test-assets', enforce: 'pre',
    resolveId(source, importer) {
      const name = source.match(/\/state\/([\w-]+)$/)?.[1]
      if (importer?.includes('/src/') && ['account', 'refill', 'config', 'toast', 'wallet'].includes(name)) return `\0refill-${name}`
      if (importer?.includes('/src/') && (source.endsWith('/lib/wallets') || source.endsWith('/lib/stellar'))) return '\0refill-none'
    },
    load(id) {
      if (!id.startsWith('\0refill-')) return
      const asset = ({ code, issuer }) => `{ code: '${code}', issuer: '${issuer}' }`
      return {
        none: 'export const openFreighter = () => {}, preloadWallet = () => {}, varialIsHere = () => false, refillAsset = () => {}',
        config: `export const conversionPair = { destination: ${asset(PHPT)} }, TEST_ASSET = ${asset(USDC)}`, refill: 'export const useRefill = () => ({})',
        account: 'export const useAccount = () => ({})', toast: 'export const useToast = () => () => {}', wallet: 'export const useWallet = () => ({})',
      }[id.slice(8)]
    },
  }],
})
const { TestMoney, RefillRun } = await server.ssrLoadModule('/src/features/account/RefillSheet.tsx')
// Only now: Node cleans up as soon as the tests above are done, even in the middle of loading.
after(() => server.close())
const never = () => assert.fail('Drawing must not press anything')
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim()
function sheet(account, props = {}) {
  const html = renderToStaticMarkup(createElement(TestMoney, {
    balances: account && walletBalances(account, Asset.native()), needsFunding: false, funding: false, unanswered: false, error: null, gives: true, outcome: null,
    onFund: never, onAdd: never, onAgain: never, onClose: never, ...props,
  }))
  const rows = [...html.matchAll(/<li>(.*?)<\/li>/g)].map(([, row]) => row)
  return { lines: rows.map((row) => text(row.match(/<div>(.*?)<\/div>/)[1])), buttons: rows.map((row) => row.match(/aria-label="([^"]*)"/)?.[1] ?? null), html, all: text(html) }
}

test('the sheet says what the wallet can spend of each, what it’s for, and where pesos come from', () => {
  const { lines, buttons, all } = sheet(wallet('9000.0000000', [{ asset: USDC, balance: '12.5000000' }, { asset: PHPT, balance: '1425.0000000' }, { asset: OTHER, balance: '7.0000000' }]))
  assert.deepEqual(lines, ['8,997.5 XLM Every payment’s fee comes out of it.', '12.5 USDC Test dollars, to pay your team with.', '1,425 PHPT Test pesos. You get them on My pay, when you claim USDC as PHPT.'])
  assert.deepEqual(buttons, ['Get 10,000 test XLM', 'Get 10,000 test USDC', null])
  assert.match(all, /It’s free test money\. It has no real value\./)
})

test('there’s a button only for what can be had now, and a word about why not for the rest', () => {
  const now = (account, props) => { const { lines, buttons } = sheet(account, props); return [buttons[0] !== null, buttons[1] !== null, lines[0], lines[1]] }
  assert.deepEqual(now(null, { needsFunding: true }), [true, false, '0 XLM Every payment’s fee comes out of it.', '0 USDC Test dollars, to pay your team with. Get XLM first.'])
  assert.deepEqual(now(wallet('2.5000000')).slice(0, 2), [true, false], 'too little XLM even for that')
  assert.deepEqual(now(wallet('10000.0000000')), [false, true, '9,999 XLM Every payment’s fee comes out of it. It’s full for now.', '0 USDC Test dollars, to pay your team with.'])
  assert.deepEqual(now(wallet('9999.9999900'), { gives: false }), [true, false, '9,999 XLM Every payment’s fee comes out of it.', '0 USDC Test dollars, to pay your team with. There’s none to get right now.'])
  assert.deepEqual(now(null), [false, false, 'XLM Every payment’s fee comes out of it.', 'USDC Test dollars, to pay your team with.'], 'nothing is said about a wallet nobody has looked into yet')
  assert.doesNotMatch(sheet(wallet('2.5000000')).html, /disabled/, 'never a button that can’t be pressed')
})

test('a mishap is a warning with a way on, and everything else is a plain line', () => {
  const says = (props) => { const { html } = sheet(wallet(), props); return [/class="trouble/.test(html), text(html.slice(html.indexOf('refill-says')).replace(/^[^>]*>/, ''))] }
  assert.deepEqual(says({}), [false, ''])
  assert.deepEqual(says({ outcome: added('10,000', 'XLM') }), [false, 'You got 10,000 XLM.'])
  assert.deepEqual(says({ error: 'The service is busy.' }), [true, 'The service is busy.'])
  assert.deepEqual(says({ unanswered: true }), [false, 'Stellar didn’t answer just now. Check again'])
  assert.deepEqual(says({ outcome: whyNot(new NothingToGive('USDC')), error: 'older' }), [true, 'There’s no free test USDC right now. Try again later, or pay in XLM.'], 'the last thing that happened comes first')
})

test('while the wallet is asked, the sheet says what comes in and what it costs, and can be cancelled until it’s sent', async () => {
  const run = (phase, offer) => { const html = renderToStaticMarkup(createElement(RefillRun, { phase, units: 2n * HELPING, offer, kind: 'freighter-extension', balances: null, onCancel: never, onClose: never })); return { all: text(html), cancel: />Cancel</.test(html.slice(html.indexOf('conversion-foot'))) && html.includes('conversion-foot') } }
  const asked = run('approval', await offerOf('2.0000000', 2n * HELPING))
  assert.match(asked.all, /Approve it in Varial\..* This puts 20,000 USDC in your wallet, for about 2 test XLM\./)
  assert.equal(asked.cancel, true)
  const sent = run('submitting', await offerOf('2.0000000', 2n * HELPING))
  assert.match(sent.all, /Your USDC is on its way\./)
  assert.equal(sent.cancel, false)
})
