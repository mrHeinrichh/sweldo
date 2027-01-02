import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

// Somebody who has never seen a wallet is taken through one step at a time: the
// pictures show the very thing the words say, and the button is whatever is next.

const seen = { wallet: {}, account: {}, form: {}, refill: {}, test: null }
globalThis.__sweldoGuided = seen
const STAND_INS = {
  wallet: 'export const useWallet = () => globalThis.__sweldoGuided.wallet',
  account: 'export const useAccount = () => globalThis.__sweldoGuided.account',
  'payroll-form': 'export const usePayrollForm = () => globalThis.__sweldoGuided.form; export const hasValidAddress = (person) => /^G[A-Z2-7]{55}$/.test(person.employee)',
  refill: 'export const useRefill = () => globalThis.__sweldoGuided.refill',
  sharing: 'export const useSharedTest = () => globalThis.__sweldoGuided.test; export const testSharing = { required: true }',
  toast: 'export const useToast = () => () => {}',
}
/** No wallet is installed here, and nothing in these tests opens one. */
const WALLETS = `export { walletName } from '/src/lib/wallets/names.ts'; export const varialIsHere = () => false, isMobileBrowser = () => false, openFreighter = () => {}`
const server = await createServer({
  // No app config, so no dependency cache is written and a dev server in this folder keeps working.
  configFile: false, mode: 'test', logLevel: 'error', envDir: '/nonexistent', optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  plugins: [{
    name: 'guided-test-doubles', enforce: 'pre',
    resolveId(source, importer) {
      const name = source.match(/\/state\/([\w-]+)$/)?.[1]
      if (!importer?.includes('/src/')) return
      if (name in STAND_INS) return `\0guided-${name}`
      if (source.endsWith('/lib/wallets')) return '\0guided-wallets'
    },
    load(id) { if (id.startsWith('\0guided-')) return id === '\0guided-wallets' ? WALLETS : STAND_INS[id.slice(8)] },
  }],
})
after(async () => { delete globalThis.__sweldoGuided; await server.close() })
const shots = await server.ssrLoadModule('/src/features/wallet/shots.tsx')
const { Guide } = await server.ssrLoadModule('/src/features/wallet/Guide.tsx')
const { VarialScreen } = await server.ssrLoadModule('/src/features/wallet/VarialScreens.tsx')
const { approveGuide } = await server.ssrLoadModule('/src/features/wallet/ApproveGuide.tsx')
const { WalletAnswer } = await server.ssrLoadModule('/src/features/payroll/PersonAnswers.tsx')
const { useLockStep } = await server.ssrLoadModule('/src/features/payroll/useLockStep.tsx')
const { QuestionBar } = await server.ssrLoadModule('/src/ui/Question.tsx')
const { Collapse } = await server.ssrLoadModule('/src/ui/Notice.tsx')
const { sheetView } = await server.ssrLoadModule('/src/features/wallet/sheet-view.ts')

const html = (type, props) => renderToStaticMarkup(createElement(type, props))
const words = (markup) => markup.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '’').replace(/\s+/g, ' ').trim()
const count = (text, part) => text.split(part).length - 1
const GUIDES = Object.entries(shots).map(([name, list]) => ({ name, list, device: name.endsWith('_IN_BROWSER') ? 'window' : 'phone' }))
/** What a line calls something that has no words on it, only a picture. */
const NOT_WRITTEN = { gear: 'lucide-settings', copy: 'lucide-copy', Varial: 'vs-face', 'white button': 'is-yes', 'secret words': 'vs-words' }

