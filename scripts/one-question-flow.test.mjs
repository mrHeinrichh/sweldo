import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { arrive, HOLES, indexAtOffset, indexTyped, presence, resist, restingIndex, roll, STEP } from '../src/ui/dial-math.ts'
import { setupNeeded } from '../src/features/account/setup.ts'
import { PAYROLL_PATH, PAYROLL_STEPS, stepAfter, stepBefore, stepFromPath, stepPath } from '../src/features/payroll/steps.ts'

const server = await createServer({ mode: 'test', logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null } })
after(() => server.close())
const { DialFace } = await server.ssrLoadModule('/src/ui/Dial.tsx')
const { MenuList } = await server.ssrLoadModule('/src/ui/Menu.tsx')
const { PayrollSentence } = await server.ssrLoadModule('/src/features/payroll/PayrollSentence.tsx')

const frames = (move) => Array.from({ length: 201 }, (_, i) => move(i / 200))

test('a roll leans back before it moves, whichever way it is going', () => {
  for (const distance of [1, 6, -1, -6]) {
    const way = Math.sign(distance)
    const path = frames((t) => roll(t, distance) * way)
    const lean = Math.min(...path)
    assert.ok(lean < -0.1 && lean > -0.2, `leaned ${lean} for ${distance}`)
    assert.ok(path.indexOf(lean) < 60, 'the lean comes first')
  }
})

test('a roll lands exactly on its hole, after running slightly past it', () => {
  for (const distance of [1, 6, 49, -3]) {
    assert.equal(roll(1, distance), distance)
    const past = Math.max(...frames((t) => roll(t, distance) * Math.sign(distance))) - Math.abs(distance)
    assert.ok(past > 0 && past < 0.1, `ran past by ${past}`)
  }
  assert.equal(roll(0.5, 0), 0)
})

test('the wheel spins in from a distance and comes to rest on the answer', () => {
  assert.equal(arrive(0, 3), 3)
  assert.equal(arrive(1, 3), 0)
  assert.ok(Math.abs(arrive(0.5, 3)) < 0.5, 'most of the spin is over by half way')
})

test('a flick coasts, then stops on a real option', () => {
  assert.equal(restingIndex(5, 0, 50), 5)
  assert.equal(restingIndex(5.4, 0, 50), 5)
  assert.ok(restingIndex(5, 20, 50) > 7)
  assert.ok(restingIndex(5, -20, 50) < 3)
  assert.equal(restingIndex(48, 500, 50), 49)
  assert.equal(restingIndex(1, -500, 50), 0)
})

test('pulling past either end gives a little and never reaches another hole', () => {
  assert.equal(resist(2.5, 4), 2.5)
  assert.ok(resist(-40, 4) > -1 && resist(-40, 4) < 0)
  assert.ok(resist(40, 4) < 4 && resist(40, 4) > 3)
})

test('the next choice is always in view, and the chosen one always leads', () => {
  assert.equal(presence(0), 1)
  // Half strength keeps a neighbour above 3:1 on the page colour at this size.
  assert.ok(presence(1) >= 0.5 && presence(-1) >= 0.5)
  assert.ok(presence(2) < presence(1) && presence(3) < presence(2))
  assert.equal(presence(4), 0)
})

test('tapping a neighbour picks it, and tapping bare wheel picks nothing', () => {
  const radius = 240
  const at = (holes) => radius * Math.sin(holes * STEP)
  assert.equal(indexAtOffset(0, radius, 1, 4), 1)
  assert.equal(indexAtOffset(at(1), radius, 1, 4), 2)
  assert.equal(indexAtOffset(at(-1), radius, 1, 4), 0)
  assert.equal(indexAtOffset(at(-2), radius, 1, 4), null)
  assert.equal(indexAtOffset(radius + 1, radius, 1, 4), null)
})

test('a wheel of numbers can be typed', () => {
  const labels = Array.from({ length: 50 }, (_, i) => String(i + 1))
  assert.equal(indexTyped('2', labels), 1)
  assert.equal(indexTyped('24', labels), 23)
  assert.equal(indexTyped('99', labels), null)
})

test('greenbar bands can only alternate on an even wheel', () => assert.equal(HOLES % 2, 0))

test('the wheel draws the choice with its neighbours either side, one of them in front', () => {
  const labels = ['Every minute', 'Every day', 'Every week', 'Every month']
  const html = renderToStaticMarkup(createElement(DialFace, { width: 375, height: 320, rim: 46, size: 40, labels, position: 1 }))
  const shown = [...html.matchAll(/opacity:([\d.]+)[^>]*>([^<]+)<\/span>/g)].map(([, opacity, label]) => [label, Number(opacity)])
  assert.deepEqual(shown.filter(([, opacity]) => opacity === 1).map(([label]) => label), ['Every day'])
  assert.deepEqual(shown.filter(([, opacity]) => opacity === 0.5).map(([label]) => label), ['Every minute', 'Every week'])
})

test('a menu opens with one choice in front and every other one in view', () => {
  const items = [{ label: 'Copy address', onSelect() {} }, { label: 'See it on Stellar', href: 'https://stellar.expert/' }, { label: 'Disconnect', onSelect() {} }]
  const html = renderToStaticMarkup(createElement(MenuList, { label: 'Wallet options', items, onChoose() {} }))
  const rows = [...html.matchAll(/<(a|button)[^>]*role="menuitem"[^>]*>/g)].map(([tag]) => tag)
  assert.equal(rows.length, 3)
  assert.deepEqual(rows.map((tag) => tag.includes('is-front')), [true, false, false])
  // Only the choice in front is in the tab order; the arrow keys reach the others.
  assert.deepEqual(rows.map((tag) => /tabindex="0"/i.test(tag)), [true, false, false])
  for (const { label } of items) assert.match(html, new RegExp(`>${label}<`))
  for (const part of ['href="https://stellar.expert/"', 'target="_blank"', 'rel="noreferrer"']) assert.ok(rows[1].includes(part), part)
})

