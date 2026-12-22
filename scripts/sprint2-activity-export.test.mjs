import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { activityCsv, activityFileName, CSV_COLUMNS } from '../src/lib/activity/csv.ts'
import { SAMPLE_EVENT } from '../src/lib/activity/events.ts'
import { checkOnLedger } from '../src/lib/activity/ledger.ts'
import { reconcile } from '../src/lib/activity/reconcile.ts'
import { activityReader, LEDGER_CASES, REPLAYED_REPORTS, REPLAYED_HASHES } from './fixtures/sprint2-horizon.mjs'

const guide = await readFile(new URL('../docs/sprint-2-activity-event-schema.md', import.meta.url), 'utf8')
const documented = JSON.parse(guide.match(/```json\n([\s\S]+?)\n```/)[1])
const id = (n) => `5e0c7a52-8d41-4f6b-9a3e-${String(n).padStart(12, '0')}`
/** Records as they would sit in the browser, each for one of the ledger fixtures. */
const recorded = (reports) => reports.map(([type, transactionHash], n) => ({ ...SAMPLE_EVENT, eventId: id(n), type, transactionHash }))
const check = (type, hash) => checkOnLedger(type, hash, activityReader)
const rows = (csv) => csv.trimEnd().split('\r\n').map((line) => line.split(','))

test('the documented sample file is exactly what the documented records export to', () => {
  const sample = guide.match(/```csv\n([\s\S]+?)\n```/)[1]
  assert.equal(activityCsv(documented), `${sample.replaceAll('\n', '\r\n')}\r\n`)
})

test('every record is one line with the same columns, and only payments count as confirmed by Horizon', () => {
  const [header, ...lines] = rows(activityCsv(documented))
  assert.deepEqual(header, CSV_COLUMNS)
  assert.equal(lines.length, documented.length)
  for (const line of lines) assert.equal(line.length, header.length)
  const cell = (line, name) => line[header.indexOf(name)]
  assert.deepEqual(lines.map((line) => [cell(line, 'event_type'), cell(line, 'confirmed_by'), cell(line, 'transaction_hash').length]), [
    ['wallet_connected', 'wallet', 0], ['schedule_funding_confirmed', 'horizon', 64], ['worker_claim_confirmed', 'horizon', 64],
  ])
})

test('the file is named after the day it was saved', () => {
  assert.equal(activityFileName(new Date(2026, 11, 4, 23, 59)), 'sweldo-activity-2026-12-04.csv')
})

test('every payment is checked with Stellar again, and only a confirmed one is exported', async () => {
  for (const { name, type, hash, expected } of LEDGER_CASES) {
    const { events, unconfirmed } = await reconcile(recorded([[type, hash]]), check)
    const confirmed = expected.status === 'confirmed'
    assert.deepEqual([events.length, unconfirmed.length], confirmed ? [1, 0] : [0, 1], name)
    assert.equal(activityCsv(events).includes(hash), confirmed, name)
  }
})

test('replaying the same payments adds no line', async () => {
  const { events } = await reconcile(recorded(REPLAYED_REPORTS.map(([type, hash]) => [type, hash.toLowerCase()])), check)
  assert.deepEqual(events.map((event) => event.transactionHash).sort(), [...REPLAYED_HASHES].sort())
})

test('an edited record is put right or left out', async () => {
  const [funding] = LEDGER_CASES
  const [record] = recorded([[funding.type, funding.hash]])
  const moved = await reconcile([{ ...record, time: '2030-01-01T00:00:00.000Z' }], check)
  assert.equal(moved.events[0].time, funding.expected.time)
  // A name, an email or anything else outside the schema takes the whole record with it.
  const named = await reconcile([{ ...record, email: 'ana@example.com' }], check)
  assert.deepEqual(named, { events: [], unconfirmed: [] })
})

test('connections need no ledger check, and the file runs from oldest to newest', async () => {
  const [connected, funding, claim] = documented
  const seen = []
  const { events } = await reconcile([claim, funding, connected], async (type, hash) => { seen.push(hash); return { status: 'confirmed', time: type === funding.type ? funding.time : claim.time } })
  assert.deepEqual(events, documented)
  assert.deepEqual(seen.sort(), [funding.transactionHash, claim.transactionHash].sort())
})

test('progress counts payments, not records', async () => {
  const progress = []
  await reconcile(documented, async () => ({ status: 'pending' }), (checked, of) => progress.push([checked, of]))
  assert.deepEqual(progress, [[0, 2], [1, 2], [2, 2]])
})

test('nothing is exported on trust when Stellar can’t be read', async () => {
  await assert.rejects(reconcile(documented, async () => { throw new Error('Horizon offline') }), /offline/)
})
