import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const server = await createServer({
  // Without the app's config there is no dependency cache to write, so running
  // this never breaks a dev server in the same folder.
  configFile: false,
  mode: 'test', logLevel: 'error',
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
})
after(() => server.close())
const { ActivityView } = await server.ssrLoadModule('/src/features/activity/ActivityView.tsx')
const { SAMPLE_EVENT } = await server.ssrLoadModule('/src/lib/activity/events.ts')

const pending = [{ type: SAMPLE_EVENT.type, transactionHash: 'a'.repeat(64), sessionId: SAMPLE_EVENT.sessionId, wallet: 'xbull', submittedAt: SAMPLE_EVENT.time }]
const OFF = { consentedAt: null, events: [], pending: [] }
const ON = { ...OFF, consentedAt: '2026-12-17T04:30:00.000Z' }
const RECORDED = { ...ON, events: [SAMPLE_EVENT] }
const STOPPED = { ...OFF, events: [SAMPLE_EVENT] }

const untouched = () => assert.fail('Rendering must not change consent')
const render = (state, props) => renderToStaticMarkup(createElement(ActivityView, {
  state, connected: false, onTurnOn: untouched, onTurnOff: untouched, onConnect: untouched, onDownload: untouched, onClear: untouched, onLeave: untouched, file: { step: 'ready', unconfirmed: [] }, ...props,
}))
const count = (html, part) => html.split(part).length - 1
const slots = (html) => ['is-locked', 'is-ready', 'is-punched'].map((state) => count(html, `sw-punch ${state}`))

test('the log starts off, and one button turns it on', () => {
  const html = render(OFF)
  assert.match(html, /Keep a record of your test\?/)
  assert.match(html, /Turn on the activity log/)
  assert.doesNotMatch(html, /Turn it off|records? so far/)
})

test('people read what is recorded, what never is, and that receipts are public before they agree', () => {
  const html = render(OFF)
  for (const text of [
    'Wallet connected', 'Payroll locked', 'Pay claimed', 'only in this browser',
    'Never your name, email, wallet address or recovery phrase', 'Stellar receipts, which publicly show wallets and amounts',
  ]) assert.ok(html.includes(text), text)
})

test('once it is on, the same place turns it off', () => {
  const html = render(ON)
  assert.match(html, /Your activity log is on\./)
  assert.match(html, /Turn it off/)
  assert.doesNotMatch(html, /Turn on the activity log/)
})

test('every state asks one thing, with one headline and one main button', () => {
  for (const state of [OFF, ON, RECORDED, { ...ON, pending }, { ...RECORDED, pending }, STOPPED]) {
    for (const props of [{ connected: false }, { connected: true }, { blocked: true }]) {
      const html = render(state, props)
      assert.deepEqual([count(html, '<h1'), count(html, 'tone-primary'), count(html, 'tone-quiet')], [1, 1, 1])
    }
  }
})

test('the slots are empty while off, ringed while waiting and punched once recorded', () => {
  assert.deepEqual(slots(render(OFF)), [3, 0, 0])
  assert.deepEqual(slots(render(ON)), [0, 3, 0])
  assert.deepEqual(slots(render(RECORDED)), [0, 0, 1])
})

test('a transaction Stellar has not confirmed is shown as waiting and never counted', () => {
  assert.doesNotMatch(render({ ...ON, pending }), /\d records? so far/)
  const html = render({ ...RECORDED, pending })
  assert.match(html, /1 record so far, kept only in this browser\./)
  assert.match(html, /Waiting for Stellar\. Not counted yet\./)
  assert.deepEqual(slots(html), [0, 1, 1])
})

test('turning it off keeps the records already made, and says so', () => {
  const html = render(STOPPED)
  assert.match(html, /Your activity log is off\./)
  assert.match(html, /Nothing new is recorded\. Your 1 record is still in this browser\./)
  assert.match(html, /Turn it on/)
})

test('the records can be downloaded once there is a payment to show, or once the log is off', () => {
  const connection = { ...SAMPLE_EVENT, type: 'wallet_connected', transactionHash: undefined }
  for (const [state, offered] of [
    [OFF, false], [ON, false], [{ ...ON, pending }, false], [{ ...ON, events: [connection] }, false],
    [RECORDED, true], [STOPPED, true], [{ ...OFF, events: [connection] }, true],
  ]) assert.equal(render(state).includes('Download as CSV'), offered)
})

