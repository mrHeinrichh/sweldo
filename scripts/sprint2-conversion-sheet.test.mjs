import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { Networks } from '@stellar/stellar-sdk'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { ConversionProblem } from '../src/lib/claim-convert.ts'
import { conversionReadiness } from '../src/lib/conversion-readiness.ts'
import { CHECKS, checkLine, firstInTheWay, howItWent } from '../src/features/conversion/words.ts'
import { AMOUNT, BOTH, NOW, PAIR, payday, refusal, wallet, WORKER } from './fixtures/sprint2-conversion.mjs'

// What the "Claim as PHPT" sheet says about the four checks, and the one button under them: never one that can't work.

const server = await createServer({
  configFile: false,
  mode: 'test', logLevel: 'error',
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
})
after(() => server.close())
const { ConversionReview } = await server.ssrLoadModule('/src/features/conversion/ConversionReview.tsx')

const VARIAL = { wallet: 'Varial', saysNetwork: true, address: WORKER, amount: AMOUNT }
const XBULL = { ...VARIAL, wallet: 'xBull', saysNetwork: false }
const END = WORKER.slice(-4)

/** Everything answered, and all of it fine. A test changes the one thing it's about. */
const facts = (change = {}) => ({
  wallet: { is: { address: WORKER, network: 'TESTNET', networkPassphrase: Networks.TESTNET } },
  payout: { is: payday() }, ledgerTime: { is: NOW - 3000 }, account: { is: wallet() },
  route: { is: { receives: '1400.0000000', path: [], at: NOW } },
  ...change,
})
const read = (known, now = NOW) => conversionReadiness(known, { address: WORKER, amount: AMOUNT, pair: PAIR, now })
const ELSEWHERE = { is: { address: WORKER, network: 'PUBLIC', networkPassphrase: Networks.PUBLIC } }
const NOBODY = { failed: new ConversionProblem({ is: 'no-route' }, '') }
const GONE = { failed: new ConversionProblem({ is: 'gone' }, '') }
const POOR = { is: wallet({ spendable: '0.2' }) }

const said = (readiness, about = VARIAL) => CHECKS.map((id) => { const { what, value } = checkLine(id, readiness.checks[id], readiness.receives, about); return value ? `${what}: ${value}` : what })

