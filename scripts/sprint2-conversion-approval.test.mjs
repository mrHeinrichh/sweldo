import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { ConversionProblem } from '../src/lib/claim-convert.ts'
import { approveConversion } from '../src/lib/conversion-approval.ts'
import { SubmissionExpired, SubmissionUncertain } from '../src/lib/submission.ts'
import { walletError } from '../src/lib/wallets/signing.ts'
import { CANCELLED, howItWent, secondsLeft } from '../src/features/conversion/words.ts'
import { wasDeclined } from '../src/state/errors.ts'
import { AMOUNT, BALANCE_ID, BOTH, EMPLOYER, ledger, PAIR, payday, refusal, wallet, WORKER } from './fixtures/sprint2-conversion.mjs'

// From the press of "Claim and convert" to Stellar's answer: the wallet is asked once, what it says too late is never
// sent, and an answer that got lost is looked up instead of being called a failure.

const keys = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 1))
const ON_TESTNET = { address: WORKER, network: 'TESTNET', networkPassphrase: Networks.TESTNET }
const signed = (xdr) => { const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET); tx.sign(keys); return tx.toXDR() }
const quote = (lasts = 60_000) => ({
  address: WORKER, balanceId: BALANCE_ID, source: PAIR.source, destination: PAIR.destination, sendAmount: AMOUNT,
  expectedAmount: '1400.0000000', minimumAmount: '1386', path: [], missingTrustlines: [], expiresAt: Date.now() + lasts,
})
const lost = () => new TypeError('Failed to fetch')
const no = (...operations) => Object.assign(new Error('Transaction submission failed.'), { response: { status: 400, data: { extras: { result_codes: { transaction: 'tx_failed', operations } } } } })
const RECEIVED = [{ type: 'claim_claimable_balance' }, { type: 'path_payment_strict_send', amount: '1399.5000000' }]

/** Stellar and a wallet for one conversion. `sends` and `looks` answer one call each, in order, and the last one goes on. */
function stand({ sends = [{ hash: 'in' }], looks = [refusal(404)], operations = RECEIVED, account = ON_TESTNET, sign = signed, payout = payday({ opens: Math.floor(Date.now() / 1000) * 1000 - 60_000 }) } = {}) {
  const seen = { asked: [], sent: [], looked: [], phases: [], account: 0 }
  const next = async (list, index) => { const value = list[Math.min(index, list.length - 1)]; if (value instanceof Error) throw value; return value }
  const server = {
    ...ledger({ payout, account: wallet({ lines: BOTH }) }), fetchBaseFee: async () => 100,
    submitTransaction: (tx) => { seen.sent.push(tx.hash().toString('hex')); return next(sends, seen.sent.length - 1) },
    transactions: () => ({ transaction: (hash) => ({ call: () => { seen.looked.push(hash); return next(looks, seen.looked.length - 1) } }) }),
    operations: () => ({ forTransaction: () => ({ call: async () => { if (operations instanceof Error) throw operations; return { records: operations } } }) }),
  }
  const connected = {
    account: async () => { seen.account += 1; return account },
    sign: async (xdr, address) => { seen.asked.push({ xdr, address }); return sign(xdr) },
  }
  let clock = Date.now()
  const sending = { now: () => clock, wait: async () => { clock += 60_000 } }
  return { seen, run: (more = {}) => approveConversion(connected, server, more.quote ?? quote(), { onProgress: (phase) => seen.phases.push(phase), sending, ...more }) }
}
const turn = () => new Promise((done) => { setTimeout(done, 5) })

test('one approval, sent once, and the receipt says what really came out', async () => {
  const { seen, run } = stand(), receipt = await run()
  assert.deepEqual(seen.phases, ['preparing', 'approval', 'submitting', 'receipt'])
  assert.deepEqual([seen.asked.length, seen.asked[0].address, seen.sent.length, seen.looked.length], [1, WORKER, 1, 0])
  const asked = TransactionBuilder.fromXDR(seen.asked[0].xdr, Networks.TESTNET)
  assert.deepEqual(asked.operations.map(({ type }) => type), ['claimClaimableBalance', 'pathPaymentStrictSend'])
  assert.deepEqual(receipt, { hash: asked.hash().toString('hex'), balanceId: BALANCE_ID, sentAmount: AMOUNT, receivedAmount: '1399.5000000', minimumAmount: '1386' })
})