test('payroll asks one question at a time, in the order people would', () => {
  assert.deepEqual([...PAYROLL_STEPS], ['who', 'wallet', 'pay', 'team', 'often', 'many', 'start', 'review'])
  let step = 'who'
  const asked = [step]
  while (step !== 'review') { step = stepAfter(step, { fixing: false, people: 1 }); asked.push(step) }
  assert.deepEqual(asked, [...PAYROLL_STEPS])
  assert.equal(stepBefore('who'), null)
  assert.equal(stepBefore('review'), 'start')
})

test('every question has its own address, so a back gesture returns to the one before', () => {
  for (const step of PAYROLL_STEPS) assert.equal(stepFromPath(stepPath(step)), step)
  assert.equal(stepPath('who'), PAYROLL_PATH)
  assert.equal(stepFromPath(`${PAYROLL_PATH}/nonsense`), 'who')
  assert.equal(stepFromPath('/employer'), 'who')
})

test('changing one answer from the review goes straight back to it', () => {
  for (const step of PAYROLL_STEPS) assert.equal(stepAfter(step, { fixing: true, people: 1 }), 'review')
})

test('changing a person in a team finishes that person first, then shows the team', () => {
  const next = (step) => stepAfter(step, { fixing: true, people: 3 })
  assert.deepEqual([next('who'), next('wallet'), next('pay'), next('team')], ['wallet', 'pay', 'team', 'review'])
  assert.equal(next('often'), 'review')
})

const LIZA = { person: { name: 'Liza Mendoza', wallet: 'GBWE6A…2LEIQN' }, people: 1, total: '120 XLM', each: '20 XLM', payouts: 6, cadence: 'month', day: 'Thu, Jan 21' }
const review = (change = {}) => renderToStaticMarkup(createElement(PayrollSentence, { terms: { ...LIZA, ...change }, onFix() {} }))
const said = (change) => review(change).replace(/<\/p>/g, ' | ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').replace(/ \| $/, '').trim()

test('the review says the whole payroll in one sentence, whatever its shape', () => {
  assert.equal(said(), 'Liza Mendoza gets 120 XLM in 6 paydays of 20 XLM, every month from Thu, Jan 21. | Paid into GBWE6A…2LEIQN')
  assert.equal(said({ payouts: 1 }), 'Liza Mendoza gets 120 XLM in one payday, on Thu, Jan 21. | Paid into GBWE6A…2LEIQN')
  assert.equal(said({ payouts: 1, day: null }), 'Liza Mendoza gets 120 XLM in one payday, right away. | Paid into GBWE6A…2LEIQN')
  assert.equal(said({ day: null }), 'Liza Mendoza gets 120 XLM in 6 paydays of 20 XLM, every month, starting right away. | Paid into GBWE6A…2LEIQN')
  assert.equal(said({ cadence: 'minute', day: '9:42:11 AM' }), 'Liza Mendoza gets 120 XLM in 6 paydays of 20 XLM, every minute from 9:42:11 AM. | Paid into GBWE6A…2LEIQN')
  assert.equal(said({ cadence: 'minute', payouts: 1, day: '9:42:11 AM' }), 'Liza Mendoza gets 120 XLM in one payday, at 9:42:11 AM. | Paid into GBWE6A…2LEIQN')
  assert.equal(said({ person: null, people: 4, total: '5,520 XLM' }), '4 people share 5,520 XLM in 6 paydays, every month from Thu, Jan 21.')
  assert.equal(said({ person: { name: '  ', wallet: null } }), 'Someone gets 120 XLM in 6 paydays of 20 XLM, every month from Thu, Jan 21. | Paid into no wallet yet')
})

test('every answer in the review can be changed, and a typed name stays private', () => {
  const labels = (change) => [...review(change).matchAll(/aria-label="([^"]+)"/g)].map((match) => match[1])
  assert.deepEqual(labels(), ['For: Liza Mendoza. Change', 'Total: 120 XLM. Change', 'How many: 6 paydays. Change', 'How often: every month. Change', 'Starting: Thu, Jan 21. Change', 'Their wallet: GBWE6A…2LEIQN. Change'])
  assert.deepEqual(labels({ person: null, people: 4 }).map((label) => label.split(':')[0]), ['For', 'Total', 'How many', 'How often', 'Starting'])
  assert.match(review(), /<button[^>]*data-private=""[^>]*>Liza Mendoza<\/button>/)
})

test('a wallet is set up one step at a time before it can lock anything', () => {
  const account = { needsFunding: false, needsTrustline: false, assetCode: 'XLM', faucet: null, balances: { xlm: 100, asset: 100, reservedXlm: 1 } }
  assert.equal(setupNeeded(account), null)
  assert.equal(setupNeeded({ ...account, needsFunding: true, needsTrustline: true }), 'fund')
  assert.equal(setupNeeded({ ...account, assetCode: 'USDC', needsTrustline: true }), 'trustline')
  const empty = { ...account, assetCode: 'USDC', faucet: { issuer: 'G' }, balances: { ...account.balances, asset: 0 } }
  assert.equal(setupNeeded(empty), 'test-usdc')
  assert.equal(setupNeeded(empty, false), null)
  assert.equal(setupNeeded({ ...empty, faucet: null }), null)
})
