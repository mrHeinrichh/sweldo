import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { arrive, HOLES, indexAtTap, indexTyped, labelReach, pairedOn, presence, resist, restingIndex, roll, runningOn, sizeForWhole, STEP, stepOf } from '../src/ui/dial-math.ts'
import { aboutMoney, formatMoney } from '../src/state/amount.ts'
import { setupNeeded } from '../src/features/account/setup.ts'
import { PAYROLL_PATH, PAYROLL_STEPS, placeInstead, stepAfter, stepBefore, stepFromPath, stepPath } from '../src/features/payroll/steps.ts'
import { isNamed, rollSample } from '../src/lib/schedule.ts'

const server = await createServer({ mode: 'test', logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null } })
after(() => server.close())
const { DialFace } = await server.ssrLoadModule('/src/ui/Dial.tsx')
const { MenuList } = await server.ssrLoadModule('/src/ui/Menu.tsx')
const { PayrollSentence } = await server.ssrLoadModule('/src/features/payroll/PayrollSentence.tsx')
const { NameAnswer } = await server.ssrLoadModule('/src/features/payroll/NameAnswer.tsx')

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
  // Both ends of a label, one hole after another: a long one reaches far enough out to be level with the next.
  for (const out of [240, 640]) {
    const tap = (holes, step = STEP) => indexAtTap(out * Math.cos(holes * step), out * Math.sin(holes * step), 1, 4, step)
    assert.deepEqual([-1, 0, 1, 2].map((holes) => tap(holes)), [0, 1, 2, 3])
    assert.deepEqual([-2, 3].map((holes) => tap(holes)), [null, null])
    assert.equal(tap(1, stepOf(30)), 2)
  }
  assert.equal(indexAtTap(-10, 0, 1, 4), null)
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

/** Every label a wheel draws, with how strongly it shows and how far down it sits. */
const drawn = (props) => [...renderToStaticMarkup(createElement(DialFace, { width: 900, rim: 46, ...props })).matchAll(/opacity:([\d.]+)[^>]*translate\([-\d.]+px, ([-\d.]+)px\)[^>]*>([^<]+)<\/span>/g)]
  .map(([, opacity, y, label]) => ({ label, opacity: Number(opacity), y: Number(y) }))

test('the next choice is a whole word or nothing, never a slice of one', () => {
  for (const [room, pitch, width] of [[150, 1.5, 5.4], [230, 1.5, 0.6], [300, 1.2, 7]]) {
    const size = sizeForWhole(room, pitch, width)
    assert.ok(labelReach(size, pitch, width, STEP) <= room + 1, `${size} fits in ${room}`)
    assert.ok(labelReach(size * 1.1, pitch, width, STEP) > room, `${size} is as large as it can be`)
  }
  // Turned further round, a long label's far end swings out past a short one's.
  assert.ok(labelReach(60, 1.5, 6, STEP) > labelReach(60, 1.5, 1, STEP))
  const labels = ['Every minute', 'Every day', 'Every week', 'Every month', 'Every year'], widest = 5.4
  const roomy = { height: 2 * labelReach(60, 1.5, widest, STEP), size: 60, labels, position: 2, widest }
  assert.deepEqual(drawn(roomy).filter(({ opacity }) => opacity >= 0.5).map(({ label }) => label), ['Every day', 'Every week', 'Every month'])
  // The two beyond them would be cut by the edge, so they aren't there at all.
  assert.deepEqual(drawn(roomy).length, 3)
  assert.equal(drawn({ ...roomy, widest: undefined }).length, 5)
})

test('paydays in order start near the title, with the next one under the first', () => {
  for (const [height, lead] of [[302, 24], [440, 20], [190, 8]]) {
    const { size, line } = runningOn(height, lead, 80, 1.5, 3.2)
    assert.ok(line - size * 0.45 >= lead - 0.01, 'the first is never cut by the title')
    assert.ok(line + labelReach(size, 1.5, 3.2, STEP) <= height + 1, 'and the next is whole')
    const [first, next] = drawn({ height, size, line, labels: ['Dec 31', 'Jan 7', 'Jan 14'], position: 0, widest: 3.2 })
    assert.deepEqual([first.label, first.opacity, first.y], ['Dec 31', 1, line])
    assert.equal(next.label, 'Jan 7')
    assert.ok(next.y > line)
  }
})