test('a receipt Horizon hasn’t listed yet still counts, without an amount made up for it', async () => {
  const receipts = await Promise.all([refusal(404), []].map((operations) => stand({ operations }).run()))
  assert.deepEqual(receipts.map(({ receivedAmount, minimumAmount }) => [receivedAmount, minimumAmount]), [[null, '1386'], [null, '1386']])
})

test('another account or network is noticed before the wallet is asked for anything', async () => {
  for (const account of [{ ...ON_TESTNET, address: EMPLOYER }, { address: WORKER, network: 'PUBLIC', networkPassphrase: Networks.PUBLIC }]) {
    const { seen, run } = stand({ account }); await assert.rejects(run())
    assert.deepEqual([seen.asked, seen.sent], [[], []])
  }
})

test('a wallet that can’t say which account it’s on is only opened to sign', async () => {
  const { seen, run } = stand({ account: null }); await run()
  assert.deepEqual([seen.account, seen.asked.length, seen.sent.length], [1, 1, 1])
})

test('a payday that has gone, or a rate that ran out, is noticed before the wallet is asked', async () => {
  const gone = stand({ payout: refusal(404) }), over = stand()
  await assert.rejects(gone.run(), (error) => error instanceof ConversionProblem && error.why.is === 'gone')
  await assert.rejects(over.run({ quote: quote(-1) }), (error) => error instanceof ConversionProblem && error.why.is === 'expired')
  assert.deepEqual([gone.seen.asked, over.seen.asked], [[], []])
})

test('cancelled while it’s being made ready: the wallet never hears of it', async () => {
  const { seen, run } = stand(), stop = new AbortController(), running = run({ signal: stop.signal })
  stop.abort(); await assert.rejects(running, { name: 'AbortError' })
  assert.deepEqual([seen.phases, seen.asked, seen.sent], [['preparing'], [], []])
})

test('cancelled while the wallet has it: over at once, and a yes that comes afterwards is never sent', async () => {
  let yes; const { seen, run } = stand({ sign: (xdr) => new Promise((done) => { yes = () => done(signed(xdr)) }) }), stop = new AbortController()
  const running = run({ signal: stop.signal }); while (!yes) await turn()
  stop.abort(); await assert.rejects(running, { name: 'AbortError' })
  yes(); await turn(); assert.deepEqual([seen.sent, seen.phases.at(-1)], [[], 'approval'])
})

test('a yes and a cancel in the same instant: if the cancel was first, nothing is sent', async () => {
  for (let ticks = 0; ticks < 12; ticks += 1) {
    const stop = new AbortController(); let yes; const { run } = stand({ sign: (xdr) => new Promise((done) => { yes = () => done(signed(xdr)) }) })
    const running = run({ signal: stop.signal, onProgress: (phase) => { if (phase === 'submitting') assert.equal(stop.signal.aborted, false, `sent after a cancel ${ticks} ticks later`) } }).catch((error) => error)
    while (!yes) await turn()
    yes(); for (let i = 0; i < ticks; i += 1) await null
    stop.abort(); const end = await running; assert.ok(end.hash || end.name === 'AbortError', end.message)
  }
})

test('once it’s on its way, cancelling changes nothing', async () => {
  const stop = new AbortController(), { seen, run } = stand()
  const receipt = await run({ signal: stop.signal, onProgress: (phase) => { if (phase === 'submitting') stop.abort() } })
  assert.deepEqual([seen.sent, receipt.receivedAmount], [[receipt.hash], '1399.5000000'])
})

test('nobody waits for the wallet longer than the rate lasts, and a yes after that is never sent', async () => {
  let yes; const { seen, run } = stand({ sign: (xdr) => new Promise((done) => { yes = () => done(signed(xdr)) }) })
  await assert.rejects(run({ quote: quote(1200) }), (error) => error instanceof ConversionProblem && error.why.is === 'expired')
  yes(); await turn(); assert.deepEqual(seen.sent, [])
})

