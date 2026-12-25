import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { activityCsv } from '../src/lib/activity/csv.ts'
import { SAMPLE_EVENT } from '../src/lib/activity/events.ts'
import { activityReader, LEDGER_CASES, REPLAYED_HASHES } from './fixtures/sprint2-horizon.mjs'
import { readActivityCsv, reconcileFile, report } from './sprint2-reconcile.mjs'

// The command that holds a saved file against Stellar, on its own, with Horizon's replies from the fixtures.

const [FUNDING_HASH, CLAIM_HASH] = REPLAYED_HASHES
const id = (n) => `5e0c7a52-8d41-4f6b-9a3e-${String(n).padStart(12, '0')}`
const connection = { ...SAMPLE_EVENT, eventId: id(1), type: 'wallet_connected', time: '2026-12-17T04:28:41.120Z', transactionHash: undefined }
const funding = { ...SAMPLE_EVENT, eventId: id(2), transactionHash: FUNDING_HASH }
const claim = { ...SAMPLE_EVENT, eventId: id(3), type: 'worker_claim_confirmed', transactionHash: CLAIM_HASH }
const problems = async (...events) => (await reconcileFile(activityCsv(events), activityReader)).problems

test('a file Sweldo saved is read back as the records it was made from', () => {
  const [first, ...rest] = readActivityCsv(activityCsv([connection, funding, claim]))
  assert.deepEqual([{ ...first, transactionHash: undefined }, ...rest], [connection, funding, claim])
  // Git and editors may change how lines end. That changes no record.
  assert.equal(readActivityCsv(activityCsv([funding, claim]).replaceAll('\r\n', '\n')).length, 2)
})

test('a file whose payments Stellar confirms holds up, and is added up the way the app does it', async () => {
  const result = await reconcileFile(activityCsv([connection, funding, claim]), activityReader)
  assert.deepEqual(result.problems, [null, null, null])
  const text = report(result)
  assert.match(text, /Payrolls locked {5}1\nClaims {14}1\nWallet connections {2}1\nSessions {12}1\n\nAll 2 payments match Stellar Testnet\. None is repeated\./)
  assert.doesNotMatch(text, /WRONG/)
  assert.match(report(await reconcileFile(activityCsv([connection]), activityReader)), /It holds no payment/)
})

test('a payment that failed, was something else or isn’t on Stellar is named', async () => {
  for (const { name, type, hash, expected } of LEDGER_CASES) {
    const [problem] = await problems({ ...funding, type, transactionHash: hash })
    if (expected.status === 'confirmed') assert.equal(problem, null, name)
    else assert.match(problem, { pending: /does not list it/, failed: /failed on Stellar/, mismatch: /something else/ }[expected.reason ?? expected.status], name)
  }
})

test('a payment is counted once: a second line with its hash or its ID is named', async () => {
  assert.deepEqual(await problems(funding, { ...funding, eventId: id(9) }, claim), [null, 'it is in the file twice', null])
  assert.deepEqual(await problems(funding, { ...claim, eventId: funding.eventId }), [null, 'it is in the file twice'])
})

test('a payment whose time is not its ledger’s own is named', async () => {
  assert.deepEqual(await problems({ ...funding, time: '2026-12-20T00:00:00.000Z' }), ['its ledger closed at 2026-12-17T04:30:05.000Z'])
})

test('a file that holds anything else is refused, not skipped over', () => {
  const file = activityCsv([connection, funding])
  for (const changed of [
    file.replace('session_id', 'session_id,name'),
    file.replace(/,1\r\n$/, ',1,Liza Mendoza\r\n'),
    file.replace('varial-extension', 'liza@example.com'),
    file.replace(funding.sessionId, 'G'.repeat(56)),
    file.replace(',wallet,,', ',horizon,,'),
    `${file}\r\n`,
  ]) assert.throws(() => readActivityCsv(changed), /its columns are different|is not a record Sweldo writes/)
})

test('the file from the Testnet run holds at least six payments, each once, and its page lists the same ones', async () => {
  const [file, page] = await Promise.all(['csv', 'md'].map((type) => readFile(new URL(`../docs/sprint-2-week-2-qa-run.${type}`, import.meta.url), 'utf8')))
  const events = readActivityCsv(file)
  const hashes = events.flatMap((event) => event.transactionHash ?? [])
  assert.ok(hashes.length >= 6)
  assert.equal(new Set(hashes).size, hashes.length)
  assert.equal(new Set(events.map((event) => event.eventId)).size, events.length)
  const table = page.match(/## The \d+ payments\n([\s\S]+?)\n## /)[1]
  assert.deepEqual([...table.matchAll(/\/tx\/([0-9a-f]{64})/g)].map(([, hash]) => hash), hashes)
})

test('without an answer from Stellar there is no verdict', async () => {
  await assert.rejects(reconcileFile(activityCsv([funding]), async () => { throw new Error('Horizon could not load payroll state (503).') }), /503/)
})
