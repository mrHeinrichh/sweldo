import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fetched, needed, openAgain } from '../src/lib/again.ts'

const shelf = () => { const kept = new Map(); return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, value) } } }
/** A file that fails this many times before it comes. */
const file = (fails) => { let asked = 0; return { load: async () => { asked += 1; if (asked <= fails) throw new TypeError('Failed to fetch dynamically imported module'); return 'the page' }, asked: () => asked } }
const soon = { wait: 1 }

test('a file that a slow line lost is asked for once more, and nothing is opened again', async () => {
  let opened = 0
  const again = async () => { opened += 1; return true }
  const one = file(1)
  assert.equal(await fetched(one.load, { ...soon, again }), 'the page')
  assert.deepEqual([one.asked(), opened], [2, 0])
})

test('a file that is gone with an older version opens the site again, and the page waits for that', async () => {
  const gone = file(99)
  let opened = 0
  const page = fetched(gone.load, { ...soon, again: async () => { opened += 1; return true } })
  assert.equal(await Promise.race([page, new Promise((resolve) => { setTimeout(resolve, 40, 'still waiting') })]), 'still waiting')
  assert.equal(opened, 1)
})

test('when opening again is no use, the page that says so gets the error', async () => {
  await assert.rejects(fetched(file(99).load, { ...soon, again: async () => false }), TypeError)
})

test('the site is opened again once a minute at most, and never without internet or storage', async () => {
  const storage = shelf()
  let now = 1_000_000, reloads = 0
  const open = (more = {}) => openAgain({ storage: () => storage, answers: async () => true, reload: () => { reloads += 1 }, now: () => now, ...more })
  assert.equal(await open({ answers: async () => false }), false, 'no internet')
  assert.equal(await open(), true)
  now += 59_000
  assert.equal(await open(), false, 'it was just opened')
  now += 2_000
  assert.equal(await open(), true)
  assert.equal(await open({ storage: () => { throw new Error('blocked') } }), false, 'nothing would stop the circle')
  assert.equal(reloads, 2)
})

test('a part of a page never opens the site again, so nothing typed is lost, and it says what to do', async () => {
  const lost = file(99)
  await assert.rejects(needed(lost.load, 1), /Part of Sweldo didn’t load\. Check your internet and try again/)
  assert.equal(lost.asked(), 2)
  assert.equal(await needed(file(1).load, 1), 'the page')
})

test('the pages everybody goes through come with the app, and only the others may load on their own', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  for (const page of ['EmployerPage', 'PayrollFlow', 'EmployeePage', 'FeedbackPage']) {
    assert.match(app, new RegExp(`^import \\{ ${page} \\} from `, 'm'), `${page} is part of the app`)
  }
  assert.equal(app.match(/import\(/g)?.length, app.match(/= late\(\(\) => import\(/g)?.length, 'the rest are fetched twice, with a way out')
})

test('browsers are asked not to translate, which leaves old amounts on the page and breaks the next question', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.match(page, /<html[^>]* translate="no"/)
  assert.match(page, /<meta name="google" content="notranslate" \/>/)
})
