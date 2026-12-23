import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { getSdkError } from '@walletconnect/utils'
import { phoneQuestions } from '../src/lib/wallets/ask-phone.ts'
import { connectionMemory } from '../src/lib/wallets/connection-memory.ts'
import { isAndroid, isIOS, isMobileBrowser, isPhone } from '../src/lib/wallets/device.ts'
import { connectAnyWay } from '../src/lib/wallets/ways.ts'
import { inSight, readInSight } from '../src/lib/in-sight.ts'

// A phone that scanned one code is asked the next time, and nobody has to scan
// again. The code is still there beside it, for every other phone.

const settle = async () => { for (let i = 0; i < 30; i += 1) await Promise.resolve() }
const DAY = 24 * 60 * 60_000

// ---- What the browser remembers

function storage(stored = {}) {
  const items = new Map(Object.entries(stored))
  return { items, getItem: (key) => items.get(key) ?? null, setItem: (key, value) => { items.set(key, value) }, removeItem: (key) => { items.delete(key) } }
}
const PHONE = { topic: 'one', address: 'GABC', here: false, until: 7 * DAY }

test('a phone is remembered for as long as Varial knows this browser', () => {
  let clock = 0
  const memory = connectionMemory(storage(), () => clock)
  assert.equal(memory.current(), null)
  memory.keep(PHONE)
  assert.deepEqual(memory.current(), PHONE)
  assert.equal(memory.current(), memory.current(), 'the same phone is the same object, or the page would draw itself forever')
  clock = 7 * DAY - 1; assert.deepEqual(memory.current(), PHONE)
  clock = 7 * DAY; assert.equal(memory.current(), null)
})
test('an older connection that ends doesn’t take the newer one with it', () => {
  const memory = connectionMemory(storage(), () => 0)
  memory.keep(PHONE); memory.forget('another'); assert.deepEqual(memory.current(), PHONE)
  memory.forget('one'); assert.equal(memory.current(), null)
  memory.keep(PHONE); memory.forget(); assert.equal(memory.current(), null)
})
test('every tab knows the same phone, and hears when that changes', () => {
  const shared = storage(), here = connectionMemory(shared, () => 0), there = connectionMemory(shared, () => 0)
  let told = 0; const off = here.subscribe(() => { told += 1 })
  here.keep(PHONE); assert.deepEqual(there.current(), PHONE)
  there.forget(); assert.equal(here.current(), null, 'read again every time')
  here.keep(PHONE); here.forget(); assert.equal(told, 3); off(); here.keep(PHONE); assert.equal(told, 3)
})
test('storage that is damaged, full or empty only means scanning again', () => {
  for (const damaged of ['', '{', 'null', '[]', '"one"', '{"topic":"one"}', '{"topic":"one","address":"GABC","here":"yes","until":1}']) {
    assert.equal(connectionMemory(storage({ 'sweldo-varial-v1': damaged }), () => 0).current(), null, damaged)
  }
  connectionMemory({ ...storage(), setItem() { throw new Error('QuotaExceededError') } }, () => 0).keep(PHONE)
})

// ---- Asking that phone

/** Varial on a phone, answering from the test. */
function varial() {
  const asked = []
  const questions = phoneQuestions((topic, onSent) => new Promise((resolve, reject) => {
    asked.push({ topic, arrive: onSent, yes: () => resolve(true), unknown: () => resolve(false), no: (message) => reject(new Error(message)) })
  }))
  const confirm = (topic = 'one', given = new AbortController()) => {
    const seen = { sent: 0 }
    return Object.assign(seen, { given, answer: questions.confirm(topic, () => { seen.sent += 1 }, given.signal) })
  }
  return { asked, questions, confirm }
}