test('every tap in a guide is on the screen beside it, under the name the line gives it', () => {
  assert.ok(GUIDES.length > 10)
  for (const { name, list, device } of GUIDES) for (const { screen, tap, say } of list) {
    const line = renderToStaticMarkup(createElement('p', null, say)), where = `${name}: ${words(line)}`
    const drawn = html(VarialScreen, { screen, tap, device })
    assert.equal(count(drawn, 'vs-ring'), tap ? 1 : 0, `one thing is ringed. ${where}`)
    // "Come back here. Click Paste." is about the page they come back to, not about a window that has closed.
    if (screen === 'icon' && !tap) continue
    for (const [, named] of line.matchAll(/<b>([^<]+)<\/b>/g)) {
      const mark = NOT_WRITTEN[named]
      assert.ok(mark ? drawn.includes(mark) : words(drawn).toLowerCase().includes(named.toLowerCase()), `“${named}” is on it. ${where}`)
    }
  }
})

test('a picture that is too short for the whole screen moves along to what is tapped', () => {
  const onPhone = new Map(GUIDES.filter(({ device }) => device === 'phone').flatMap(({ list }) => list.map(({ screen, tap, y }) => [`${screen} ${tap}`, y])))
  for (const { name, list, device } of GUIDES) for (const { screen, tap, y } of list) {
    // The icon in a browser's own bar is at the very top, where every picture starts.
    if (!tap || tap === 'icon') continue
    const where = `${name}: ${tap} on ${screen}`
    assert.ok(y > 0, `says how far down it is. ${where}`)
    // The browser's bar pushes the same screen further down.
    if (device === 'window' && onPhone.has(`${screen} ${tap}`)) assert.ok(y >= onPhone.get(`${screen} ${tap}`), `is below the browser’s bar. ${where}`)
  }
})

test('a guide says tap on a phone and click on a computer', () => {
  for (const { name, list, device } of GUIDES) {
    const said = words(list.map(({ say }) => renderToStaticMarkup(createElement('p', null, say))).join(' '))
    assert.doesNotMatch(said, device === 'window' ? /\btap/i : /\bclick/i, name)
  }
})