function render({ now = NOW, known = facts(), before = null, count = 1, ...props } = {}) {
  const readiness = read(known, now), front = readiness.state === 'checking' && before ? before : known
  const html = renderToStaticMarkup(createElement(ConversionReview, {
    readiness, shown: read(front, now), quote: read(front, 0).quote, count, now, about: VARIAL, pair: PAIR, money: { coming: false, error: null }, outcome: null,
    onAgain: () => assert.fail('Drawing must not look again'), onRemedy: () => assert.fail('Drawing must not press anything'), onConvert: () => assert.fail('Drawing must not sign'), ...props,
  }))
  const text = (part) => (part ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  const foot = html.slice(html.indexOf('conversion-foot'))
  return {
    html, all: text(html),
    line: text(html.match(/<button[^>]*checks-line[^>]*>(.*?)<\/button>/)?.[1]),
    open: /checks-line[^>]*aria-expanded="true"/.test(html),
    holes: [...html.matchAll(/<li class="is-\w+"><span class="checks-mark"><[^>]*sw-punch is-(\w+)/g)].map(([, state]) => state),
    quote: /quote-paper/.test(html),
    warning: text(foot.match(/class="trouble [^>]*>(.*?)<\/span><\/span><\/span>/)?.[1]) || null,
    detail: text(foot.match(/<p class="conversion-detail"[^>]*>(.*?)<\/p>/)?.[1]) || null,
    button: text(foot.match(/<button[^>]*>(.*?)<\/button>/)?.[1]),
    works: !/<button[^>]*(disabled|aria-busy="true")/.test(foot),
    /** The small round one beside the line. */
    round: /aria-label="Check the ledger again"/.test(html),
  }
}

test('what is fine says what was found, and what isn’t known yet says nothing', () => {
  assert.deepEqual(said(read(facts())), ['Your wallet: Varial, on Test Net', 'Your payday: 25 USDC, unlocked', 'Your XLM: Enough for this', 'The rate: 1 USDC is 56 PHPT'])
  assert.deepEqual(said(read({})), ['Your wallet', 'Your payday', 'Your XLM', 'The rate'])
  assert.deepEqual(said(read({ wallet: facts().wallet, route: facts().route })), ['Your wallet: Varial, on Test Net', 'Your payday', 'Your XLM', 'The rate: 1 USDC is 56 PHPT'])
})

test('xBull can’t say which network it’s on, so nothing is claimed about that', () => {
  assert.equal(said(read(facts()), XBULL)[0], 'Your wallet: xBull, connected')
  assert.doesNotMatch(render({ about: XBULL }).all, /Test Net/)
})

const as = (id, why) => ({ ...read(facts()), state: 'attention', checks: { ...read(facts()).checks, [id]: { state: 'attention', why, message: '' } } })
for (const [id, why, line, title, text, remedy, whole] of [
  ['wallet', { is: 'network' }, 'Your wallet: Not on Test Net', 'Varial isn’t on Test Net.', /goes on by itself/, 'switch', 'Not ready yet.'],
  ['wallet', { is: 'account' }, 'Your wallet: On another account', 'Varial is on another account.', new RegExp(`ends in ${END}\\.`), 'look', 'Not ready yet.'],
  ['wallet', { is: 'unread' }, 'Your wallet: No answer', 'Varial didn’t answer.', new RegExp(`unlock it, and choose the account that ends in ${END}\\.`), 'look', 'Not ready yet.'],
  ['payday', { is: 'locked', opensIn: 603_000 }, 'Your payday: Still locked', 'This payday is still locked.', /opens in 10m 03s\./, 'look', 'Not ready yet.'],
  ['payday', { is: 'locked', opensIn: null }, 'Your payday: Still locked', 'This payday is still locked.', /hasn’t opened it yet/, 'look', 'Not ready yet.'],
  ['payday', { is: 'gone' }, 'Your payday: Not there anymore', 'This payday isn’t there anymore.', /claimed already, or your employer cancelled it/, 'leave', 'Can’t be converted.'],
  ['payday', { is: 'not-yours' }, 'Your payday: Not yours', 'This payday isn’t yours to claim.', /another wallet/, 'leave', 'Can’t be converted.'],
  ['assets', { is: 'empty' }, 'Your XLM: None yet', 'Your wallet is empty.', /It’s free\./, 'money', 'Not ready yet.'],
  ['assets', { is: 'xlm', short: 8_000_400n, freeXlmCovers: true }, 'Your XLM: 0.81 short', 'Your wallet needs 0.81 more XLM for this.', /It’s free/, 'money', 'Not ready yet.'],
  ['assets', { is: 'xlm', short: 123_456_789_012n, freeXlmCovers: false }, 'Your XLM: 12,346 short', 'Your wallet needs 12,346 more XLM for this.', /^Add it/, 'look', 'Not ready yet.'],
  ['assets', { is: 'unauthorized', asset: 'PHPT' }, 'Room for PHPT: Blocked', 'Your wallet isn’t allowed to hold PHPT.', /still claim it as USDC/, 'leave', 'Not ready yet.'],
  ['assets', { is: 'unauthorized', asset: 'USDC' }, 'Room for USDC: Blocked', 'Your wallet isn’t allowed to hold USDC.', /stays where it is/, 'leave', 'Not ready yet.'],
  ['assets', { is: 'full', asset: 'USDC' }, 'Room for USDC: Full', 'Your wallet has no room for more USDC.', /Raise its limit/, 'look', 'Not ready yet.'],
  ['assets', { is: 'unsupported' }, 'Your XLM: Can’t be converted', 'This payday can’t be turned into PHPT.', /as it is/, 'leave', 'Can’t be converted.'],
  ['rate', { is: 'no-route' }, 'The rate: Nobody is trading', 'Nobody is trading PHPT.', /claim it as USDC/, 'look', 'Not ready yet.'],
  ['rate', { is: 'too-small' }, 'The rate: Too small', 'This payday is too small to convert.', /still claim it as USDC/, 'leave', 'Can’t be converted.'],
  ['rate', { is: 'expired' }, 'The rate: Ran out', 'The rate ran out.', /new one/, 'rate', 'The rate ran out.'],
  ['rate', { is: 'unread' }, 'The rate: No answer', 'Stellar didn’t answer.', /Check your internet/, 'look', 'Not ready yet.'],
]) {
  test(`${line}: says “${title}”, and what to do about it`, () => {
    const readiness = as(id, why)
    assert.equal(said(readiness)[CHECKS.indexOf(id)], line)
    const words = firstInTheWay(readiness, VARIAL)
    assert.deepEqual([words.title, words.remedy, words.said], [title, remedy, whole])
    assert.match(words.text, text)
  })
}

test('of several things, what can’t be put right comes first, then the order of the list, and an old rate last', () => {
  const first = (known, now) => firstInTheWay(read(facts(known), now), VARIAL)?.why ?? null
  assert.equal(first({}), null)
  assert.equal(first({ wallet: ELSEWHERE, payout: GONE, account: POOR, route: NOBODY }), 'gone')
  assert.equal(first({ wallet: ELSEWHERE, account: POOR, route: NOBODY }), 'network')
  assert.equal(first({ account: POOR, route: NOBODY }), 'xlm')
  assert.equal(first({ account: POOR }, NOW + 60_000), 'xlm')
  assert.equal(first({}, NOW + 60_000), 'expired')
})

const horizon = (transaction, ...operations) => ({ response: { status: 400, data: { extras: { result_codes: { transaction, operations } } } } })
test('a try that didn’t go through says what happened, and that nothing was claimed', () => {
  const went = (error, phase = 'submitting') => { const { declined, text } = howItWent(error, phase); assert.equal(declined, false); return text }
  for (const [error, what] of [
    [horizon('tx_failed', 'op_success', 'op_success', 'op_under_dest_min'), 'The rate moved more than 1% while you approved it.'],
    [horizon('tx_failed', 'op_too_few_offers'), 'Nobody was left to trade with.'],
    [horizon('tx_failed', 'op_low_reserve'), 'Your wallet needs more XLM for this.'],
    [horizon('tx_insufficient_balance'), 'Your wallet needs more XLM for this.'],
    [horizon('tx_failed', 'op_line_full'), 'Your wallet couldn’t take it in.'],
    [horizon('tx_failed', 'op_cannot_claim'), 'Stellar says this payday isn’t open to you yet.'],
    [horizon('tx_too_late'), 'The rate ran out while you were approving.'],
    [horizon('tx_bad_seq'), 'Your wallet sent something else at the same time.'],
    [horizon('tx_failed', 'op_success', 'op_malformed'), 'Stellar turned it down (tx_failed, op_malformed).'],
  ]) assert.equal(went(error), `${what} Nothing was claimed.`)
  assert.equal(went(new ConversionProblem({ is: 'expired' }, 'Your quote expired while signing.'), 'approval'), 'The rate ran out while you were approving. Nothing was claimed.')
  assert.equal(went(new Error('Varial could not sign the transaction.'), 'approval'), 'Varial could not sign the transaction.')
  // Somebody else may have claimed or cancelled it, so this one doesn't say that.
  assert.equal(went(horizon('tx_failed', 'op_does_not_exist')), 'This payday isn’t there anymore.')
})

test('before the wallet is asked, whatever stopped it is left to the checks that follow', () => {
  for (const error of [new ConversionProblem({ is: 'gone' }, 'This payout is no longer available.'), new Error('The wallet or payout changed. Refresh the quote.'), new TypeError('Failed to fetch'), refusal(404)]) {
    assert.deepEqual(howItWent(error, 'preparing'), { declined: false, text: 'We couldn’t start it. Nothing was claimed.' })
  }
})

test('saying no in the wallet, or closing it, is a choice and not a failure', () => {
  for (const words of ['The user rejected this request.', 'User declined access', 'Signing was cancelled. Nothing was submitted.']) {
    assert.deepEqual(howItWent(new Error(words), 'approval'), { declined: true, text: 'You didn’t approve it, so nothing was claimed.' })
  }
})

test('ready: the strip folds up, and what they get takes its place', () => {
  const sheet = render()
  assert.deepEqual([sheet.line, sheet.open, sheet.holes, sheet.quote], ['Ready to convert.', false, ['punched', 'punched', 'punched', 'punched'], true])
  assert.match(sheet.all, /You get about 1,400 PHPT At least 1,386 PHPT New in your wallet USDC and PHPT This rate lasts 60 seconds/)
  assert.deepEqual([sheet.button, sheet.works, sheet.warning, sheet.detail, sheet.round], ['Claim and convert', true, null, null, true])
})

test('a wallet that holds both already gets nothing new, and one that lacks PHPT is told so', () => {
  assert.doesNotMatch(render({ known: facts({ account: { is: wallet({ lines: BOTH }) } }) }).all, /New in your wallet/)
  assert.match(render({ known: facts({ account: { is: wallet({ lines: [BOTH[0]] }) } }) }).all, /New in your wallet PHPT /)
})

test('the page’s clock ticks once a second, and a quote never seems to last longer than it does', () => {
  assert.match(render({ now: NOW - 900 }).all, /lasts 60 seconds/)
  assert.match(render({ now: NOW + 1 }).all, /lasts 60 seconds/)
  assert.match(render({ now: NOW + 59_999 }).all, /lasts 1 second /)
})

test('while it’s checking there is nothing to approve, and each answer shows as it comes', () => {
  const nothing = render({ known: {} })
  assert.deepEqual([nothing.line, nothing.open, nothing.holes], ['Checking your pay.', true, ['working', 'working', 'working', 'working']])
  assert.deepEqual([nothing.button, nothing.works, nothing.quote, nothing.warning], ['Checking', false, false, null])
  const some = render({ known: facts({ account: undefined }) })
  assert.deepEqual([some.holes, some.works, some.quote], [['punched', 'punched', 'working', 'punched'], false, false])
})

for (const [name, known, button, round, extra] of [
  ['another network', { wallet: ELSEWHERE }, 'Show me how', true, { warning: 'Varial isn’t on Test Net. Sweldo uses free test money. Switch it, and this goes on by itself.' }],
  ['too little XLM', { account: POOR }, 'Get free money', true, { detail: 'Your wallet needs 0.81 more XLM for this. It’s free, and has no real value.' }],
  ['nobody trading', { route: NOBODY }, 'Check again', false, { warning: 'Nobody is trading PHPT. Try again in a while, or claim it as USDC.' }],
  ['a payday that is gone', { payout: GONE }, 'Back to my pay', true, { warning: 'This payday isn’t there anymore. It was claimed already, or your employer cancelled it.' }],
]) {
  test(`${name}: the strip opens on it, and the one button does something about it`, () => {
    const sheet = render({ known: facts(known) })
    assert.deepEqual([sheet.open, sheet.quote, sheet.button, sheet.works, sheet.round], [true, false, button, true, round])
    assert.deepEqual([sheet.warning, sheet.detail], [extra.warning ?? null, extra.detail ?? null])
    assert.equal(sheet.holes.filter((hole) => hole === 'locked').length, 1)
    assert.doesNotMatch(sheet.html, /Claim and convert/)
  })
}

test('a rate that ran out leaves the numbers where they are, and the button gets a new one', () => {
  const sheet = render({ now: NOW + 60_000 })
  assert.deepEqual([sheet.line, sheet.open, sheet.quote, sheet.button, sheet.works, sheet.round], ['The rate ran out.', false, true, 'Get a new rate', true, false])
  assert.match(sheet.all, /You get about 1,400 PHPT.*This rate Ran out/)
  assert.deepEqual([sheet.warning, sheet.detail], [null, null])
})

test('looking again keeps what was found in front, and nothing can be pressed meanwhile', () => {
  const ready = render({ known: {}, before: facts(), count: 2 })
  assert.deepEqual([ready.line, ready.open, ready.quote, ready.button, ready.works], ['Checking again.', false, true, 'Checking', false])
  assert.match(ready.all, /Your payday 25 USDC, unlocked , being checked/)
  const stuck = render({ known: {}, before: facts({ route: NOBODY }), count: 2 })
  assert.deepEqual([stuck.open, stuck.button, stuck.works], [true, 'Check again', false])
  assert.match(stuck.warning, /^Nobody is trading PHPT\./)
})

test('test money says when it comes, and only an answer about it takes the place of the offer', () => {
  const coming = render({ known: facts({ account: POOR }), money: { coming: true, error: null } })
  assert.deepEqual([coming.line, coming.detail, coming.button, coming.works], ['Adding your test money.', 'It takes about 5 seconds.', 'Get free money', false])
  assert.doesNotMatch(coming.html, /checks-line is-short/)
  const busy = { coming: false, error: 'The free practice money service is busy.' }
  assert.equal(render({ known: facts({ account: POOR }), money: busy }).warning, busy.error)
  assert.equal(render({ money: busy }).warning, null)
})

test('how the last try went is under the quote: a choice in plain words, a failure as a warning, and what is in the way before both', () => {
  const no = { declined: true, text: 'You didn’t approve it, so nothing was claimed.' }, failed = { declined: false, text: 'Nobody was left to trade with. Nothing was claimed.' }
  assert.deepEqual([render({ outcome: no }).detail, render({ outcome: no }).warning], [no.text, null])
  assert.deepEqual([render({ outcome: failed }).detail, render({ outcome: failed }).warning], [null, failed.text])
  assert.match(render({ outcome: failed, known: facts({ route: NOBODY }) }).warning, /^Nobody is trading PHPT\./)
})
