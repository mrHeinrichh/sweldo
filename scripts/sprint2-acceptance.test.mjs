import test, { after, afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { Asset } from '@stellar/stellar-sdk'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { browser, keys, signer, testnet } from './fixtures/sprint2-testnet.mjs'
import { reconcileFile, report } from './sprint2-reconcile.mjs'

// The ten acceptance tests Sprint 2 promised: five for the activity log, five for what is checked before anybody signs.
// docs/sprint-2-acceptance-tests.md sets each one beside its line in the scope of work.
//
// Each goes the whole way through the app's own modules, from what Horizon answers over the web to the file people save
// or the words in front of them. Stellar, the wallet and the browser are stand-ins, so no money moves and no user is
// counted. None of the ten existed before Week 3, and the tests of the parts are apart from these.

const vite = await createServer({
  configFile: false, mode: 'test', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  plugins: [{
    name: 'stand-in-wallet', enforce: 'pre',
    resolveId: (source, importer) => (importer?.includes('/src/lib/') && source === './wallets' ? '\0stand-in-wallet' : undefined),
    load: (id) => (id === '\0stand-in-wallet' ? 'export const quietAccount = () => globalThis.connected.account(); export const signXdr = (...request) => globalThis.connected.sign(...request)' : undefined),
  }],
})
const load = (path) => vite.ssrLoadModule(path)
const stellar = await load('/src/lib/stellar.ts')
const { claimAndConvert } = await load('/src/lib/claim-convert-wallet.ts')
const { allAnswered, conversionReadiness, readConversion } = await load('/src/lib/conversion-readiness.ts')
const { payrollCover, payrollNeeds } = await load('/src/lib/wallet-funds.ts')
const { summarize } = await load('/src/lib/activity/summary.ts')
const { ConversionReview } = await load('/src/features/conversion/ConversionReview.tsx')
const { FundingBreakdown } = await load('/src/features/payroll/FundingBreakdown.tsx')

const EMPLOYER = keys(11), WORKER = keys(12)
const PAIR = { source: new Asset('USDC', keys(13).publicKey()), destination: new Asset('PHPT', keys(14).publicKey()) }
const XLM = Asset.native()
const units = (amount) => BigInt(Math.round(amount * 1e7))
const RATE = {
  source_asset_type: 'credit_alphanum4', source_asset_code: 'USDC', source_asset_issuer: PAIR.source.issuer,
  destination_asset_type: 'credit_alphanum4', destination_asset_code: 'PHPT', destination_asset_issuer: PAIR.destination.issuer, destination_amount: '1425.0000000', path: [],
}

let net, page, employer, worker, tabs = 0
const real = { fetch: globalThis.fetch, window: globalThis.window, document: globalThis.document }
beforeEach(() => {
  net = testnet()
  page = browser()
  employer = signer(EMPLOYER)
  worker = signer(WORKER)
  net.holds(employer.address, { spendable: units(100), lines: [{ asset: PAIR.source, balance: units(1000) }] })
  net.holds(worker.address, { spendable: units(100) })
  net.paths = [RATE]
  Object.assign(globalThis, { fetch: net.fetch, document: page.document })
})
afterEach(() => {
  Object.assign(globalThis, real)
  assert.ifError(net.trouble)
})
after(() => vite.close())

/** Opens Sweldo's activity log in a tab of its own, or again after a reload. */
async function tab() {
  globalThis.window = page.tab()
  const { activityLog: log, useActivityExport } = await load(`/src/state/activity.ts?tab=${tabs += 1}`)
  let file
  renderToStaticMarkup(createElement(() => { file = useActivityExport(); return null }))
  return { log, file, types: () => log.state().events.map(({ type }) => type), hashes: () => log.state().events.flatMap(({ transactionHash }) => transactionHash ?? []) }
}
/** "Download as CSV", until it's done: the file it saved, or null. */
async function download({ file }) {
  const before = page.saved.length, asked = net.asked.length
  file.save()
  for (let quiet = 0, last = asked; quiet < 20; quiet += 1) {
    await new Promise((done) => { setImmediate(done) })
    if (net.asked.length !== last) { last = net.asked.length; quiet = 0 }
  }
  return page.saved.length > before ? page.saved.at(-1) : null
}

// What the app does when somebody presses its buttons, and what it tells the log about it.
const HOUR = 3_600_000
const using = (wallet, work) => { globalThis.connected = wallet; return work() }
const connect = ({ log }, wallet) => log.walletConnected(wallet.kind)
const lock = (wallet, { asset = PAIR.source, each = '100', payouts = 3, firstUnlock = new Date(Date.now() - HOUR) } = {}) => using(wallet, () => stellar.createBatchSchedule({
  employer: wallet.address, recipients: [{ employee: WORKER.publicKey(), amountPerPayout: each }], payouts, firstUnlock, intervalSeconds: 60, asset,
}))
const claim = (wallet, balanceId) => using(wallet, () => stellar.claimBalance(wallet.address, balanceId))
const locked = async (tab, wallet, terms) => {
  const payroll = await lock(wallet, terms)
  await tab.log.transactionSubmitted('schedule_funding_confirmed', payroll.hash, wallet.kind)
  return payroll
}
const claimed = async (tab, wallet, balanceId) => {
  const { hash } = await claim(wallet, balanceId)
  await tab.log.transactionSubmitted('worker_claim_confirmed', hash, wallet.kind)
  return hash
}

// Consent, capture, deduplication and export.

test('1. Consent: a whole trip before anybody agrees leaves nothing behind, and nothing of it is added later', async () => {
  const visit = await tab()
  const trip = async () => {
    connect(visit, employer)
    const { balanceIds } = await locked(visit, employer)
    await claimed(visit, worker, balanceIds[0])
  }
  await trip()
  assert.equal(page.kept(), '', 'no record, no session and no consent')
  assert.equal(net.transactions.size, 2, 'the payroll and the claim went through')
  assert.deepEqual(net.asked.filter((path) => path.startsWith('GET /transactions/')), [], 'Stellar isn’t asked about them')

  visit.log.optIn()
  assert.deepEqual(visit.log.state().events, [])
  connect(visit, employer)
  visit.log.optOut()
  await trip()
  assert.deepEqual(visit.types(), ['wallet_connected'], 'what was recorded stays, and nothing is added')
  assert.equal(page.localStorage.getItem('sweldo-activity-consent-v1'), null)
})

test('2. Capture: with consent, a connection, a payroll and a claim are one record each, at the time their ledger closed', async () => {
  const visit = await tab()
  visit.log.optIn()
  connect(visit, employer)
  const payroll = await locked(visit, employer)
  const plain = await claimed(visit, worker, payroll.balanceIds[0])
  const { quote } = await look(payroll.balanceIds[1])
  const { hash: converted } = await using(worker, () => claimAndConvert(stellar.server, quote))
  await visit.log.transactionSubmitted('worker_claim_confirmed', converted, worker.kind)

  const [connection, ...payments] = visit.log.state().events
  assert.deepEqual([connection.type, connection.transactionHash], ['wallet_connected', undefined])
  assert.deepEqual(payments.map(({ type, transactionHash }) => [type, transactionHash]), [
    ['schedule_funding_confirmed', payroll.hash], ['worker_claim_confirmed', plain], ['worker_claim_confirmed', converted],
  ])
  for (const { time, transactionHash } of payments) assert.equal(Date.parse(time), Date.parse(net.transactions.get(transactionHash).created_at))
  assert.deepEqual(summarize(visit.log.state().events), { payrolls: 1, claims: 2, connections: 1, sessions: 1 })
  assert.doesNotMatch(page.written.join('\n'), /G[A-Z2-7]{55}|"\d+(\.\d+)?"/, 'no wallet address and no amount is ever kept, not even while a payment is being checked')
})

test('3. Capture: a no, a failed payment, a cancellation and a payment Stellar doesn’t list are never counted', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const visit = await tab()
  visit.log.optIn()

  employer.refuses = true
  await assert.rejects(locked(visit, employer), /declined/)
  employer.refuses = false
  assert.equal(net.transactions.size, 0, 'a no sends nothing')

  const { balanceIds } = await lock(employer, { firstUnlock: new Date(Date.now() + HOUR) })
  net.refuses = { transaction: 'tx_failed', operations: ['op_cannot_claim'] }
  await assert.rejects(claimed(visit, worker, balanceIds[0]))
  net.refuses = null
  assert.deepEqual(visit.log.state(), { ...visit.log.state(), events: [], pending: [] }, 'neither reaches the log')

  // Stellar lists the failed claim, and an employer’s cancellation is the same operation as a claim.
  const failed = [...net.transactions.keys()].at(-1)
  const { hash: cancelled } = await using(employer, () => stellar.cancelBalances(employer.address, balanceIds))
  for (const hash of [failed, cancelled]) await visit.log.transactionSubmitted('worker_claim_confirmed', hash, worker.kind)
  assert.deepEqual(visit.log.state().events, [], 'and neither passes for a claim when it does')

  void visit.log.transactionSubmitted('worker_claim_confirmed', 'f'.repeat(64), worker.kind)
  assert.equal(visit.log.state().pending.length, 1)
  assert.deepEqual(summarize(visit.log.state().events), { payrolls: 0, claims: 0, connections: 0, sessions: 0 }, 'waiting isn’t counted')
  assert.equal(await download(visit), null, 'and there is nothing to export')
})