test('the way to Test Net ends on Test Net, and never on the list that only looks like it', () => {
  for (const list of [shots.TO_TEST_NET, shots.TO_TEST_NET_IN_BROWSER]) {
    const last = list.filter(({ tap }) => tap).at(-1)
    assert.deepEqual([last.screen, last.tap], ['choose', 'test'])
    assert.ok(list.length <= 6)
  }
  const network = html(VarialScreen, { screen: 'network', tap: 'box', device: 'phone' })
  assert.match(network, /vs-lesser">.*Main Net.*Test Net/, 'the other list stands back')
})

test('a guide has one step in front, all of them written out, and a way to hold it still', () => {
  const guide = html(Guide, { shots: shots.TO_TEST_NET, label: 'How to switch' })
  assert.equal(count(guide, 'aria-current="step"'), 1)
  assert.equal(count(guide, '<li>'), shots.TO_TEST_NET.length)
  assert.match(guide, /aria-label="Pause the pictures"/)
  assert.match(guide, /class="guide-device" aria-hidden="true"/, 'the lines say all of it to somebody who can’t see the pictures')
})

test('saying yes is shown in the wallet that asks, and not at all for one that isn’t drawn', () => {
  assert.match(renderToStaticMarkup(approveGuide('freighter-extension')), /is-window.*Click <b>Confirm<\/b>/)
  assert.match(renderToStaticMarkup(approveGuide('freighter-mobile')), /is-phone.*white button/)
  assert.deepEqual([approveGuide('xbull'), approveGuide(undefined)], [null, null])
})

const G = 'GCKST6NOL2KPIGA5E6KPRSNYSB5IGJMR4MVWWHJSBKOJEFNS7SDXKD6H'
const ME = 'GDRLVEEOYC36'
const person = (employee) => ({ id: '1', name: 'Joy Aquino', employee, total: '100' })
const asked = (employee, attempts = 0) => {
  seen.wallet = { session: { address: ME } }
  seen.form = { state: { recipients: [person(employee)], payouts: 3 }, amountPerPayout: () => '10' }
  return html(WalletAnswer, { person: person(employee), attempts })
}

test('a wallet address is ticked off rule by rule while it’s typed', () => {
  const ticks = (employee) => count(asked(employee), '<li class="is-ok">')
  assert.deepEqual(['', 'G', G.slice(0, 30), G].map(ticks), [0, 1, 1, 3])
  assert.match(words(asked(G.slice(0, 30))), /30 of 56 characters/)
  assert.match(asked(G), /answer-box is-good/)
})

test('a wrong address says what is wrong and what to do, before anybody presses Next', () => {
  const wrong = asked('0x52908400098527886E0F7030069857D2E4169EE7')
  assert.match(wrong, /answer-box is-bad/)
  assert.match(words(wrong), /This is an Ethereum address\. A Stellar wallet address starts with G\./)
  assert.match(words(asked(`${G.slice(0, -1)}A`)), /One character in this address is wrong\./)
  assert.doesNotMatch(asked(''), /is-bad/, 'an empty box isn’t wrong yet')
  assert.match(words(asked('', 1)), /There’s no address yet\. Paste Joy’s wallet address in the box\./)
  assert.doesNotMatch(asked(G.slice(0, 30)), /is-bad/, 'and neither is one that’s being typed')
})

const Lock = () => { const { detail, button } = useLockStep(() => {}); return createElement('div', null, createElement('p', null, detail), button) }
const covered = { covered: true, short: null, spare: 87950000000n, reserves: 0n, freeXlmCovers: false }
const lock = ({ session = { address: ME, kind: 'freighter-extension', network: 'TESTNET', onTestnet: true }, account = {}, form = {}, due = false, gives = false } = {}) => {
  const native = { isNative: () => true }
  seen.wallet = { session, openSheet() {} }
  seen.account = { needsFunding: false, needsTrustline: false, assetCode: 'XLM', asset: native, faucet: null, balances: { xlm: 10000, asset: 10000, reservedXlm: 1 }, error: null, checkedAt: Date.now(), checking: false, unanswered: false, funding: false, fundingAsset: false, enabling: false, ...account }
  seen.form = { state: { notice: null, recipients: [person(G)], payouts: 3 }, problems: { missingAddresses: 0, ownWallet: 0, invalidAmounts: 0, overLimit: false }, cover: covered, totalLockedUnits: 1000000000n, balanceCount: 3, ...form }
  seen.refill = { gives, getAsset() {} }
  seen.test = due ? { answeredAt: null, receipts: [{ hash: 'a'.repeat(64), kind: 'payroll' }] } : { answeredAt: '2026-12-25T00:00:00.000Z', receipts: [] }
  const page = html(Lock, {})
  return { label: words(page.match(/<button[^>]*data-tour="lock".*?<\/button>|<button[^>]*class="sw-button[^"]*tone-primary.*?<\/button>/)[0]), says: words(page), main: count(page, 'tone-primary') }
}

/** A payroll in test dollars, in a wallet that has none of them or too few. */
const short = (amount, { xlm = 9000, trusted = false, of = 'asset' } = {}) => ({
  account: { assetCode: 'USDC', asset: { isNative: () => false }, needsTrustline: !trusted, balances: { xlm, asset: 0, reservedXlm: 1, trusted } },
  form: { cover: { ...covered, covered: false, short: { units: BigInt(amount * 1e7), of } } },
})
const inUsdc = [
  // One button for all of it: the wallet's room for USDC comes in the same approval as the USDC.
  [{ gives: true, ...short(1200) }, 'Get free USDC', /./],
  [{ gives: true, ...short(1200, { trusted: true }) }, 'Get free USDC', /./],
  [{ gives: true, ...short(1_000_000, { trusted: true }) }, 'Get free USDC', /./],
  // Getting it takes a little XLM: 2 for the market at most, 0.5 held for the USDC, and the fees.
  [{ gives: true, ...short(1200, { xlm: 3.4 }) }, 'Get free money', /needs a little XLM to get USDC\. It’s free, and has no real value\./],
  // More than anybody tests with is a slip of the finger.
  [{ gives: true, ...short(1_000_001, { trusted: true }) }, 'Change the amount', /./],
  // Nobody gives any away: the way it was before there was a market.
  [{ ...short(1200) }, 'Enable USDC', /can’t hold USDC yet\. Enabling it takes one approval\./],
  [{ ...short(1200, { trusted: true }) }, 'Change the amount', /./],
  // It's the XLM that is short, and USDC is no answer to that.
  [{ gives: true, ...short(3, { xlm: 2, trusted: true, of: 'xlm' }) }, 'Change the amount', /./],
]

