import test from 'node:test'
import assert from 'node:assert/strict'
import { checkOnLedger } from '../src/lib/activity/ledger.ts'
import { activityReader, LEDGER_CASES } from './fixtures/sprint2-horizon.mjs'

for (const { name, type, hash, expected } of LEDGER_CASES) {
  test(name, async () => {
    assert.deepEqual(await checkOnLedger(type, hash, activityReader), expected)
  })
}

test('an unreachable Horizon is an error, never a confirmation', async () => {
  const [funding] = LEDGER_CASES
  await assert.rejects(checkOnLedger(funding.type, funding.hash, async () => { throw new Error('Horizon offline') }), /offline/)
  // The transaction loads but its operations don't.
  await assert.rejects(checkOnLedger(funding.type, funding.hash, async (path) => {
    if (path.includes('/operations')) throw new Error('Horizon offline')
    return activityReader(path)
  }), /offline/)
})