test('4. Deduplication: the same payments reported again, in another tab or after a reload, stay one record and one line each', async () => {
  const visit = await tab()
  visit.log.optIn()
  const { hash, balanceIds } = await locked(visit, employer)
  const claimHash = await claimed(visit, worker, balanceIds[0])
  const records = visit.log.state().events

  for (const again of [visit, await tab(), await tab()]) {
    await again.log.transactionSubmitted('schedule_funding_confirmed', hash, employer.kind)
    await again.log.transactionSubmitted('worker_claim_confirmed', claimHash.toUpperCase(), worker.kind)
    await again.log.transactionSubmitted('worker_claim_confirmed', hash, worker.kind)
    await again.log.resume()
    assert.deepEqual(again.log.state().events, records)
  }
  // A copy put into the browser's storage by hand, under a new ID.
  const kept = JSON.parse(page.localStorage.getItem('sweldo-activity-log-v1'))
  page.localStorage.setItem('sweldo-activity-log-v1', JSON.stringify({ ...kept, events: [...kept.events, { ...kept.events[1], eventId: crypto.randomUUID() }] }))
  assert.deepEqual(visit.log.state().events, records)

  const { text } = await download(visit)
  assert.deepEqual([hash, claimHash].map((payment) => text.split(payment).length - 1), [1, 1])
  assert.equal(text.trimEnd().split('\r\n').length, 1 + 2)
})