test('a no in the wallet, or something else signed in its place, sends nothing', async () => {
  const refused = stand({ sign: () => { throw new Error('You declined it in Varial. Nothing was sent.') } }); await assert.rejects(refused.run(), wasDeclined)
  const other = stand({ sign: (xdr) => {
    const { sequence } = TransactionBuilder.fromXDR(xdr, Networks.TESTNET)
    const tx = new TransactionBuilder(Object.assign(wallet(), { sequence }), { fee: '100', networkPassphrase: Networks.TESTNET }).addOperation(Operation.claimClaimableBalance({ balanceId: BALANCE_ID })).setTimeout(60).build(); tx.sign(keys); return tx.toXDR()
  } })
  await assert.rejects(other.run(), /did not match the reviewed payout/)
  assert.deepEqual([refused.seen.sent, other.seen.sent], [[], []])
})

test('Stellar’s own no is final, and isn’t asked for again', async () => {
  const { seen, run } = stand({ sends: [no('op_success', 'op_under_dest_min')] })
  await assert.rejects(run(), (error) => howItWent(error, 'submitting').text === 'The rate moved more than 1% while you approved it. Nothing was claimed.')
  assert.deepEqual([seen.sent.length, seen.looked.length], [1, 0])
})

test('an answer that got lost is looked up by its hash: it may well be in', async () => {
  const { seen, run } = stand({ sends: [lost()], looks: [{ successful: true, hash: 'in' }] }), receipt = await run()
  assert.deepEqual(seen.phases, ['preparing', 'approval', 'submitting', 'checking', 'receipt'])
  assert.deepEqual([seen.asked.length, seen.sent.length, seen.looked], [1, 1, [receipt.hash]])
  assert.equal(receipt.receivedAmount, '1399.5000000')
})

test('one that never got there says nothing was claimed; one nobody can check says to look first', async () => {
  const never = stand({ sends: [lost()] }); await assert.rejects(never.run(), SubmissionExpired)
  assert.deepEqual(new Set(never.seen.sent).size, 1, 'the same one is sent again, never a second')
  const unknown = stand({ sends: [lost()], looks: [lost()] }); await assert.rejects(unknown.run(), (error) => error instanceof SubmissionUncertain && error.transactionHash === unknown.seen.sent[0])
  assert.deepEqual(howItWent(new SubmissionExpired(), 'checking'), { declined: false, text: 'Stellar didn’t take it in time. Nothing was claimed.' })
})

test('a wallet that was closed instead of answered said no', () => {
  for (const silence of [{ code: -1, message: 'no elements in sequence' }, new Error('no elements in sequence'), {}, undefined]) {
    const error = walletError(silence)
    assert.ok(wasDeclined(error) && !/sequence|undefined/.test(error.message), error.message)
    assert.deepEqual(howItWent(error, 'approval'), { declined: true, text: 'You didn’t approve it, so nothing was claimed.' })
  }
  const own = new Error('xBull is locked.'); assert.equal(walletError(own), own); assert.equal(walletError({ message: 'xBull is locked.' }).message, 'xBull is locked.')
})

test('a no says so plainly, and passes on why Varial may have advised it', () => {
  const tip = ' Varial may say there isn’t enough money.'
  assert.deepEqual(howItWent(new Error('You declined it in Varial.'), 'approval', tip), { declined: true, text: `You didn’t approve it, so nothing was claimed.${tip}` })
  assert.equal(howItWent(no('op_under_dest_min'), 'submitting', tip).text.includes(tip), false, 'only for a no')
  assert.deepEqual(CANCELLED, { declined: true, text: 'You cancelled it, so nothing was claimed.' })
})

test('what a rate has left is never more than it started with, and never less than nothing', () => {
  assert.deepEqual([59_001, 59_000, 1, 0, -5000, 61_500].map((left) => secondsLeft(1_000_000 + left, 1_000_000)), [60, 59, 1, 0, 0, 60])
})

// The page while it's under way.

