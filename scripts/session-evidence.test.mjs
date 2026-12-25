import test from 'node:test'
import assert from 'node:assert/strict'
import { createTestSharing, SHARING_KEY } from '../src/lib/sharing/share.ts'
import { createEvidence, hideText, hideTyped, isPrivate, MOST_WAITING, namesPattern } from '../src/lib/sharing/evidence.ts'

// Screenshots and a recording of the Sweldo page go to a tester's folder, but
// only once they have one, only ever as their own, and never with a name typed
// into a payroll.

const TEST = (n, filed) => ({ testId: `00000000-0000-4000-8000-00000000000${n}`, agreedAt: '2026-12-21T02:00:00.000Z', wallet: null, receipts: [], waiting: [], answeredAt: null, filed })
const settle = async () => { for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0)) }
const shot = (name) => ({ kind: 'screenshot', name, data: 'AAAA' })

function rig({ replies = [], test = TEST(1, false) } = {}) {
  const sent = [], pauses = []
  const now = { test }
  const evidence = createEvidence({
    test: () => now.test,
    send: async (message) => { sent.push(message); const reply = replies.shift() ?? 'saved'; if (reply === 'offline') throw new TypeError('Failed to fetch'); return reply },
    wait: () => new Promise((resolve) => pauses.push(resolve)),
  })
  return { evidence, sent, pauses, now }
}

test('nothing is sent before Google has filed one of their payrolls or claims', async () => {
  const { evidence, sent, now } = rig()
  evidence.add(shot('a')); evidence.add(shot('b'))
  await settle()
  assert.equal(sent.length, 0)
  now.test = TEST(1, true); evidence.flush(); await settle()
  assert.deepEqual(sent.map((m) => m.evidence.name), ['a', 'b'], 'then everything, oldest first')
  assert.deepEqual(Object.keys(sent[0]).sort(), ['agreedAt', 'evidence', 'testId'], 'never a wallet, so a script that doesn’t know evidence refuses it')
})

test('a busy or unreachable script is tried again in order; a refusal is let go', async () => {
  const { evidence, sent, pauses } = rig({ replies: ['again', 'offline', 'saved', 'refused', 'saved'], test: TEST(1, true) })
  evidence.add(shot('a')); evidence.add(shot('b')); evidence.add(shot('c'))
  await settle(); pauses.shift()(); await settle(); pauses.shift()(); await settle()
  assert.deepEqual(sent.map((m) => m.evidence.name), ['a', 'a', 'a', 'b', 'c'])
  assert.deepEqual(evidence.waiting(), [])
})

test('what one tester made is never sent as the next person’s', async () => {
  const { evidence, sent, now } = rig()
  evidence.add(shot('first person'))
  now.test = TEST(2, true); evidence.add(shot('second person')); await settle()
  assert.deepEqual(sent.map((m) => [m.testId.slice(-1), m.evidence.name]), [['2', 'second person']])
  now.test = null; evidence.add(shot('nobody')); await settle()
  assert.equal(sent.length, 1, 'and nothing without a test at all')
})

test('a very long session lets its oldest parts go, not the newest', () => {
  const { evidence } = rig()
  const big = (name) => ({ kind: 'recording', name, data: 'x'.repeat(MOST_WAITING / 3) })
  for (const name of ['1', '2', '3', '4']) evidence.add(big(name))
  assert.deepEqual(evidence.waiting().map((item) => item.name), ['2', '3', '4'])
})

test('a tester has a folder once a payroll, claim or answers are saved, not for connecting', async () => {
  const store = new Map()
  const local = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
  const replies = ['saved', 'refused', 'saved']
  let n = 0
  const sharing = createTestSharing({ local, send: async () => replies.shift(), newId: () => `00000000-0000-4000-8000-${String(n += 1).padStart(12, '0')}`, wait: () => new Promise(() => {}) })
  sharing.agree()
  sharing.connected('varial-extension'); await settle()
  assert.equal(sharing.state().filed, false, 'connecting makes no folder')
  sharing.submitted('payroll', 'a'.repeat(64), 'varial-extension'); await settle()
  assert.equal(sharing.state().filed, false, 'a payroll Stellar didn’t confirm makes none either')
  sharing.submitted('payroll', 'b'.repeat(64), 'varial-extension'); await settle()
  assert.equal(sharing.state().filed, true)
  assert.equal(JSON.parse(store.get(SHARING_KEY)).filed, true, 'and it is remembered')
})

test('names typed into a payroll never show, anywhere on the page', () => {
  const names = namesPattern(['Ana Santos', ' Jun ', 'A', ''])
  assert.equal(hideText('Where does Ana’s pay go?', names, false), 'Where does •••’s pay go?')
  assert.equal(hideText('This moves 1,200 XLM into 6 paydays for Ana Santos.', names, false), 'This moves 1,200 XLM into 6 paydays for ••••••••••.')
  assert.equal(hideText('Jun 9 and Junior', names, false), '••• 9 and •••ior', 'a payday date shares a name’s letters: hiding too much is the safe side')
  assert.equal(hideText('Payroll locked.', names, false), 'Payroll locked.')
  assert.equal(hideText('Somebody', names, true), '••••••••', 'everything inside something private')
  assert.equal(hideText('  ', names, true), '  ')
  assert.equal(namesPattern(['', 'A']), null, 'a single letter would hide every word on the page')
  assert.equal(hideText('a.b (c)', namesPattern(['a.b (c)']), false), '•••••••', 'names are matched literally')
})

test('what is typed into a payroll is hidden while it is typed, too', () => {
  const inside = (...marks) => ({ closest: (selector) => (marks.some((mark) => selector === `[${mark}]`) ? {} : null) })
  const name = inside('data-private'), wallet = inside('data-address'), feedback = inside()
  // The recorder leaves every field but a password as it was typed unless it's told to ask about all of them.
  assert.equal(hideTyped.maskAllInputs, true)
  assert.equal(hideTyped.maskInputFn('Zebedee', name), '•••••••')
  assert.equal(hideTyped.maskInputFn('', name), '')
  assert.equal(hideTyped.maskInputFn('I got lost at the wallet', feedback), 'I got lost at the wallet', 'an answer meant for the team')
  // A wallet field keeps an address, whole or half typed. Anything else in it may be a secret.
  const address = `G${'A'.repeat(55)}`
  for (const text of [address, 'G', 'GABC', 'gabc']) assert.equal(hideTyped.maskInputFn(text, wallet), text)
  for (const text of [`S${'A'.repeat(55)}`, 'SABC', 'APPLE RIVER STONE', 'ana@example.com', `${address}A`]) assert.match(hideTyped.maskInputFn(text, wallet), /^•+$/, text)
  assert.equal(isPrivate('GABC', wallet), false)
  assert.equal(isPrivate('anything', null), false)
})
