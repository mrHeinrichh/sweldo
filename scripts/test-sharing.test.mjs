import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { createTestSharing, filledForm, receiptHash, SHARING_KEY } from '../src/lib/sharing/share.ts'

const A = 'a'.repeat(64), B = 'b'.repeat(64)
const START = Date.parse('2026-12-19T02:00:00.000Z')

/** A browser with its own storage, clock and connection. Pauses end only when the test says so. */
function browser({ replies = [], blocked = false, stored } = {}) {
  const store = new Map(stored === undefined ? [] : [[SHARING_KEY, stored]]), sent = [], pauses = []
  let clock = START, n = 0
  const local = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => { if (blocked) throw new Error('blocked'); store.set(key, value) },
    removeItem: (key) => store.delete(key),
  }
  const sharing = createTestSharing({
    local, now: () => new Date(clock += 1), newId: () => `00000000-0000-4000-8000-${String(n += 1).padStart(12, '0')}`,
    send: async (message) => { sent.push(message); const reply = replies.shift() ?? 'saved'; if (reply === 'offline') throw new TypeError('Failed to fetch'); return typeof reply === 'function' ? reply() : reply },
    wait: (milliseconds) => new Promise((resolve) => pauses.push({ milliseconds, end: () => { clock += milliseconds; resolve() } })),
  })
  return { sharing, sent, pauses, store, later: (milliseconds) => { clock += milliseconds } }
}
const settle = async () => { for (let i = 0; i < 40; i += 1) await Promise.resolve() }
const steps = (sent) => sent.map((m) => m.connected ? 'connected' : m.receipt ?? 'answers')

test('nothing is kept or sent before someone agrees', async () => {
  const { sharing, sent, store } = browser()
  sharing.connected('xbull'); sharing.submitted('payroll', A, 'xbull'); sharing.pasted(B, 'claim'); sharing.resume()
  assert.equal(await sharing.answer({ ease: 5 }), false)
  await settle(); assert.deepEqual([sent, store.size, sharing.state()], [[], 0, null])
})

test('agreeing starts one test and sends nothing by itself', async () => {
  const { sharing, sent } = browser()
  assert.equal(sharing.agree(), true); const { testId } = sharing.state()
  sharing.agree(); await settle()
  assert.equal(sharing.state().testId, testId); assert.deepEqual(sent, [])
  assert.equal(browser({ blocked: true }).sharing.agree(), false, 'a browser that saves nothing can’t agree')
})

test('each step is sent once, in order, with nothing but what people agreed to', async () => {
  const { sharing, sent } = browser(); sharing.agree(); const { testId, agreedAt } = sharing.state()
  sharing.connected('xbull'); sharing.submitted('payroll', A, 'xbull'); sharing.submitted('payroll', A, 'xbull'); sharing.submitted('claim', B, 'varial-app'); await settle()
  assert.deepEqual(sent, [
    { testId, agreedAt, wallet: 'xbull', connected: true },
    { testId, agreedAt, wallet: 'xbull', receipt: A },
    { testId, agreedAt, wallet: 'varial-app', receipt: B },
  ])
  assert.deepEqual(sharing.state().receipts.map(({ hash, kind }) => [hash, kind]), [[A, 'payroll'], [B, 'claim']]); assert.deepEqual(sharing.state().waiting, [])
})

test('a wallet app is only named once one has connected', async () => {
  const { sharing, sent } = browser(); sharing.agree(); sharing.pasted(A, 'payroll'); await settle(); assert.equal(sent[0].wallet, null)
  sharing.connected('xbull'); sharing.pasted(B, 'claim'); await settle(); assert.deepEqual(sent.slice(1).map((message) => message.wallet), ['xbull', 'xbull'])
})

test('what can’t be saved yet waits and is tried again, also after a reload', async () => {
  const one = browser({ replies: ['offline', 'again', 'again', 'offline'] }); one.sharing.agree(); one.sharing.submitted('payroll', A, 'xbull')
  for (const milliseconds of [5_000, 20_000, 60_000]) { await settle(); const pause = one.pauses.pop(); assert.equal(pause.milliseconds, milliseconds); pause.end() }
  await settle(); assert.equal(one.sent.length, 4); assert.equal(one.pauses.length, 0); assert.equal(one.sharing.state().waiting.length, 1)
  const next = browser({ stored: one.store.get(SHARING_KEY) }); next.sharing.resume(); await settle()
  assert.deepEqual([steps(next.sent), next.sharing.state().waiting, next.sharing.state().receipts.length], [[A], [], 1])
})