test('a wheel of two opens with the pair in the middle, and shows both whichever is in front', () => {
  const step = stepOf(40), labels = ['Paying my team', 'Getting paid'], widest = 7.3
  for (const [height, largest] of [[420, 84], [311, 84], [335, 42]]) {
    const { size, line } = pairedOn(height, largest, 1.25, widest, step)
    assert.ok(size <= largest)
    for (const position of [0, 1]) {
      const both = drawn({ height, size, line, pitch: 1.25, holes: 40, labels, position, widest })
      assert.deepEqual(both.map(({ opacity }) => opacity).sort(), [0.5, 1], `both are whole at ${height} with ${labels[position]} in front`)
      if (position === 0) assert.ok(Math.abs((both[0].y + both[1].y) / 2 - height / 2) < size * 0.1, 'the pair is in the middle')
    }
  }
})

test('money is read at a glance: two decimals, and it says when that is rounded', () => {
  assert.deepEqual(['222.2222222', '2000', '1234567.891', 250, '1,800.5', 0].map(formatMoney), ['222.22', '2,000', '1,234,567.89', '250', '1,800.5', '0'])
  assert.deepEqual(['0.0333333', '0.0000001', '0.5'].map(formatMoney), ['0.0333', '0.0000001', '0.5'], 'a small amount never reads as nothing')
  assert.equal(formatMoney(2222222222n), '222.22', 'stroops too')
  assert.deepEqual(['222.2222222', '250', '0.0333333', 2222222222n, 2500000000n].map(aboutMoney), ['about 222.22', '250', 'about 0.0333', 'about 222.22', '250'])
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

const naming = (person) => renderToStaticMarkup(createElement(NameAnswer, { person: { id: '1', employee: '', total: '', ...person }, onName() {} }))

test('a sample name waits in gray and says it can be typed over, until somebody types one', () => {
  const [sample] = rollSample(1).names
  const waiting = naming({ name: sample, sampleName: sample })
  assert.match(waiting, new RegExp(`placeholder="${sample}"`)); assert.match(waiting, / value=""/)
  assert.match(waiting, />Sample<\/span>/); assert.match(waiting, /This is a sample name\. Type over it, or keep it for a test\./)
  const typed = naming({ name: 'Heidi', sampleName: sample })
  assert.match(typed, / value="Heidi"/); assert.doesNotMatch(typed, /sample/i); assert.match(typed, /Only you see this name\./)
  const blank = naming({ name: '' })
  assert.match(blank, /placeholder="Ana Santos"/); assert.doesNotMatch(blank, /sample/i, 'an example isn’t a name that is used')
})

test('only a name somebody typed counts as theirs', () => {
  assert.deepEqual([{ name: 'Ana Santos', sampleName: 'Ana Santos' }, { name: '' }, { name: '  ', sampleName: 'Ana Santos' }].map(isNamed), [false, false, false])
  assert.deepEqual([{ name: 'Heidi', sampleName: 'Ana Santos' }, { name: 'Ana Santos' }].map(isNamed), [true, true])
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

test('nobody is asked to lock sample data: with nothing typed, a later question never opens', () => {
  assert.equal(placeInstead('who', false), null, 'the first question is where a payroll starts')
  for (const step of ['wallet', 'pay', 'team', 'often', 'many', 'start']) assert.equal(placeInstead(step, false), PAYROLL_PATH, step)
  assert.equal(placeInstead('review', false), '/employer', 'it may be locked by now, and the list shows it')
  for (const step of PAYROLL_STEPS) assert.equal(placeInstead(step, true), null, `${step}, with something typed`)
})