/** No wallet is installed here, and nothing in these tests opens one. */
const WALLETS = "export { walletName } from '/src/lib/wallets/names.ts'; export const varialIsHere = () => false, isMobileBrowser = () => false, openFreighter = () => {}"
const vite = await createServer({
  configFile: false, mode: 'test', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  plugins: [{
    name: 'no-wallets', enforce: 'pre',
    resolveId: (source, importer) => (importer?.includes('/src/') && source.endsWith('/lib/wallets') ? '\0no-wallets' : undefined),
    load: (id) => (id === '\0no-wallets' ? WALLETS : undefined),
  }],
})
const { ConversionRun } = await vite.ssrLoadModule('/src/features/conversion/ConversionRun.tsx')
// Only now: Node cleans up as soon as the tests above are done, even in the middle of loading.
after(() => vite.close())

function page(phase, { kind = 'freighter-extension', left = 41_000, ...more } = {}) {
  const now = Date.now(), html = renderToStaticMarkup(createElement(ConversionRun, {
    phase, kind, now, quote: { ...quote(), expiresAt: now + left }, balances: null,
    onCancel: () => assert.fail('Drawing must not cancel'), onClose: () => assert.fail('Drawing must not close'), ...more,
  }))
  const text = (part) => (part ?? '').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ').trim()
  const foot = html.includes('conversion-foot') ? html.slice(html.indexOf('conversion-foot')) : ''
  return {
    title: text(html.match(/<h2[^>]*>(.*?)<\/h2>/)?.[1]), lead: text(html.match(/<p class="conversion-lead">(.*?)<\/p>/)?.[1]), all: text(html),
    guide: html.match(/class="guide\b[^>]*>.*?is-(window|phone)/)?.[1] ?? null, strip: /class="run-strip"/.test(html), close: /aria-label="Close"/.test(html),
    detail: text(foot.match(/<p class="conversion-detail"[^>]*>(.*?)<\/p>/)?.[1]) || null, rate: text(foot.match(/<p class="conversion-rate">(.*?)<\/p>/)?.[1]) || null,
    buttons: [...foot.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(([, inside]) => text(inside)),
  }
}

test('while the wallet has it: what it does, where to say yes, how long there is for it, and a way out', () => {
  const { title, lead, guide, strip, close, detail, rate, buttons } = page('approval')
  assert.deepEqual({ title, lead, guide, strip, close, detail, rate, buttons }, {
    title: 'Approve it in Varial.', lead: 'This turns your 25 USDC into about 1,400 PHPT.', guide: 'window', strip: false, close: true,
    detail: 'Nothing moves until you say yes.', rate: 'This rate lasts 41 seconds.', buttons: ['Cancel'],
  })
  assert.equal(page('approval', { left: 900 }).rate, 'This rate lasts 1 second.')
})

test('xBull isn’t drawn, so the strip shows how far it is, and nothing says it’s Varial', () => {
  const { title, guide, strip, detail, buttons, all } = page('approval', { kind: 'xbull' })
  assert.deepEqual({ title, guide, strip, detail, buttons }, { title: 'Approve it in xBull.', guide: null, strip: true, detail: 'Nothing moves until you say yes.', buttons: ['Cancel'] })
  assert.doesNotMatch(all, /Varial/)
})

test('on a phone the pictures are the app’s, and “Open Varial” is there when it’s on this phone', () => {
  const here = page('approval', { kind: 'freighter-mobile', onOpen: () => {} }), elsewhere = page('approval', { kind: 'freighter-mobile' })
  assert.deepEqual([here.guide, here.buttons], ['phone', ['Open Varial', 'Cancel']])
  assert.deepEqual([elsewhere.guide, elsewhere.buttons], ['phone', ['Cancel']])
})

test('once it’s sent there’s nothing left to press, and nothing to run out', () => {
  for (const [phase, title] of [['submitting', 'It’s on its way to you.'], ['receipt', 'It’s on its way to you.'], ['checking', 'Checking if it went in.']]) {
    const { close, buttons, rate, strip, all, ...now } = page(phase)
    assert.deepEqual([now.title, close, buttons, rate, strip], [title, false, [], null, true])
    assert.match(all, /Keep this page open\./)
  }
})
