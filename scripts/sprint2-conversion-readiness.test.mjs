import test from 'node:test'
import assert from 'node:assert/strict'
import { Networks } from '@stellar/stellar-sdk'
import { amountString, buildClaimConversion, currentPayout, quoteClaimConversion } from '../src/lib/claim-convert.ts'
import { conversionReadiness, readConversion } from '../src/lib/conversion-readiness.ts'
import { conversionXlm } from '../src/lib/wallet-funds.ts'
import { requireTestnetAccount } from '../src/lib/wallets/signing.ts'
import { AMOUNT, BALANCE_ID, BOTH, EMPLOYER, holds, ledger, NOW, OPENED, PAIR, path, payday, refusal, wallet, WORKER } from './fixtures/sprint2-conversion.mjs'

// Whether a payday can be converted, one check at a time and with nothing signed: each thing that can stand in the way
// is found, named, and kept apart from what is fine.

const TESTNET = { address: WORKER, network: 'TESTNET', networkPassphrase: Networks.TESTNET }
const request = { address: WORKER, balanceId: BALANCE_ID, amount: AMOUNT, opensAt: OPENED, pair: PAIR, wallet: async () => TESTNET }
const settle = () => new Promise((resolve) => { setTimeout(resolve, 5) })

/** Everything Horizon answers at this moment, and what the four checks make of it. */
async function look({ who = WORKER, seen = { ...TESTNET, address: who }, now = NOW, ...answers } = {}) {
  const heard = []
  const stop = readConversion(ledger(answers), { ...request, address: who, wallet: async () => { if (seen instanceof Error) throw seen; return seen } }, (facts) => heard.push(facts), { attempt: (read) => read(), now: () => NOW })
  await settle()
  stop()
  const facts = heard.at(-1)
  if (facts.route?.is) facts.route = { is: { ...facts.route.is, at: NOW } }
  return { facts, ...conversionReadiness(facts, { address: who, amount: AMOUNT, pair: PAIR, now }) }
}
const states = ({ checks }) => Object.fromEntries(Object.entries(checks).map(([id, { state }]) => [id, state]))
const READY = { wallet: 'ready', payday: 'ready', assets: 'ready', rate: 'ready' }

test('when all four are fine it’s ready, with the quote signing goes by', async () => {
  const { state, checks, quote, facts } = await look({ account: wallet() })
  assert.equal(state, 'ready')
  assert.deepEqual(states({ checks }), READY)
  const { expiresAt, ...numbers } = await quoteClaimConversion(ledger({ account: wallet() }), WORKER, BALANCE_ID, PAIR)
  assert.ok(expiresAt > Date.now())
  assert.deepEqual(quote, { ...numbers, expiresAt: NOW + 60_000 })
  const { operations } = buildClaimConversion(facts.account.is, facts.payout.is, quote, '100', NOW)
  assert.deepEqual(operations.map(({ type }) => type), ['changeTrust', 'changeTrust', 'claimClaimableBalance', 'pathPaymentStrictSend'])
})