test('the page says when the phone has the request, and connects on the yes', async () => {
  const { asked, confirm } = varial(), waiting = confirm()
  await settle(); assert.equal(waiting.sent, 0); asked[0].arrive(); await settle(); assert.equal(waiting.sent, 1)
  asked[0].yes(); assert.equal(await waiting.answer, 'yes')
})
test('going back and in again doesn’t put a second request on the phone', async () => {
  const { asked, confirm } = varial(), first = confirm(); asked[0].arrive(); await settle()
  first.given.abort(); await assert.rejects(first.answer, { name: 'AbortError' })
  const second = confirm(); await settle(); assert.deepEqual([asked.length, second.sent], [1, 1], 'the one from before is still waiting in Varial')
  asked[0].yes(); assert.equal(await second.answer, 'yes')
  confirm(); assert.equal(asked.length, 2, 'an answered one is over')
})
test('a request that ran out is sent again while somebody is still there', async () => {
  const { asked, confirm } = varial(), waiting = confirm()
  asked[0].no('Request expired. Please try again.'); await settle(); assert.equal(asked.length, 2)
  asked[1].yes(); assert.equal(await waiting.answer, 'yes')
})
test('everything Varial says instead of a yes is told apart', async () => {
  const said = {
    'User rejected the request': 'declined',
    'User not authenticated': 'logged out',
    'Connection not found. Please try creating a new connection or switch to another account which has the connection in your Varial wallet': 'elsewhere',
    'Please switch to Testnet in Varial Settings and try again': 'elsewhere',
    'Failed to publish custom payload, please try again. id:1 tag:1108': 'unreached',
  }
  for (const [message, trouble] of Object.entries(said)) {
    const { asked, confirm } = varial(), waiting = confirm(); asked[0].no(message); assert.equal(await waiting.answer, trouble, message)
    const again = confirm(); assert.equal(asked.length, 2); asked[1].yes(); assert.equal(await again.answer, 'yes', 'and can be asked again')
  }
})
test('a phone that no longer knows this browser is not waited for', async () => {
  const ways = [({ asked }) => asked[0].unknown(), ({ asked }) => asked[0].no(getSdkError('USER_DISCONNECTED').message), ({ questions }) => questions.lost('one')]
  for (const end of ways) { const phone = varial(), waiting = phone.confirm(); end(phone); assert.equal(await waiting.answer, 'gone') }
  const { asked, questions, confirm } = varial(), waiting = confirm(); questions.lost('another'); asked[0].yes(); assert.equal(await waiting.answer, 'yes')
})

// ---- Every way to reach Varial at once

/** Something that can be answered from the test, and says whether it's still waited for. */
function way() {
  const made = { times: 0 }
  made.pair = (onLink, signal) => new Promise((resolve, reject) => { made.times += 1; Object.assign(made, { show: onLink, yes: resolve, no: (message) => reject(new Error(message)), signal }) })
  made.ask = (onSent, signal) => made.pair(onSent, signal)
  return made
}
function sheet({ phone = null, link = null, atOnce = true, opens = true } = {}) {
  const code = way(), seen = [], given = new AbortController()
  const connected = connectAnyWay({
    phone: phone && { address: 'GABC', ask: phone.ask }, link: link && { pair: link.pair, open: () => opens }, code: { pair: code.pair, atOnce },
    onWays: (ways) => seen.push(ways), signal: given.signal,
  })
  connected.catch(() => {})
  return { code, seen, given, connected, now: () => { const { phone, link, code } = seen.at(-1); return { phone, link, code } } }
}
const SESSION = { topic: 'one' }, asking = (sent, trouble = null) => ({ address: 'GABC', sent, trouble })

