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
  state, connected: false, onTurnOn: untouched, onTurnOff: untouched, onConnect: untouched, onLeave: untouched, ...props,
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
  assert.match(html, /Turn on the activity log/)
})

test('a browser that refuses to save says what to do about it', () => {
  assert.doesNotMatch(render(OFF), /role="alert"/)
  assert.match(render(OFF, { blocked: true }), /role="alert".*blocking site storage.*Allow it for this site, then try again\./)
})