test('a new step ends the pause, and one slow step never holds up the rest', async () => {
  const { sharing, sent } = browser({ replies: ['again'] }); sharing.agree(); sharing.submitted('payroll', A, 'xbull'); await settle()
  sharing.submitted('claim', B, 'xbull'); await settle(); assert.deepEqual(steps(sent), [A, A, B]); assert.deepEqual(sharing.state().waiting, [])
})

test('a refused step is dropped, and one nobody could save is let go after three days', async () => {
  const refused = browser({ replies: ['refused'] }); refused.sharing.agree(); refused.sharing.submitted('payroll', A, 'xbull'); await settle(); assert.deepEqual(refused.sharing.state().waiting, [])
  const old = browser({ replies: Array(20).fill('again') }); old.sharing.agree(); old.sharing.submitted('payroll', A, 'xbull'); await settle()
  old.later(3 * 24 * 3_600_000); old.pauses.pop().end(); await settle(); assert.deepEqual(old.sharing.state().waiting, []); assert.equal(old.sharing.state().receipts.length, 1)
})

test('answers say whether they arrived, and are only asked for once either way', async () => {
  const online = browser(); online.sharing.agree(); assert.equal(await online.sharing.answer({ ease: 4, confusing: 'the popup', name: 'Ana' }), true)
  assert.deepEqual(online.sent[0].answers, { ease: 4, confusing: 'the popup', name: 'Ana' }); assert.ok(online.sharing.state().answeredAt)
  const offline = browser({ replies: Array(20).fill('offline') }); offline.sharing.agree(); const waiting = offline.sharing.answer({ ease: 1 }); await settle()
  offline.pauses.find((pause) => pause.milliseconds === 20_000).end(); assert.equal(await waiting, false); assert.equal(offline.sharing.state().waiting.length, 1); assert.ok(offline.sharing.state().answeredAt)
})

test('starting over forgets everything, even when a reply is still on its way', async () => {
  let arrive; const { sharing, store } = browser({ replies: [() => new Promise((resolve) => { arrive = () => resolve('saved') })] })
  sharing.agree(); const before = sharing.state().testId; sharing.submitted('payroll', A, 'xbull'); await settle(); sharing.startOver(); arrive(); await settle()
  assert.deepEqual([sharing.state(), store.size], [null, 0]); sharing.agree(); assert.notEqual(sharing.state().testId, before)
})

test('damaged or foreign storage never counts as agreeing', () => {
  for (const stored of ['', 'null', '[]', '{"testId":"me","agreedAt":"now"}', '{"agreedAt":"2026-12-19T02:00:00.000Z"}']) assert.equal(browser({ stored }).sharing.state(), null, stored)
  const good = { testId: '00000000-0000-4000-8000-000000000001', agreedAt: '2026-12-19T02:00:00.000Z', receipts: [{ hash: 'x' }, null], waiting: ['?'] }
  assert.deepEqual(browser({ stored: JSON.stringify(good) }).sharing.state(), { testId: good.testId, agreedAt: good.agreedAt, wallet: null, receipts: [], waiting: [], answeredAt: null, filed: false })
})

test('a receipt is found in a link or a bare hash, and nowhere else', () => {
  for (const text of [A, `https://stellar.expert/explorer/testnet/tx/${A}`, `see HTTPS://STELLAR.EXPERT/tx/${A.toUpperCase()} please`]) assert.equal(receiptHash(text), A)
  for (const text of ['', 'hello', A.slice(1), `${A}a`, 'GB5OYIHNYJKUP6VFZHYCPLFHBF63SWIDZAPBXET4NKEFLEPWPMKIETPL']) assert.equal(receiptHash(text), null, text)
})

