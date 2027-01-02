import test, { after, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { pairings } from '../src/lib/wallets/pairing.ts'

// Connecting the Varial app: a tap opens it and it asks by itself. Nobody copies
// a link, waits for one, or ends up in an app store with Varial installed.

const settle = async () => { for (let i = 0; i < 30; i += 1) await Promise.resolve() }
const until = () => new AbortController()
/** WalletConnect, handing out links that can be answered from the test. */
function relay() {
  const asked = [], left = [], clock = { now: 0 }
  const links = pairings({
    ask: async () => {
      if (relay.offline) throw new Error('No internet connection detected.')
      const made = { uri: `wc:${asked.length + 1}` }
      made.approval = () => new Promise((resolve, reject) => { made.approve = () => resolve(`session ${made.uri}`); made.refuse = (message) => reject(new Error(message)) })
      asked.push(made)
      return made
    },
    leave: (session) => left.push(session),
    now: () => clock.now,
  })
  return { asked, left, clock, links }
}
afterEach(() => { relay.offline = false })

test('the link is there before anyone taps, and the tap uses that one', async () => {
  const { asked, links } = relay()
  assert.equal(links.link(), null)
  links.prepare(); links.prepare(); await settle()
  assert.equal(links.link(), 'wc:1')
  const seen = [], connected = links.connect((uri) => seen.push(uri), until().signal); await settle()
  assert.deepEqual([seen, asked.length], [['wc:1'], 1], 'one request, however often it was prepared')
  asked[0].approve(); assert.equal(await connected, 'session wc:1')
  assert.equal(links.link(), null, 'an answered link is never opened again')
})
test('an older link is replaced, so there are always minutes left to answer', async () => {
  const { asked, clock, links } = relay()
  links.prepare(); await settle(); clock.now = 119_999; links.prepare(); await settle(); assert.deepEqual([links.link(), asked.length], ['wc:1', 1])
  clock.now = 120_000; assert.equal(links.link(), null); links.prepare(); await settle(); assert.deepEqual([links.link(), asked.length], ['wc:2', 2])
})
test('going back and tapping again at once opens the same link, and Varial asks again', async () => {
  const { asked, left, links } = relay(), first = until(), seen = []
  const cancelled = links.connect((uri) => seen.push(uri), first.signal); await settle()
  first.abort(); const again = links.connect((uri) => seen.push(uri), until().signal); await assert.rejects(cancelled, { name: 'AbortError' }); await settle(); assert.deepEqual(seen, ['wc:1', 'wc:1'])
  asked[0].approve(); assert.equal(await again, 'session wc:1'); assert.deepEqual(left, [], 'somebody was waiting')
})
test('an approval nobody waits for any more is ended, not kept', async () => {
  const { asked, left, links } = relay(), given = until(), cancelled = links.connect(() => {}, given.signal).catch(() => {}); await settle(); given.abort(); await cancelled
  asked[0].approve(); await settle(); assert.deepEqual(left, ['session wc:1'])
})
test('a link that runs out is replaced while the person is still there', async () => {
  const { asked, links } = relay(), seen = [], connected = links.connect((uri) => seen.push(uri), until().signal); await settle()
  asked[0].refuse('Proposal expired'); await settle(); assert.deepEqual(seen, ['wc:1', null, 'wc:2'], 'the old one is gone before the new one is there'); asked[1].approve(); assert.equal(await connected, 'session wc:2')
})
test('a refusal is final, and the next tap starts over', async () => {
  const { asked, links } = relay(), refused = links.connect(() => {}, until().signal); await settle(); asked[0].refuse('User rejected.'); await assert.rejects(refused, /rejected/)
  const seen = [], connected = links.connect((uri) => seen.push(uri), until().signal); await settle(); assert.deepEqual(seen, ['wc:2']); asked[1].approve(); await connected
})
test('a link that couldn’t be prepared says nothing until somebody taps', async () => {
  const { asked, links } = relay(); relay.offline = true; links.prepare(); await settle(); assert.equal(links.link(), null)
  await assert.rejects(links.connect(() => {}, until().signal), /No internet/); relay.offline = false
  const connected = links.connect(() => {}, until().signal); await settle(); asked[0].approve(); assert.equal(await connected, 'session wc:1')
})

const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'silent' })
const { insideVarial, openFreighter, properBrowser } = await vite.ssrLoadModule('/src/lib/wallets/walletconnect.ts')
// Only now: Node cleans up as soon as the tests above are done, even in the middle of loading.
after(() => vite.close())
const PIXEL = 'Mozilla/5.0 (Linux; Android 17; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'
/** Asks something as if the page were open in this browser. */
function inBrowser(userAgent, ask, { isActive, stellar } = {}) {
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent, userActivation: isActive === undefined ? undefined : { isActive } }, configurable: true })
  globalThis.window = { location: { href: 'here' }, stellar }
  try { return ask() } finally { delete globalThis.window; Object.defineProperty(globalThis, 'navigator', was) }
}
/** Where the page goes when Varial is opened from this phone, and whether it says it was. */
const opens = (userAgent, link, isActive) => inBrowser(userAgent, () => { const asked = openFreighter(link); assert.equal(asked, window.location.href !== 'here'); return window.location.href }, { isActive })
const LINK = 'wc:abc@2?expiryTimestamp=1&symKey=def', SENT = 'wc-redirect?uri=wc%3Aabc%402%3FexpiryTimestamp%3D1%26symKey%3Ddef'

test('a tap opens Varial with the request, never a store', () => {
  assert.equal(opens(PIXEL, LINK, true), `intent://${SENT}#Intent;scheme=freighterwallet;package=org.stellar.freighterwallet;end`)
  assert.equal(opens(IPHONE, LINK, true), `freighterwallet://${SENT}`)
  assert.equal(opens(PIXEL, undefined, true), 'intent://#Intent;scheme=freighterwallet;package=org.stellar.freighterwallet;end', 'to sign something, Varial only has to come forward')
  assert.equal(opens(IPHONE, undefined, true), 'freighterwallet://')
})
test('too long after the tap, Android is not asked: it would refuse. An iPhone asks the person', () => {
  assert.equal(opens(PIXEL, LINK, false), 'here')
  assert.equal(opens(IPHONE, LINK, false), `freighterwallet://${SENT}`)
  assert.match(opens(PIXEL, LINK, undefined), /^intent:/, 'an older browser that can’t say is asked anyway')
})
test('Varial’s own browser calls itself an iPhone, also on Android, and gets the plain link', () => {
  assert.equal(opens(`${IPHONE} FreighterMobile/1.33.30`, LINK, false), `freighterwallet://${SENT}`)
})
test('inside another app, like Messenger, people are sent to a browser that can open Varial', () => {
  const messenger = 'Mozilla/5.0 (Linux; Android 17; Pixel 10 Build/CP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/154.0.0.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;]'
  const onIphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;]'
  assert.deepEqual([messenger, onIphone, PIXEL, IPHONE].map((userAgent) => inBrowser(userAgent, properBrowser)), ['Chrome', 'Safari', null, null])
})
test('Varial’s own browser is recognised by what it leaves on the page', () => {
  assert.equal(inBrowser(IPHONE, insideVarial, { stellar: { provider: 'freighter', platform: 'mobile' } }), true)
  assert.equal(inBrowser(IPHONE, insideVarial), false)
})
