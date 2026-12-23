import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { activityCsv } from '../src/lib/activity/csv.ts'
import { addEvent, SAMPLE_EVENT } from '../src/lib/activity/events.ts'
import { checkOnLedger } from '../src/lib/activity/ledger.ts'
import { reconcile } from '../src/lib/activity/reconcile.ts'
import { summarize } from '../src/lib/activity/summary.ts'
import { activityReader, LEDGER_CASES, REPLAYED_REPORTS } from './fixtures/sprint2-horizon.mjs'

const guide = await readFile(new URL('../docs/sprint-2-activity-event-schema.md', import.meta.url), 'utf8')
const documented = JSON.parse(guide.match(/```json\n([\s\S]+?)\n```/)[1])
const NOTHING = { payrolls: 0, claims: 0, connections: 0, sessions: 0 }
const check = (type, hash) => checkOnLedger(type, hash, activityReader)
const id = (n) => `5e0c7a52-8d41-4f6b-9a3e-${String(n).padStart(12, '0')}`
const recorded = (reports) => reports.map(([type, transactionHash], n) => ({ ...SAMPLE_EVENT, eventId: id(n), type, transactionHash }))

test('payrolls, claims, connections and sessions are counted separately', () => {
  assert.deepEqual(summarize([]), NOTHING)
  assert.deepEqual(summarize(documented), { payrolls: 1, claims: 1, connections: 1, sessions: 2 })
  // Connecting again in the same tab is another connection, not another session.
  assert.deepEqual(summarize([...documented, { ...documented[0], eventId: id(1) }]), { payrolls: 1, claims: 1, connections: 2, sessions: 2 })
})

test('a payment that failed, was something else or isn’t on Stellar adds to no count', async () => {
  for (const { name, type, hash, expected } of LEDGER_CASES) {
    const { events } = await reconcile(recorded([[type, hash]]), check)
    const { payrolls, claims, sessions } = summarize(events)
    const [payroll, claim] = expected.status === 'confirmed' ? [type === 'schedule_funding_confirmed', type === 'worker_claim_confirmed'] : [false, false]
    assert.deepEqual([payrolls, claims, sessions], [Number(payroll), Number(claim), Number(payroll || claim)], name)
  }
})

test('a replay changes no count', async () => {
  const log = recorded(REPLAYED_REPORTS.map(([type, hash]) => [type, hash.toLowerCase()])).reduce(addEvent, [])
  const counts = { payrolls: 1, claims: 1, connections: 0, sessions: 1 }
  assert.deepEqual(summarize(log), counts)
  assert.deepEqual(summarize((await reconcile([...log, ...log], check)).events), counts)
})

test('the same counts can be made from the exported file alone', () => {
  const [header, ...lines] = activityCsv(documented).trimEnd().split('\r\n').map((line) => line.split(','))
  const column = (name) => lines.map((line) => line[header.indexOf(name)])
  const of = (type) => column('event_type').filter((value) => value === type).length
  assert.deepEqual(summarize(documented), {
    payrolls: of('schedule_funding_confirmed'), claims: of('worker_claim_confirmed'), connections: of('wallet_connected'), sessions: new Set(column('session_id')).size,
  })
})