test('the phone is asked with the code beside it, and its yes ends the wait for a scan', async () => {
  const phone = way(), { code, connected, now } = sheet({ phone })
  assert.deepEqual(now(), { phone: asking(false), link: null, code: null }, 'there from the first moment')
  phone.show(); code.show('wc:1'); assert.deepEqual(now(), { phone: asking(true), link: null, code: 'wc:1' })
  phone.yes(SESSION); assert.deepEqual(await connected, { session: SESSION, here: false }); assert.equal(code.signal.aborted, true)
})
test('another phone can scan the code while the first one is being asked', async () => {
  const phone = way(), { code, connected } = sheet({ phone }); code.show('wc:1'); code.yes(SESSION)
  assert.deepEqual(await connected, { session: SESSION, here: false }); assert.equal(phone.signal.aborted, true)
})
test('a no from the phone leaves the code there, and the phone can be asked again', async () => {
  const phone = way(), { code, seen, connected, now } = sheet({ phone }); code.show('wc:1')
  phone.yes('declined'); await settle(); assert.deepEqual(now(), { phone: asking(false, 'declined'), link: null, code: 'wc:1' })
  seen.at(-1).askAgain(); seen.at(-1).askAgain(); assert.deepEqual([phone.times, now().phone], [2, asking(false)], 'once, however often it’s pressed')
  phone.no('broken'); await settle(); assert.deepEqual(now().phone, asking(false, 'unreached'))
  seen.at(-1).askAgain(); phone.yes(SESSION); assert.equal((await connected).session, SESSION)
})
test('without a phone that knows this browser, the code is what’s left', async () => {
  const phone = way(), { code, connected, now } = sheet({ phone }); code.show('wc:1'); phone.yes(null); await settle()
  assert.deepEqual(now(), { phone: null, link: null, code: 'wc:1' })
  code.yes(SESSION); await connected
})
test('Varial opened on this device is known to be here', async () => {
  const link = way(), { code, seen, connected, now } = sheet({ link, atOnce: false })
  assert.equal(code.times, 0, 'on a phone nobody has to look at a code'); link.show('wc:1'); assert.deepEqual(now(), { phone: null, link: { uri: 'wc:1', opened: true }, code: null })
  seen.at(-1).showCode(); seen.at(-1).showCode(); assert.equal(code.times, 1, 'until they ask for one'); code.show('wc:2'); link.show(null); assert.deepEqual(now(), { phone: null, link: null, code: 'wc:2' })
  link.yes(SESSION); assert.deepEqual(await connected, { session: SESSION, here: true })
})
test('a new connection that is refused ends the attempt, with the reason', async () => {
  for (const which of ['link', 'code']) { const link = way(), attempt = sheet({ link }); (which === 'link' ? link : attempt.code).no('User not authenticated'); await assert.rejects(attempt.connected, /not authenticated/) }
})
test('closing the sheet ends every wait, and nothing shows up afterwards', async () => {
  const phone = way(), link = way(), { code, seen, given, connected } = sheet({ phone, link }); given.abort(); await assert.rejects(connected, { name: 'AbortError' })
  const drawn = seen.length; phone.show(); link.show('wc:1'); code.show('wc:2'); phone.yes('declined'); await settle()
  assert.equal(seen.length, drawn); assert.deepEqual([phone, link, code].map(({ signal }) => signal.aborted), [true, true, true])
})

// ---- Which device this is

const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Mobile Safari/537.36'
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'
const MAC_OPERA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36 OPR/138.0.0.0'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'
function device({ userAgent, touch = 0, coarse = false, standalone, screen: [width, height] }) {
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent, maxTouchPoints: touch, ...(standalone !== undefined && { standalone }) }, configurable: true })
  globalThis.window = { screen: { width, height }, matchMedia: () => ({ matches: coarse }) }
  try { return [isPhone() ? 'phone' : isMobileBrowser() ? 'tablet' : 'computer', isAndroid() ? 'Android' : isIOS() ? 'iOS' : ''].join(' ').trim() } finally { delete globalThis.window; Object.defineProperty(globalThis, 'navigator', was) }
}
test('a phone or tablet that says it’s a computer is still opened by the tap', () => {
  const devices = {
    'Android phone': [{ userAgent: ANDROID, touch: 5, coarse: true, screen: [412, 915] }, 'phone Android'],
    'the same phone with Desktop site on, as measured in Chrome 154': [{ userAgent: LINUX, touch: 5, coarse: true, screen: [412, 915] }, 'phone Android'],
    'iPhone': [{ userAgent: IPHONE, touch: 5, coarse: true, standalone: false, screen: [390, 844] }, 'phone iOS'],
    'the same iPhone asking for the desktop website, as measured in Safari 26': [{ userAgent: MAC, touch: 5, coarse: true, standalone: false, screen: [390, 844] }, 'phone iOS'],
    'iPad': [{ userAgent: MAC, touch: 5, coarse: true, standalone: false, screen: [820, 1180] }, 'tablet iOS'],
    'iPad with a keyboard and trackpad': [{ userAgent: MAC, touch: 5, coarse: false, standalone: false, screen: [1180, 820] }, 'tablet iOS'],
    'Android tablet': [{ userAgent: ANDROID.replace('Mobile ', ''), touch: 5, coarse: true, screen: [800, 1280] }, 'tablet Android'],
    'Android tablet with Desktop site on': [{ userAgent: LINUX, touch: 5, coarse: true, screen: [800, 1280] }, 'tablet Android'],
    'Mac': [{ userAgent: MAC, screen: [1512, 982] }, 'computer'],
    'Mac with Opera': [{ userAgent: MAC_OPERA, screen: [1512, 982] }, 'computer'],
    'Linux laptop': [{ userAgent: LINUX, screen: [1366, 768] }, 'computer'],
    'Linux laptop with a touchscreen': [{ userAgent: LINUX, touch: 10, screen: [1920, 1080] }, 'computer'],
    'Windows laptop with a touchscreen': [{ userAgent: WINDOWS, touch: 10, coarse: true, screen: [1280, 720] }, 'computer'],
  }
  for (const [name, [is, expected]] of Object.entries(devices)) assert.equal(device(is), expected, name)
})

