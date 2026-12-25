import test from 'node:test'
import assert from 'node:assert/strict'
import { ACTIVITY_TYPES } from '../src/lib/activity/events.ts'
import { checkOnLedger } from '../src/lib/activity/ledger.ts'
import { CONSENT_KEY, createActivityLog, LOG_KEY, SESSION_KEY } from '../src/lib/activity/log.ts'
import { activityReader, REPLAYED_HASHES, UNLISTED_HASH } from './fixtures/sprint2-horizon.mjs'

// Two separate choices: turning the log off stops it, clearing it empties it.

const FUNDING = 'schedule_funding_confirmed'
const CLAIM = 'worker_claim_confirmed'
const [FUNDING_HASH, CLAIM_HASH] = REPLAYED_HASHES

function memoryStore() {
  const items = new Map()
  return { items, getItem: (key) => items.get(key) ?? null, setItem: (key, value) => { items.set(key, value) }, removeItem: (key) => { items.delete(key) } }
}
/** A browser with one record of each kind, and a transaction Stellar hasn't listed yet. */
async function browser(options = {}) {
  const local = memoryStore(), session = memoryStore(), checked = []
  const check = (type, hash) => { checked.push(hash); return checkOnLedger(type, hash, activityReader) }
  const log = createActivityLog({ local, session, check, wait: async () => {}, ...options })
  log.optIn()
  log.walletConnected('xbull')
  await log.transactionSubmitted(FUNDING, FUNDING_HASH, 'xbull')
  await log.transactionSubmitted(CLAIM, CLAIM_HASH, 'xbull')
  await log.transactionSubmitted(FUNDING, UNLISTED_HASH, 'xbull')
  return { log, local, session, checked }
}
/** Everything the app can report, once more. */
async function report(log) {
  log.walletConnected('xbull')
  await log.transactionSubmitted(FUNDING, FUNDING_HASH, 'xbull')
  await log.transactionSubmitted(CLAIM, CLAIM_HASH, 'xbull')
  await log.resume()
}

test('clearing removes every record and everything that was waiting, and leaves nothing behind', async () => {
  const { log, local, session } = await browser()
  assert.deepEqual([log.state().events.map((event) => event.type), log.state().pending.length], [ACTIVITY_TYPES, 1])
  log.clear()
  assert.deepEqual([log.state().events, log.state().pending], [[], []])
  assert.deepEqual([local.items.has(LOG_KEY), session.items.has(SESSION_KEY)], [false, false])
})

test('it doesn’t turn the log off: what happens next is recorded, in a new session', async () => {
  const { log, local } = await browser()
  const [{ sessionId }] = log.state().events
  log.clear()
  assert.equal(local.items.has(CONSENT_KEY), true)
  log.walletConnected('freighter-mobile')
  const [event, ...more] = log.state().events
  assert.deepEqual([event.type, event.wallet, more.length], ['wallet_connected', 'varial-app', 0])
  assert.notEqual(event.sessionId, sessionId)
})

test('and it doesn’t turn it on', async () => {
  const { log, local, session } = await browser()
  log.optOut()
  assert.equal(log.state().events.length, 3)
  log.clear()
  await report(log)
  assert.equal(local.items.size + session.items.size, 0)
})

test('a transaction confirmed after the clearing doesn’t bring a record back', async () => {
  let confirm
  const local = memoryStore()
  const log = createActivityLog({ local, session: memoryStore(), check: () => new Promise((resolve) => { confirm = resolve }), wait: async () => {} })
  log.optIn()
  const done = log.transactionSubmitted(CLAIM, CLAIM_HASH, 'xbull')
  assert.equal(log.state().pending.length, 1)
  log.clear()
  confirm({ status: 'confirmed', time: '2026-12-17T04:33:20.000Z' })
  await done
  assert.deepEqual([log.state().events, log.state().pending, local.items.has(LOG_KEY)], [[], [], false])
})

test('clearing in one tab clears every tab, and ends their sessions', async () => {
  const { log, local, session } = await browser()
  const other = createActivityLog({ local, session: memoryStore(), check: async () => null })
  assert.equal(other.state().events.length, 3)
  other.clear()
  log.reload() // what the browser's storage event triggers
  assert.deepEqual([log.state().events, session.items.has(SESSION_KEY)], [[], false])
})

test('turning it off stops all three kinds and every repeat, and asks Stellar nothing more', async () => {
  const { log, checked } = await browser()
  log.optOut()
  const before = { events: log.state().events, checks: checked.length }
  await report(log)
  assert.deepEqual([log.state().events, log.state().pending, checked.length], [before.events, [], before.checks])
})