test('the line above the button says how the download went, and never claims more than was saved', () => {
  const line = (file) => render(RECORDED, { file: { unconfirmed: [], ...file } })
  assert.match(line({ step: 'ready' }), /Stellar checks every payment again first\./)
  assert.match(line({ step: 'checking', checked: 2, of: 6 }), /Checked 2 of 6 payments with Stellar\./)
  assert.match(line({ step: 'saved', records: 8, payments: 6 }), /Saved 8 records\.<\/strong> Stellar confirmed all 6 payments\./)
  assert.match(line({ step: 'saved', records: 1, payments: 1 }), /Saved 1 record\.<\/strong> Stellar confirmed the payment\./)
  const failed = line({ step: 'failed' })
  assert.match(failed, /role="alert".*so nothing was saved\. Try again in a moment\./)
  assert.doesNotMatch(failed, /Saved/)
})

test('a payment Stellar doesn’t have is shown, and not counted', () => {
  const html = render(RECORDED, { file: { step: 'saved', records: 0, payments: 0, unconfirmed: [SAMPLE_EVENT.eventId] } })
  assert.match(html, /0 records so far/)
  assert.match(html, /Not on Stellar, so it isn’t counted\./)
  assert.match(html, /1 payment isn’t on Stellar, so it was left out\. There was nothing else to save\./)
  assert.deepEqual(slots(html), [1, 0, 0])
})

test('the summary counts each kind separately, and only once there is a record', () => {
  const totals = (html) => Object.fromEntries([...html.matchAll(/<dt>([^<]+)<\/dt><dd>(\d+)<\/dd>/g)].map(([, what, count]) => [what, Number(count)]))
  const connection = { ...SAMPLE_EVENT, eventId: SAMPLE_EVENT.eventId.replace(/.$/, '0'), type: 'wallet_connected', transactionHash: undefined }
  const both = { ...ON, events: [connection, SAMPLE_EVENT], pending }
  assert.deepEqual(totals(render(both)), { 'Payrolls locked': 1, Claims: 0, 'Wallet connections': 1, Sessions: 1 })
  assert.match(render(both), /Stellar confirmed the payrolls and claims\. Connections and sessions don’t count people\./)
  for (const state of [OFF, ON, { ...ON, pending }]) assert.deepEqual(totals(render(state)), {})
  // A payment Stellar turned out not to have leaves the totals too.
  assert.deepEqual(totals(render(both, { file: { step: 'saved', records: 1, payments: 0, unconfirmed: [SAMPLE_EVENT.eventId] } })),
    { 'Payrolls locked': 0, Claims: 0, 'Wallet connections': 1, Sessions: 1 })
})

test('the records can be cleared, whether the log is on or off, and only once there are any', () => {
  for (const state of [RECORDED, STOPPED]) assert.match(render(state), /<button[^>]*>Clear it<\/button>/)
  const two = { ...RECORDED, events: [SAMPLE_EVENT, { ...SAMPLE_EVENT, eventId: 'c2f1b6d8-03a9-4e57-8b1c-6d9e4a7f2035', transactionHash: 'c'.repeat(64) }] }
  assert.match(render(two), /<button[^>]*>Clear them<\/button>/)
  for (const state of [OFF, ON, { ...ON, pending }]) assert.doesNotMatch(render(state), /Clear (it|them)/)
  assert.match(render(two, { file: { step: 'checking', checked: 1, of: 2, unconfirmed: [] } }), /<button[^>]*disabled=""[^>]*>Clear them</, 'not while they are being checked for a file')
})

test('what an earlier download left out no longer counts against records made since', () => {
  assert.match(render(RECORDED, { file: { step: 'ready', unconfirmed: ['5e0c7a52-8d41-4f6b-9a3e-2b7d10c4f8a7'] } }), /1 record so far/)
})

test('a browser that refuses to save says what to do about it', () => {
  assert.doesNotMatch(render(OFF), /role="alert"/)
  assert.match(render(OFF, { blocked: true }), /role="alert".*blocking site storage.*Allow it for this site, then try again\./)
})