const small = { ...payday(), amount: '0.0000001' }
for (const [name, id, change, why] of [
  ['the wallet is on another network', 'wallet', { seen: { address: WORKER, network: 'PUBLIC', networkPassphrase: Networks.PUBLIC } }, { is: 'network' }],
  ['the wallet is on another account', 'wallet', { seen: { ...TESTNET, address: EMPLOYER } }, { is: 'account' }],
  ['the wallet doesn’t answer', 'wallet', { seen: new Error('Varial didn’t answer.') }, { is: 'unread' }],
  ['it was claimed or cancelled', 'payday', { payout: refusal(404) }, { is: 'gone' }],
  ['it’s somebody else’s', 'payday', { payout: payday({ claimants: [] }) }, { is: 'not-yours' }],
  ['it opens in ten minutes', 'payday', { payout: payday({ opens: NOW + 600_000 }) }, { is: 'locked', opensIn: 603_000 }],
  ['Stellar has never heard of the wallet', 'assets', { account: refusal(404) }, { is: 'empty' }],
  ['its issuer hasn’t said yes', 'assets', { account: wallet({ lines: [holds(PAIR.source), holds(PAIR.destination, { is_authorized: false })] }) }, { is: 'unauthorized', asset: 'PHPT' }],
  ['the wallet has no room for the pay', 'assets', { account: wallet({ lines: [holds(PAIR.source, { limit: '24.9999999' })] }) }, { is: 'full', asset: 'USDC' }],
  ['the wallet has no room for what it becomes', 'assets', { account: wallet({ lines: [holds(PAIR.destination, { limit: '1399.9999999' })] }) }, { is: 'full', asset: 'PHPT' }],
  ['the XLM is short', 'assets', { account: wallet({ spendable: '0.2' }) }, { is: 'xlm', short: 8_000_400n, freeXlmCovers: true }],
  ['nobody trades it', 'rate', { paths: [] }, { is: 'no-route' }],
  ['only another issuer’s PHPT is offered', 'rate', { paths: [path({ destination_asset_issuer: EMPLOYER })] }, { is: 'no-route' }],
  ['it’s too little to protect the price of', 'rate', { payout: small, paths: [path({ destination_amount: '0.0000001' })] }, { is: 'too-small' }],
  ['the rate is a minute old', 'rate', { now: NOW + 60_000 }, { is: 'expired' }],
  ['Stellar can’t be reached for the payday', 'payday', { payout: refusal(503) }, { is: 'unread' }],
  ['Stellar can’t be reached for the wallet', 'assets', { account: new TypeError('Failed to fetch') }, { is: 'unread' }],
  ['Stellar can’t be reached for the rate', 'rate', { paths: refusal(429) }, { is: 'unread' }],
]) {
  test(`${name}: the ${id} check says so, and the other three are still ready`, async () => {
    const result = await look(change)
    assert.deepEqual(states(result), { ...READY, [id]: 'attention' })
    assert.deepEqual(result.checks[id].why, why)
    assert.equal(result.state, 'attention')
    assert.equal(result.quote, null)
  })
}

test('payroll an employer locked for someone else isn’t theirs, whether they can still cancel it or not', async () => {
  for (const opens of [NOW + 600_000, OPENED]) {
    const result = await look({ who: EMPLOYER, payout: payday({ opens }) })
    assert.deepEqual(states(result), { ...READY, payday: 'attention' })
    assert.deepEqual(result.checks.payday.why, { is: 'not-yours' })
  }
})

test('several things that stand in the way are all said at once', async () => {
  const { checks } = await look({ seen: { ...TESTNET, address: EMPLOYER }, payout: refusal(404), account: wallet({ spendable: '0' }), paths: [] })
  assert.deepEqual(Object.values(checks).map(({ why }) => why.is), ['account', 'gone', 'xlm', 'no-route'])
})

test('the XLM it takes is counted to the stroop, and is what the transaction then takes', async () => {
  for (const [lines, toAdd] of [[BOTH, 0], [[BOTH[0]], 1], [[], 2]]) {
    const need = conversionXlm(toAdd)
    const enough = await look({ account: wallet({ lines, spendable: amountString(need) }) })
    assert.equal(enough.state, 'ready', `${toAdd} to add`)
    const { checks } = await look({ account: wallet({ lines, spendable: amountString(need - 1n) }) })
    assert.deepEqual(checks.assets.why, { is: 'xlm', short: 1n, freeXlmCovers: true }, `${toAdd} to add, a stroop less`)
    const transaction = buildClaimConversion(enough.facts.account.is, enough.facts.payout.is, enough.quote, '100', NOW)
    assert.equal(need, BigInt(transaction.fee) + BigInt(toAdd) * 5_000_000n)
  }
})

test('what the wallet can’t spend doesn’t count: open paydays it pays for, and XLM it’s selling', async () => {
  const held = { asset_type: 'native', balance: '3.0000000', buying_liabilities: '0.0000000', selling_liabilities: '1.0000000' }
  // 3 XLM, less 1 for itself, 1 for the two entries it sponsors and 1 on offer.
  const { checks } = await look({ account: wallet({ num_sponsoring: 2, balances: [...BOTH, held], subentry_count: 0 }) })
  assert.deepEqual(checks.assets.why, { is: 'xlm', short: 200n, freeXlmCovers: true })
})

test('a rate is good until it’s a minute old, to the millisecond', async () => {
  assert.equal((await look({ now: NOW + 59_999 })).state, 'ready')
  assert.deepEqual((await look({ now: NOW + 60_000 })).checks.rate.why, { is: 'expired' })
})

test('signing’s own rule decides about the wallet', async () => {
  for (const seen of [TESTNET, { address: WORKER, network: 'TESTNET' }, { address: WORKER, network: 'PUBLIC' }, { ...TESTNET, networkPassphrase: Networks.PUBLIC }, { ...TESTNET, address: EMPLOYER }, { ...TESTNET, address: '' }]) {
    let allowed = true
    try { requireTestnetAccount(seen, WORKER) } catch { allowed = false }
    assert.equal((await look({ seen })).checks.wallet.state === 'ready', allowed, JSON.stringify(seen))
  }
})

