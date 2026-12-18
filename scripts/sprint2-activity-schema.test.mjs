import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ACTIVITY_TYPES, activityWallet, addEvent, isActivityEvent, SAMPLE_EVENT } from '../src/lib/activity/events.ts'

const { transactionHash, ...withoutHash } = SAMPLE_EVENT
const CONNECTED = { ...withoutHash, type: 'wallet_connected', eventId: 'a7d3f0c1-5b82-4e69-8c14-9f6e2d0b7a53' }

test('the documented sample covers all three event types and matches the schema', async () => {
  const guide = await readFile(new URL('../docs/sprint-2-activity-event-schema.md', import.meta.url), 'utf8')
  const samples = JSON.parse(guide.match(/```json\n([\s\S]+?)\n```/)[1])
  assert.deepEqual(samples.map((event) => event.type), [...ACTIVITY_TYPES])
  for (const event of [...samples, SAMPLE_EVENT, CONNECTED]) assert.equal(isActivityEvent(event), true)
})

test('a record cannot carry personal details or any field outside the schema', () => {
  for (const field of ['name', 'email', 'address', 'password', 'seed', 'userAgent']) {
    assert.equal(isActivityEvent({ ...SAMPLE_EVENT, [field]: 'x' }), false, field)
  }
})

test('each field accepts only its documented values', () => {
  const invalid = {
    schemaVersion: 2, eventId: 'not-a-uuid', sessionId: 'GA63TYUUORN4FLT2QWWUVL37ERXZ5OTCEQWCIRO3PR3PYB6JUUYKGLH4',
    type: 'payroll_cancelled', time: '17 December 2026', wallet: 'freighter-extension', network: 'public', transactionHash: 'abc123',
  }
  for (const [field, value] of Object.entries(invalid)) {
    assert.equal(isActivityEvent({ ...SAMPLE_EVENT, [field]: value }), false, field)
    const missing = { ...SAMPLE_EVENT }
    delete missing[field]
    assert.equal(isActivityEvent(missing), false, `missing ${field}`)
  }
  for (const value of [null, undefined, 'event', [], {}]) assert.equal(isActivityEvent(value), false)
})

test('only funding and claim events carry a transaction hash', () => {
  assert.equal(isActivityEvent({ ...CONNECTED, transactionHash }), false)
  assert.equal(isActivityEvent({ ...withoutHash, type: 'worker_claim_confirmed' }), false)
})

test('a repeated event ID or transaction hash is added once', () => {
  const events = addEvent(addEvent([], SAMPLE_EVENT), CONNECTED)
  assert.equal(events.length, 2)
  assert.equal(addEvent(events, CONNECTED), events)
  assert.equal(addEvent(events, { ...SAMPLE_EVENT, eventId: 'b8e4a1d2-6c93-4f7a-9d25-0a7f3e1c8b64' }), events)
  assert.equal(addEvent(events, { ...CONNECTED, eventId: 'invalid' }), events)
})

test('records use the current wallet names', () => {
  assert.deepEqual(['freighter-extension', 'freighter-mobile', 'xbull'].map(activityWallet), ['varial-extension', 'varial-app', 'xbull'])
})
