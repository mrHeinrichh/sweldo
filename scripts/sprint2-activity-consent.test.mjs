import test from 'node:test'
import assert from 'node:assert/strict'
import { isActivityEvent, SAMPLE_EVENT } from '../src/lib/activity/events.ts'
import { checkOnLedger } from '../src/lib/activity/ledger.ts'
import { CONSENT_KEY, createActivityLog, LOG_KEY, SESSION_KEY } from '../src/lib/activity/log.ts'
import { activityReader, LEDGER_CASES, REPLAYED_HASHES, REPLAYED_REPORTS, UNLISTED_HASH } from './fixtures/sprint2-horizon.mjs'

const FUNDING = 'schedule_funding_confirmed'
const CLAIM = 'worker_claim_confirmed'
const [FUNDING_HASH] = REPLAYED_HASHES

function memoryStore() {
  const items = new Map()
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => { items.set(key, value) },
    removeItem: (key) => { items.delete(key) },
  }
}

/** A browser with no activity yet. Pass `options` to replace the ledger, clock or storage. */
function browser(options = {}) {
  const local = memoryStore()
  const session = memoryStore()
  const checked = []
  const check = (type, hash) => { checked.push(hash); return checkOnLedger(type, hash, activityReader) }
  const log = createActivityLog({ local, session, check, wait: async () => {}, ...options })
  return { log, local, session, checked }
}