test('5. Export: the file holds what Stellar confirms that day and nothing else, and the checking command agrees with it', async () => {
  const visit = await tab()
  visit.log.optIn()
  connect(visit, employer)
  const { hash, balanceIds } = await locked(visit, employer)
  const kept = await claimed(visit, worker, balanceIds[0]), lost = await claimed(visit, worker, balanceIds[1])
  net.forget(lost)
  // The time of a record, changed by hand.
  page.localStorage.setItem('sweldo-activity-log-v1', page.localStorage.getItem('sweldo-activity-log-v1').replaceAll(/"time":"\d{4}/g, '"time":"2025'))

  net.down = true
  assert.equal(await download(visit), null, 'nothing is saved on trust')
  net.down = false

  const { name, text } = await download(visit)
  assert.match(name, /^sweldo-activity-\d{4}-\d{2}-\d{2}\.csv$/)
  const [header, ...lines] = text.trimEnd().split('\r\n').map((line) => line.split(','))
  assert.deepEqual(header, ['time_utc', 'event_type', 'confirmed_by', 'transaction_hash', 'wallet', 'network', 'session_id', 'event_id', 'schema_version'])
  assert.deepEqual(lines.map((cells) => cells.slice(1, 4)), [['wallet_connected', 'wallet', ''], ['schedule_funding_confirmed', 'horizon', hash], ['worker_claim_confirmed', 'horizon', kept]])

  const { horizonReader } = await load('/src/lib/payroll-ledger.ts')
  const checked = await reconcileFile(text, horizonReader())
  assert.deepEqual(checked.problems, [null, null, null])
  assert.match(report(checked), /Payrolls locked {5}1\nClaims {14}1\nWallet connections {2}1\nSessions {12}1\n\nAll 2 payments match Stellar Testnet\. None is repeated\./)
})

// What is checked before anybody signs.

/** The employer's breakdown, from what Horizon says the wallet holds, and what comes of pressing the button anyway. */
async function breakdown({ asset = PAIR.source, each = '100', payouts = 3 } = {}) {
  const payroll = { total: BigInt(payouts) * units(Number(each)), paydays: payouts, native: asset.isNative() }
  const balances = await stellar.getBalances(employer.address, asset)
  const html = renderToStaticMarkup(createElement(FundingBreakdown, {
    funds: payrollNeeds(balances, payroll), cover: payrollCover(balances, payroll), asset: asset.getCode(), checkedAt: Date.now(), checking: false, unanswered: false, onRefresh: () => {},
  }))
  const signed = await lock(employer, { asset, each, payouts }).then(() => true, (error) => error.message)
  return {
    said: words(html.match(/<button[^>]*class="funds-line[^>]*>(.*?)<\/button>/)[1]),
    lines: [...html.matchAll(/<dt>(.+?)<\/dt><dd>(.+?)<\/dd>/g)].map(([, what, amount]) => `${what}: ${words(amount)}`),
    holes: [...html.matchAll(/sw-punch is-(\w+)/g)].map(([, state]) => state), signed, asked: employer.asked.length,
  }
}
const words = (html) => html.replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim()
const NOT_COVERED = 'This wallet doesn’t hold enough for this payroll.'

/** Everything the worker's sheet asks Stellar and the wallet, and what it says about it `later` milliseconds on. */
async function look(balanceId, { later = 0 } = {}) {
  const { amount } = net.balances.get(balanceId)
  const facts = await using(worker, () => new Promise((done) => {
    readConversion(stellar.server, { address: worker.address, balanceId, amount, opensAt: null, pair: PAIR, wallet: worker.account }, (known) => { if (allAnswered(known)) done(known) })
  }))
  const at = 'is' in facts.route ? facts.route.is.at : Date.now(), about = { address: worker.address, amount, pair: PAIR }
  const readiness = conversionReadiness(facts, { ...about, now: at + later }), { quote } = conversionReadiness(facts, { ...about, now: 0 })
  const html = renderToStaticMarkup(createElement(ConversionReview, {
    readiness, shown: readiness, quote, count: 1, now: at + later, about: { wallet: 'Varial', saysNetwork: true, address: worker.address, amount }, pair: PAIR,
    money: { coming: false, error: null }, outcome: null, onAgain: () => {}, onRemedy: () => {}, onConvert: () => assert.fail('Drawing must not sign'),
  }))
  const foot = html.slice(html.indexOf('conversion-foot'))
  return {
    quote: readiness.quote ?? quote, state: readiness.state,
    said: words(html.match(/<button[^>]*class="checks-line[^>]*>(.*?)<\/button>/)[1]),
    checks: Object.fromEntries([...html.matchAll(/<li class="is-(\w+)">.*?<p><span>(.*?)<\/span><span class="checks-value">(.*?)<\/span>/g)].map(([, state, what, value]) => [words(what), `${state}: ${words(value)}`])),
    // Only while it's unfolded.
    offer: words(html.match(/class="sw-collapse open [^>]*><div><div class="quote .*?class="quote-answer">(.*?)<\/p>/)?.[1] ?? '') || null,
    why: words(foot.slice(0, foot.indexOf('<button'))), button: words(foot.match(/<button[^>]*>(.*?)<\/button>/)[1]),
  }
}
const openPayday = async () => (await lock(signer(EMPLOYER), { each: '25', payouts: 1 })).balanceIds[0]

test('6. Sufficient funds: the breakdown and the checklist both say so, and only then can it be signed', async () => {
  assert.deepEqual(await breakdown(), {
    said: 'Your wallet covers it, with 700 USDC to spare.', holes: ['punched', 'punched'],
    lines: ['Payroll: 300 USDC', 'You can spend: 1,000 USDC', 'Left over: 700 USDC', 'Reserves and fees: 3.00003 XLM', 'You can spend: 100 XLM', 'Left over: 96.99997 XLM'],
    signed: true, asked: 1,
  })
  const inXlm = await breakdown({ asset: XLM, each: '20' })
  assert.deepEqual([inXlm.said, inXlm.holes, inXlm.signed, inXlm.asked], ['Your wallet covers it, with 36 XLM to spare.', ['punched'], true, 2])

  const { quote, ...sheet } = await look(await openPayday())
  assert.deepEqual([sheet.state, sheet.said, sheet.offer, sheet.button], ['ready', 'Ready to convert.', 'You get about 1,425 PHPT', 'Claim and convert'])
  assert.deepEqual(sheet.checks, { 'Your wallet': 'ready: Varial, on Test Net', 'Your payday': 'ready: 25 USDC, unlocked', 'Your XLM': 'ready: Enough for this', 'The rate': 'ready: 1 USDC is 57 PHPT' })
  await using(worker, () => claimAndConvert(stellar.server, quote))
  assert.equal(worker.asked.length, 1)
})

test('7. Insufficient payout asset: one stroop of USDC short is said to the stroop, apart from the XLM, and nothing is signed', async () => {
  net.holds(employer.address, { spendable: units(100), lines: [{ asset: PAIR.source, balance: units(300) - 1n }] })
  assert.deepEqual(await breakdown(), {
    said: 'Short by 0.0000001 USDC.', holes: ['locked', 'punched'],
    lines: ['Payroll: 300 USDC', 'You can spend: 299.9999999 USDC', 'Short: 0.0000001 USDC', 'Reserves and fees: 3.00003 XLM', 'You can spend: 100 XLM', 'Left over: 96.99997 XLM'],
    signed: NOT_COVERED, asked: 0,
  })
  net.holds(employer.address, { spendable: units(100), lines: [{ asset: PAIR.source, balance: units(300) }] })
  const { said, signed, asked } = await breakdown()
  assert.deepEqual([said, signed, asked], ['Your wallet covers it, with 0 USDC to spare.', true, 1], 'exactly enough is enough')
})

test('8. Insufficient XLM: one stroop short, once open paydays are counted, stops the payroll and the conversion before signing', async () => {
  const lines = [{ asset: PAIR.source, balance: units(1000) }]
  net.holds(employer.address, { spendable: units(3.00003) - 1n, lines, sponsoring: 8 })
  const short = await breakdown()
  assert.deepEqual([short.said, short.holes, short.signed, short.asked], ['Short by 0.0000001 XLM. More test XLM is free, and has no real value.', ['punched', 'locked'], NOT_COVERED, 0])
  net.holds(employer.address, { spendable: units(3.00003), lines, sponsoring: 8 })
  const enough = await breakdown()
  assert.deepEqual([enough.holes, enough.signed, enough.asked], [['punched', 'punched'], true, 1])

  // Two assets to start holding, the claim and the conversion: 1 XLM kept, and four fees.
  net.holds(employer.address, { spendable: units(100), lines })
  const payday = await openPayday()
  net.holds(worker.address, { spendable: units(1.00004) - 1n })
  const sheet = await look(payday)
  assert.deepEqual([sheet.state, sheet.offer, sheet.button], ['attention', null, 'Get free money'])
  assert.deepEqual(sheet.checks, { 'Your wallet': 'ready: Varial, on Test Net', 'Your payday': 'ready: 25 USDC, unlocked', 'Your XLM': 'attention: 0.01 short', 'The rate': 'ready: 1 USDC is 57 PHPT' })
  net.holds(worker.address, { spendable: units(1.00004) })
  assert.equal((await look(payday)).state, 'ready')
  assert.equal(worker.asked.length, 0)
})

test('9. Unavailable route: only the rate is in the way, there is nothing to approve, and the pay stays where it is', async () => {
  const payday = await openPayday()
  // A look-alike from another issuer is no route either.
  for (const paths of [[], [{ ...RATE, destination_asset_issuer: keys(99).publicKey() }]]) {
    net.paths = paths
    const { quote, why, ...sheet } = await look(payday)
    assert.deepEqual([sheet.state, sheet.offer, sheet.button, quote], ['attention', null, 'Check again', null])
    assert.match(why, /Nobody is trading PHPT\..*USDC/, 'it can still be claimed as USDC')
    assert.deepEqual(sheet.checks, { 'Your wallet': 'ready: Varial, on Test Net', 'Your payday': 'ready: 25 USDC, unlocked', 'Your XLM': 'ready: Enough for this', 'The rate': 'attention: Nobody is trading' })
  }
  assert.deepEqual([worker.asked.length, net.balances.get(payday).open], [0, true])
})

test('10. Expired quote: good for a minute to the millisecond, then the way on is a new rate, and signing the old one is refused', async (t) => {
  const payday = await openPayday()
  assert.equal((await look(payday, { later: 59_999 })).state, 'ready')
  const { quote, ...sheet } = await look(payday, { later: 60_000 })
  assert.deepEqual([sheet.state, sheet.said, sheet.offer, sheet.button], ['attention', 'The rate ran out.', 'You get about 1,425 PHPT', 'Get a new rate'])
  assert.equal(sheet.checks['The rate'], 'attention: Ran out')

  t.mock.timers.enable({ apis: ['Date'], now: quote.expiresAt })
  await assert.rejects(using(worker, () => claimAndConvert(stellar.server, quote)), /Your quote expired/)
  assert.deepEqual([worker.asked.length, net.balances.get(payday).open], [0, true])
})