test('before a payroll is locked, the button is always the next thing to do', () => {
  const cases = [
    [{ session: null }, 'Connect wallet', /You need a wallet to lock it\./],
    [{ session: { address: ME, kind: 'freighter-extension', network: 'PUBLIC', onTestnet: false } }, 'Switch to Test Net', /another network/],
    [{ due: true }, 'Next', /One more step: 4 quick questions\./],
    [{ account: { needsFunding: true, balances: null } }, 'Get free money', /Your wallet is empty\./],
    [{ form: { cover: { ...covered, covered: false, short: { units: 1n, of: 'xlm' } } } }, 'Change the amount', /./],
    ...inUsdc,
    [{}, 'Lock payroll', /./],
  ]
  for (const [state, label, says] of cases) {
    const page = lock(state)
    assert.equal(page.label, label)
    assert.match(page.says, says)
    assert.equal(page.main, 1, `${label} is the only main button`)
  }
})

test('whoever connected or switched to Test Net is told so, and never asked where their wallet is again', () => {
  const view = (now) => sheetView({ asking: false, looking: false, slow: false, connectingKind: null, offersMoney: false, page: null, elsewhere: false, start: 'ask', ...now })
  const extension = { connectingKind: 'freighter-extension' }
  assert.deepEqual([
    view({}), view(extension), view({ elsewhere: true }),
    // Switched, and looked into. The way there may have led over a page turned by hand.
    view({ looking: true }), view({ looking: true, slow: true }), view({ looking: true, page: 'network' }),
    view({ offersMoney: true }),
  ], ['ask', 'waiting', 'switch', 'connected', 'connected', 'connected', 'new'])
  // Connected at once: the page that asked stays, and only a slow look gets one of its own.
  assert.deepEqual([view({ ...extension, looking: true }), view({ ...extension, looking: true, slow: true })], ['waiting', 'connected'])
  assert.deepEqual([view({ connectingKind: 'freighter-mobile' }), view({ connectingKind: 'freighter-mobile', looking: true, slow: true })], ['pairing', 'connected'])
  assert.equal(view({ asking: true, looking: true }), 'agree', 'nothing comes before sharing is agreed to')
})

test('a small laptop keeps the button on screen', () => {
  // Measured in a browser at 1280 x 593 and up: without these, Next is below the edge of the wallet address's page.
  const short = (file) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8').split('@media (min-width: 1024px) and (max-height: 719px)')[1] ?? ''
  assert.match(short('ui/question.css'), /--page-title: 43px/)
  assert.match(short('ui/question.css'), /runs-on\) \{ flex-basis: 190px/, 'and Claim on My pay')
  assert.match(short('features/payroll/flow.css'), /\.answer-tools \{ position: absolute/, 'help stands beside the label')
  assert.match(short('features/wallet/guide.css'), /--film: clamp\(188px/, 'and Cancel while Varial is asked')
})

test('what is folded away can’t be reached with the keyboard', () => {
  assert.match(html(Collapse, { open: false, children: 'x' }), /inert/)
  assert.doesNotMatch(html(Collapse, { open: true, children: 'x' }), /inert/)
})

test('the bar counts every step, the questions at the end included', () => {
  const bar = (at, of) => words(html(QuestionBar, { at, of, onBack() {}, onClose() {} }))
  assert.deepEqual([bar(0, 9), bar(8, 9), bar(9, 9)], ['Step 1 of 9', 'Step 9 of 9', 'All done'])
})