const deferred = () => {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

test('nothing is captured before consent: no record, no session ID and no Horizon request', async () => {
  const { log, local, session, checked } = browser()
  log.walletConnected('xbull')
  await log.transactionSubmitted(FUNDING, FUNDING_HASH, 'xbull')
  await log.resume()
  assert.equal(log.state().consentedAt, null)
  assert.deepEqual(log.state().events, [])
  assert.equal(local.items.size + session.items.size, 0)
  assert.deepEqual(checked, [])
})

test('turning recording on does not add what happened earlier', async () => {
  const { log } = browser()
  log.walletConnected('xbull')
  assert.equal(log.optIn(), true)
  assert.deepEqual(log.state().events, [])
  log.walletConnected('freighter-extension')
  assert.deepEqual(log.state().events.map((event) => event.wallet), ['varial-extension'])
})

test('events of one browser session share a random ID, and turning recording on again starts a new one', async () => {
  const { log, session } = browser()
  log.optIn()
  log.walletConnected('xbull')
  await log.transactionSubmitted(FUNDING, FUNDING_HASH, 'xbull')
  const [connected, funded] = log.state().events
  assert.equal(connected.sessionId, funded.sessionId)
  log.optOut()
  assert.equal(session.items.has(SESSION_KEY), false)
  log.optIn()
  log.walletConnected('xbull')
  assert.notEqual(log.state().events.at(-1).sessionId, connected.sessionId)
  assert.equal(log.state().events.every(isActivityEvent), true)
})

test('a transaction is pending until the ledger confirms it, then takes the ledger time', async () => {
  const ledger = deferred()
  const { log } = browser({ check: () => ledger.promise })
  log.optIn()
  const done = log.transactionSubmitted(FUNDING, FUNDING_HASH, 'freighter-mobile')
  assert.equal(log.state().events.length, 0)
  assert.equal(log.state().pending.length, 1)
  ledger.resolve({ status: 'confirmed', time: '2026-12-17T04:30:05.000Z' })
  await done
  const [event] = log.state().events
  assert.deepEqual([event.type, event.time, event.wallet, event.network, event.transactionHash], [FUNDING, '2026-12-17T04:30:05.000Z', 'varial-app', 'testnet', FUNDING_HASH])
  assert.equal(log.state().pending.length, 0)
})

test('only confirmed fixtures become events; failed, mismatched and pending ones never do', async () => {
  const { log } = browser()
  log.optIn()
  for (const { type, hash } of LEDGER_CASES) await log.transactionSubmitted(type, hash, 'xbull')
  const confirmed = new Set(LEDGER_CASES.filter((item) => item.expected.status === 'confirmed').map((item) => item.hash))
  assert.deepEqual(new Set(log.state().events.map((event) => event.transactionHash)), confirmed)
  assert.deepEqual(log.state().pending.map((item) => item.transactionHash), [UNLISTED_HASH])
})

test('replayed transactions add no extra event', async () => {
  const { log, checked } = browser()
  log.optIn()
  for (const [type, hash] of REPLAYED_REPORTS) await log.transactionSubmitted(type, hash, 'xbull')
  await Promise.all(REPLAYED_REPORTS.map(([type, hash]) => log.transactionSubmitted(type, hash, 'xbull')))
  assert.deepEqual(log.state().events.map((event) => event.transactionHash), REPLAYED_HASHES)
  assert.deepEqual(checked, REPLAYED_HASHES)
})

test('turning recording off stops capture, even for a transaction still being checked', async () => {
  const ledger = deferred()
  const { log, local } = browser({ check: () => ledger.promise })
  log.optIn()
  log.walletConnected('xbull')
  const done = log.transactionSubmitted(CLAIM, REPLAYED_HASHES[1], 'xbull')
  log.optOut()
  ledger.resolve({ status: 'confirmed', time: '2026-12-17T04:30:05.000Z' })
  await done
  log.walletConnected('xbull')
  assert.equal(local.items.has(CONSENT_KEY), false)
  assert.deepEqual(log.state().events.map((event) => event.type), ['wallet_connected'])
  assert.equal(log.state().pending.length, 0)
})

test('consent withdrawn elsewhere is honoured before a checked transaction is saved', async () => {
  const ledger = deferred()
  const { log, local } = browser({ check: () => ledger.promise })
  log.optIn()
  const done = log.transactionSubmitted(CLAIM, REPLAYED_HASHES[1], 'xbull')
  local.removeItem(CONSENT_KEY)
  ledger.resolve({ status: 'confirmed', time: '2026-12-17T04:30:05.000Z' })
  await done
  log.reload()
  assert.deepEqual(log.state().events, [])
})

test('turning recording off in one tab ends the session in every tab', () => {
  const { log, local, session } = browser()
  const { log: otherTab } = browser({ local })
  log.optIn()
  log.walletConnected('xbull')
  otherTab.optOut()
  log.reload() // what the browser's storage event triggers
  assert.equal(log.state().consentedAt, null)
  assert.equal(session.items.has(SESSION_KEY), false)
})

test('a transaction left pending by an outage is settled when it is checked again', async () => {
  const { log, local, session } = browser({ check: async () => { throw new Error('Horizon offline') } })
  log.optIn()
  await log.transactionSubmitted(FUNDING, FUNDING_HASH, 'xbull')
  assert.equal(log.state().pending.length, 1)
  const { log: nextVisit } = browser({ local, session })
  await nextVisit.resume()
  assert.equal(nextVisit.state().pending.length, 0)
  assert.deepEqual(nextVisit.state().events.map((event) => event.transactionHash), [FUNDING_HASH])
})

test('a transaction Horizon still cannot find after an hour is dropped, but an outage never drops one', async () => {
  let time = Date.parse('2026-12-17T04:00:00.000Z')
  let reply = async () => ({ status: 'pending' })
  const { log } = browser({ now: () => new Date(time), check: () => reply() })
  log.optIn()
  await log.transactionSubmitted(FUNDING, UNLISTED_HASH, 'xbull')
  time += 2 * 60 * 60_000
  reply = async () => { throw new Error('Horizon offline') }
  await log.resume()
  assert.equal(log.state().pending.length, 1)
  reply = async () => ({ status: 'pending' })
  await log.resume()
  assert.deepEqual(log.state(), { ...log.state(), events: [], pending: [] })
})

test('blocked or full storage never interrupts a payment', async () => {
  const blocked = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError') }, removeItem: () => {} }
  const { log } = browser({ local: blocked })
  assert.equal(log.optIn(), false)
  assert.equal(log.state().consentedAt, null)

  const { log: full, local } = browser()
  full.optIn()
  local.setItem = blocked.setItem
  full.walletConnected('xbull')
  await full.transactionSubmitted(FUNDING, FUNDING_HASH, 'xbull')
  assert.deepEqual(full.state().events, [])
})

test('a record copied into storage, under its own ID or a new one, is still one record', () => {
  const local = memoryStore()
  const copy = { ...SAMPLE_EVENT, eventId: SAMPLE_EVENT.sessionId }
  local.setItem(LOG_KEY, JSON.stringify({ events: [SAMPLE_EVENT, copy, null, SAMPLE_EVENT], pending: [] }))
  assert.deepEqual(browser({ local }).log.state().events, [SAMPLE_EVENT])
})

test('damaged or edited storage is ignored', () => {
  const local = memoryStore()
  local.setItem(CONSENT_KEY, '{"grantedAt":"yes"}')
  local.setItem(LOG_KEY, JSON.stringify({ events: [{ type: 'wallet_connected', email: 'a@b.c' }, null], pending: [{ transactionHash: 'x' }, null] }))
  assert.deepEqual(browser({ local }).log.state(), { consentedAt: null, events: [], pending: [] })
  local.setItem(LOG_KEY, 'not json')
  assert.deepEqual(browser({ local }).log.state().events, [])
})