test('until everything a check needs has answered it’s still checking, and so is the whole', async () => {
  const { facts } = await look()
  const of = (some) => conversionReadiness(some, { address: WORKER, amount: AMOUNT, pair: PAIR, now: NOW })
  const CHECKING = { wallet: 'checking', payday: 'checking', assets: 'checking', rate: 'checking' }
  assert.deepEqual(states(of({})), CHECKING)
  assert.deepEqual(states(of({ wallet: facts.wallet, payout: facts.payout })), { ...CHECKING, wallet: 'ready' })
  // How much PHPT the wallet needs room for is only known with the rate.
  assert.deepEqual(states(of({ ...facts, route: undefined })), { ...READY, assets: 'checking', rate: 'checking' })
  const gone = of({ ...facts, payout: { failed: new Error('Failed to fetch') }, wallet: undefined })
  assert.deepEqual([states(gone), gone.state, gone.quote], [{ ...READY, wallet: 'checking', payday: 'attention' }, 'checking', null])
})

test('everything is asked at once and only once, and each answer is passed on when it comes', async () => {
  let priced
  const server = ledger({ paths: () => new Promise((resolve) => { priced = resolve }) })
  const heard = []
  readConversion(server, request, (facts) => heard.push(Object.keys(facts)), { attempt: (read) => read(), now: () => NOW })
  await settle()
  assert.deepEqual(server.asked.toSorted(), ['account', 'ledgerTime', 'payout', 'route'])
  assert.deepEqual(heard.at(-1).toSorted(), ['account', 'ledgerTime', 'payout', 'wallet'])
  priced([path()])
  await settle()
  assert.equal(heard.length, 5)
  assert.equal(server.asked.length, 4)
})

test('what gets no answer in time is unread, on its own line, and an answer that still comes is used', async () => {
  let priced, facts
  const server = ledger({ paths: () => new Promise((resolve) => { priced = resolve }) })
  readConversion(server, request, (now) => { facts = now }, { attempt: (read) => read(), patience: 20, now: () => NOW })
  const of = () => conversionReadiness(facts, { address: WORKER, amount: AMOUNT, pair: PAIR })
  await new Promise((resolve) => { setTimeout(resolve, 60) })
  assert.deepEqual(of().checks.rate.why, { is: 'unread' })
  assert.deepEqual(states(of()), { ...READY, rate: 'attention' })
  priced([path()])
  await settle()
  assert.equal(of().state, 'ready')
})

test('a payday that opened this moment is looked at again until the ledger has caught up, not called locked', async () => {
  const opens = NOW - 1000
  let closed = NOW - 4000, waits = 0, facts
  const server = ledger({ payout: payday({ opens }), closed: () => closed })
  const wait = async () => { waits += 1; closed += 2000 }
  readConversion(server, { ...request, opensAt: opens }, (now) => { facts = now }, { attempt: (read) => read(), now: () => NOW, wait })
  await settle()
  assert.equal(waits, 2)
  assert.equal(conversionReadiness(facts, { address: WORKER, amount: AMOUNT, pair: PAIR, now: NOW }).checks.payday.state, 'ready')
})

test('one the device’s clock is wrong about is locked, and says for how long by Stellar’s clock', async () => {
  const opens = NOW - 60_000
  let facts
  const server = ledger({ payout: payday({ opens }), closed: opens - 300_000 })
  readConversion(server, { ...request, opensAt: opens }, (now) => { facts = now }, { attempt: (read) => read(), now: () => NOW, wait: () => assert.fail('It isn’t about to open') })
  await settle()
  const { checks } = conversionReadiness(facts, { address: WORKER, amount: AMOUNT, pair: PAIR, now: NOW })
  assert.deepEqual(checks.payday.why, { is: 'locked', opensIn: 300_000 })
})

test('once it’s stopped, nothing more is passed on', async () => {
  const stop = readConversion(ledger(), request, () => assert.fail('It was stopped'), { attempt: (read) => read(), now: () => NOW })
  stop()
  await settle()
})

test('a payday is read back with everything the checks and the transaction need', async () => {
  const { claimants, ...rest } = await currentPayout(ledger(), BALANCE_ID)
  assert.deepEqual(rest, { balance_id: BALANCE_ID, asset: `USDC:${PAIR.source.issuer}`, amount: AMOUNT })
  assert.deepEqual(claimants, payday().claimants)
})