test('the Google Form opens with the Stellar links and what someone did already in it', () => {
  const template = 'https://docs.google.com/forms/d/e/X/viewform?usp=pp_url&entry.1={did}&entry.2={receipts}', linkTo = (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`
  const filled = new URL(filledForm(template, [{ hash: A, kind: 'payroll' }, { hash: B, kind: 'claim' }], linkTo)).searchParams
  assert.equal(filled.get('entry.2'), `${linkTo(A)}\n${linkTo(B)}`); assert.deepEqual(filled.getAll('entry.1'), ['Connected a wallet', 'Locked a payroll', 'Claimed my pay']); assert.equal(filled.get('usp'), 'pp_url')
  const empty = new URL(filledForm(template, [], linkTo)).searchParams; assert.deepEqual([empty.has('entry.1'), empty.has('entry.2')], [false, false])
  assert.equal(new URL(filledForm(template, Array.from({ length: 30 }, (_, i) => ({ hash: i.toString(16).padStart(64, '0'), kind: 'pasted' })), linkTo)).searchParams.get('entry.2').split('\n').length, 20)
})

const server = await createServer({
  // No app config, so no dependency cache is written and a dev server in this folder keeps working.
  configFile: false, mode: 'test', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
})
after(() => server.close())
const { AgreeView } = await server.ssrLoadModule('/src/features/sharing/AgreeView.tsx')
const { FeedbackView } = await server.ssrLoadModule('/src/features/sharing/FeedbackView.tsx')
const { FEEDBACK_STEPS } = await server.ssrLoadModule('/src/features/sharing/steps.ts')
const count = (html, part) => html.split(part).length - 1
const untouched = () => assert.fail('Rendering must not change anything')
const receipts = [{ hash: A, kind: 'payroll', at: '2026-12-19T02:00:00.000Z' }, { hash: B, kind: 'claim', at: '2026-12-19T02:05:00.000Z' }]
const feedback = (step, props) => renderToStaticMarkup(createElement(FeedbackView, {
  step, direction: 1, feedback: { ease: 2, confusing: '', name: '' }, receipts, problem: null, checking: false, sending: false, arrived: true, formLink: null, canStartOver: true,
  onChange: untouched, onNext: untouched, onBack: untouched, onClose: untouched, onPaste: untouched, onPasted: untouched, onStartOver: untouched, ...props,
}))

test('people read what is kept, who sees it and how to stop, before the one button that agrees', () => {
  const html = renderToStaticMarkup(createElement(AgreeView, { onAgree: untouched, onLeave: untouched }))
  for (const text of ['every test is saved and shown to the Stellar grant team', 'You can connect a wallet once you agree', 'What you do', 'They publicly show wallets and amounts', 'What you type when we ask how it went', 'Never your password or recovery phrase', 'disconnect your wallet']) assert.ok(html.includes(text), text)
  assert.ok(html.indexOf('Agree and choose a wallet') > html.indexOf('recovery phrase')); assert.deepEqual([count(html, 'tone-primary'), count(html, 'tone-quiet')], [1, 1])
})

test('every feedback step asks one thing, with one main button', () => {
  for (const step of FEEDBACK_STEPS) for (const props of [{}, { receipts: [] }, { arrived: false, formLink: 'https://docs.google.com/forms/' }, { arrived: false }]) {
    const html = feedback(step, props); assert.deepEqual([count(html, '<h1'), count(html, 'tone-primary')], [1, 1], `${step} ${JSON.stringify(props)}`)
  }
})

test('the Stellar links are filled in, and pasting is suggested when one is missing', () => {
  const html = feedback('links'); assert.match(html, /Your Stellar links are in\./); assert.match(html, /Paste another link/)
  for (const hash of [A, B]) assert.ok(html.includes(`https://stellar.expert/explorer/testnet/tx/${hash}`)); assert.equal(count(html, 'sw-punch is-punched'), 2)
  const none = feedback('links', { receipts: [] }); assert.match(none, /Paste your Stellar link\./); assert.match(none, /Open your receipt on Stellar Expert, copy its address, then paste it here\./); assert.match(none, /Send without one/)
})

test('answers that didn’t arrive are never called sent', () => {
  assert.match(feedback('sent'), /Sent\. Thank you\./)
  const waiting = feedback('sent', { arrived: false, formLink: 'https://docs.google.com/forms/' }); assert.doesNotMatch(waiting, />Sent/); assert.match(waiting, /couldn’t be sent just now/); assert.match(waiting, /Open the form/); assert.doesNotMatch(waiting, /Someone else is testing next/)
})