// ---- Coming back to the page

/** A page that goes behind Varial and comes back. */
function page(visibilityState = 'visible') {
  const listeners = new Set()
  return { visibilityState, listeners, addEventListener: (_event, listener) => listeners.add(listener), removeEventListener: (_event, listener) => listeners.delete(listener), turn(state) { this.visibilityState = state; for (const listener of [...listeners]) listener() } }
}
/** Stellar, answering from the test. */
function stellar() {
  const reads = []
  return { reads, read: () => new Promise((resolve, reject) => { reads.push({ answer: resolve, fail: () => reject(new TypeError('Failed to fetch')) }) }) }
}

test('what a phone cut off while Varial was in front is read again on the way back', async () => {
  const at = page('hidden'), { reads, read } = stellar(), pay = readInSight(read, at)
  reads[0].fail(); await settle(); assert.equal(reads.length, 1, 'nobody is looking yet')
  at.turn('visible'); assert.equal(reads.length, 2); reads[1].answer('your pay'); assert.equal(await pay, 'your pay'); assert.equal(at.listeners.size, 0)
})
test('a request that never got an answer isn’t waited for any longer than that', async () => {
  const at = page(), { reads, read } = stellar(), pay = readInSight(read, at)
  at.turn('hidden'); assert.equal(reads.length, 1); at.turn('visible'); assert.equal(reads.length, 2)
  reads[0].fail(); await settle(); reads[1].answer('your pay'); assert.equal(await pay, 'your pay', 'the old failure came late and says nothing')
})
test('an answer that made it while the page was away is there at once', async () => {
  const at = page('hidden'), { reads, read } = stellar(), pay = readInSight(read, at); reads[0].answer('your pay'); assert.equal(await pay, 'your pay'); at.turn('visible'); assert.equal(reads.length, 1)
})
test('a failure in front of somebody is told right away', async () => {
  const at = page(), { reads, read } = stellar(), pay = readInSight(read, at); reads[0].fail(); await assert.rejects(pay, /Failed to fetch/); assert.deepEqual([reads.length, at.listeners.size], [1, 0])
})
test('whoever waits for the page to be seen waits exactly that long', async () => {
  const at = page('hidden'); let seen = false; inSight(at).then(() => { seen = true }); await settle(); assert.equal(seen, false)
  at.turn('visible'); await settle(); assert.equal(seen, true); assert.equal(at.listeners.size, 0); await inSight(at)
})

// ---- WalletConnect

test('the installed WalletConnect still says what this listens for', () => {
  const code = readFileSync(createRequire(import.meta.url).resolve('@walletconnect/sign-client'), 'utf8')
  assert.match(getSdkError('USER_DISCONNECTED').message, /disconnected/i); assert.match(code, /Request expired\. Please try again\./)
  assert.match(code, /onSessionDeleteRequest\s*=[\s\S]{0,300}cleanupPendingSentRequestsForTopic\([\s\S]{0,120}USER_DISCONNECTED[\s\S]{0,60}deleteSession\(/, 'ending the connection in Varial answers what was asked')
  assert.match(code, /events\.emit\(["']session_request_sent["']/); assert.match(code, /this\.extend\s*=\s*async[\s\S]{0,1200}acknowledged:/)
})
