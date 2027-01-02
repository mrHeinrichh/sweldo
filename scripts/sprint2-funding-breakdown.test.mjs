import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { payrollCover, payrollNeeds } from '../src/lib/wallet-funds.ts'

// What a payroll takes and what a wallet can spend, with the pay and the XLM kept apart. The numbers come
// from the same calculation that decides whether anybody is asked to approve it.

const server = await createServer({
  // Without the app's config there is no dependency cache to write, so running
  // this never breaks a dev server in the same folder.
  configFile: false,
  mode: 'test', logLevel: 'error',
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
})
after(() => server.close())
const { FundingBreakdown } = await server.ssrLoadModule('/src/features/payroll/FundingBreakdown.tsx')

const units = (amount) => BigInt(Math.round(amount * 1e7))
const wallet = (xlm, asset = xlm, reservedXlm = 1.5) => ({ xlm, asset, reservedXlm })
const USDC = { total: units(400), paydays: 3, native: false }
const XLM = { ...USDC, native: true }

const render = (balances, payroll, props) => renderToStaticMarkup(createElement(FundingBreakdown, {
  funds: balances && payrollNeeds(balances, payroll), cover: balances && payrollCover(balances, payroll), asset: payroll.native ? 'XLM' : 'USDC',
  checkedAt: balances && Date.parse('2026-12-23T06:14:00.000Z'), checking: false, unanswered: false, onRefresh: () => assert.fail('Rendering must not read the ledger'), ...props,
}))
const lines = (html) => [...html.matchAll(/<dt>(.+?)<\/dt><dd>(.+?)<\/dd>/g)].map(([, what, amount]) => `${what}: ${amount}`)
const slots = (html) => [...html.matchAll(/sw-punch is-(\w+)/g)].map(([, state]) => state)
const open = (html) => /aria-expanded="true"/.test(html)

test('a payroll in USDC has two needs: the pay in USDC, and the reserves and fees in XLM', () => {
  assert.deepEqual(payrollNeeds(wallet(2.7, 350), USDC), {
    payroll: units(400), reserves: units(3), fees: 300n,
    needs: [
      { of: 'asset', required: units(400), available: units(350), shortfall: units(50) },
      { of: 'xlm', required: units(3.00003), available: units(1.2), shortfall: units(1.80003) },
    ],
  })
})

test('a payroll in XLM has one: everything comes out of the same XLM', () => {
  const { needs } = payrollNeeds(wallet(10_000, 10_000, 1), XLM)
  assert.deepEqual(needs, [{ of: 'xlm', required: units(403.00003), available: units(9999), shortfall: 0n }])
})

test('what is missing is always what it takes less what can be spent, to the stroop, and agrees with the check before signing', () => {
  for (const payroll of [USDC, XLM]) {
    for (const xlm of [0, 1.5, 4.5000299, 4.50003, 403.5, 404.5000299, 404.50003, 10_000]) {
      for (const asset of [0, 399.9999999, 400, 10_000]) {
        const balances = wallet(xlm, payroll.native ? xlm : asset), { needs } = payrollNeeds(balances, payroll), { covered } = payrollCover(balances, payroll)
        for (const { required, available, shortfall } of needs) assert.equal(shortfall, required > available ? required - available : 0n)
        assert.equal(covered, needs.every(({ shortfall }) => shortfall === 0n), `${xlm} XLM, ${asset} ${payroll.native ? 'XLM' : 'USDC'}`)
      }
    }
  }
})

test('both shortages are said at once, and the numbers behind them never open by themselves', () => {
  const html = render(wallet(2.7, 350), USDC)
  assert.match(html, /Short by 50 USDC and 1\.80003 XLM\.</)
  // There's no room for them beside the payroll on most screens: open, they used to lie over it.
  assert.equal(open(html), false)
  assert.deepEqual(lines(html), ['Payroll: 400 USDC', 'You can spend: 350 USDC', 'Short: 50 USDC', 'Reserves and fees: 3.00003 XLM', 'You can spend: 1.2 XLM', 'Short: 1.80003 XLM'])
  assert.deepEqual(slots(html), ['locked', 'locked'])
})

test('what the button under it gives away is said to be free, whichever asset it is', () => {
  const says = (isFree) => render(wallet(2.7, 350), USDC, { isFree }).match(/Short by [^<]*/)[0]
  assert.equal(says('USDC'), 'Short by 50 USDC and 1.80003 XLM. More test USDC is free, and has no real value.')
  assert.equal(says('XLM'), 'Short by 50 USDC and 1.80003 XLM. More test XLM is free, and has no real value.')
  assert.equal(says(null), 'Short by 50 USDC and 1.80003 XLM.')
  assert.doesNotMatch(render(wallet(10_000, 1000), USDC, { isFree: 'USDC' }), /is free/, 'nothing is missing')
})

test('a wallet that covers it says so in one line, with the numbers a tap away', () => {
  const html = render(wallet(10_000, 10_000, 1), XLM)
  assert.match(html, /Your wallet covers it, with 9,595 XLM to spare\./)
  assert.equal(open(html), false)
  assert.deepEqual(lines(html), ['Payroll: 400 XLM', 'Reserves and fees: 3.00003 XLM', 'Total: 403.00003 XLM', 'You can spend: 9,999 XLM', 'Left over: 9,595.99997 XLM'])
  assert.deepEqual(slots(html), ['punched'])
})

test('numbers Stellar didn’t confirm just now are old: they carry their time, and never say covered', () => {
  const html = render(wallet(10_000, 1000), USDC, { unanswered: true, isFree: 'USDC' })
  assert.match(html, /Stellar didn’t answer just now\. Your balance is from \d+:14 [AP]M\./)
  assert.match(html, /Not checked since \d+:14 [AP]M\./)
  assert.equal(open(html), false)
  assert.doesNotMatch(html, /covers it|is-punched|is free/)
})

test('before the first answer there are no numbers, only a way to ask again if none came', () => {
  assert.match(render(null, USDC, { checking: true }), /Checking this wallet’s Testnet balance\./)
  const html = render(null, USDC, { unanswered: true })
  assert.match(html, /your balance isn’t checked yet\. <button[^>]*>Check again<\/button>/)
  assert.doesNotMatch(html, /<dt>|covers it/)
})

test('the round button asks Stellar again, once at a time', () => {
  const button = (html) => html.match(/<button[^>]*aria-label="Check the ledger again"[^>]*>/)[0]
  assert.doesNotMatch(button(render(wallet(10_000, 1000), USDC)), /disabled/)
  assert.match(button(render(wallet(10_000, 1000), USDC, { checking: true })), /disabled/)
})
