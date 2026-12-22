import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { joinTabs } from '../src/lib/wallets/shared-relay.ts'

const settle = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve() }
const never = () => new Promise(() => {})
/** Tabs of one browser, each with the topics it takes part in. Like WalletConnect, a tab ignores the rest and anything seen before. */
function browser(...topics) {
  const channels = []
  return topics.map((known) => {
    const channel = { onmessage: null, postMessage: (data) => channels.forEach((other) => { if (other !== channel) other.onmessage?.({ data }) }) }
    channels.push(channel)
    const relayer = { heard: [], restarts: 0, async restartTransport() { this.restarts += 1 }, async onMessageEvent({ topic, message }) { const item = `${topic}: ${message}`; if (known.includes(topic) && !this.heard.includes(item)) this.heard.push(item) } }
    relayer.comeForward = joinTabs(relayer, channel)
    return relayer
  })
}

test('an approval the relay gives to another tab still reaches the one that asked', async () => {
  const [asker, other] = browser(['session'], ['session']); await other.onMessageEvent({ topic: 'session', message: 'approved' }); await settle(); assert.deepEqual(asker.heard, ['session: approved'])
})
test('so does a new connection the other tab knows nothing about', async () => {
  const [connecting, other] = browser(['new pairing'], ['old session']); await other.onMessageEvent({ topic: 'new pairing', message: 'connected' }); await settle(); assert.deepEqual([connecting.heard, other.heard], [['new pairing: connected'], []])
})
test('nothing is passed around in circles or handled twice', async () => {
  const [a, b, c] = browser(['session'], ['session'], ['session']); await a.onMessageEvent({ topic: 'session', message: 'one' }); await b.onMessageEvent({ topic: 'session', message: 'one' }); await settle()
  for (const tab of [a, b, c]) assert.deepEqual(tab.heard, ['session: one'])
})
test('a tab connects again before it asks, unless the relay has just spoken to it', async () => {
  let clock = 0, times = 0; const relayer = { restartTransport: async () => { times += 1 }, onMessageEvent: async () => {} }, comeForward = joinTabs(relayer, null, { now: () => clock, wait: never })
  await comeForward(); await comeForward(); assert.equal(times, 2, 'every question, and every retry after cancelling')
  await relayer.onMessageEvent({ topic: 't', message: 'approved' }); clock = 9_999; await comeForward(); assert.equal(times, 2, 'a second approval right after the first'); clock = 10_000; await comeForward(); assert.equal(times, 3)
})
test('hearing something through another tab doesn’t count as being spoken to', async () => {
  const [asker, other] = browser(['session'], ['session']); await other.onMessageEvent({ topic: 'session', message: 'hello' }); await settle(); await asker.comeForward(); await other.comeForward(); assert.deepEqual([asker.restarts, other.restarts], [1, 0])
})
test('a reconnection that fails or hangs never stops the question', async () => {
  await joinTabs({ restartTransport: async () => { throw new Error('offline') } }, null, { wait: never })()
  const waits = []; await joinTabs({ restartTransport: never }, null, { wait: async (milliseconds) => { waits.push(milliseconds) } })(); assert.deepEqual(waits, [4_000])
})
test('a tab keeps its own message when the others can’t be reached, or stumble', async () => {
  const heard = [], relayer = { restartTransport: never, async onMessageEvent({ message }) { if (message === 'odd') throw new Error('odd'); heard.push(message) } }, channel = { onmessage: null, postMessage() { throw new Error('closed') } }
  joinTabs(relayer, channel); await relayer.onMessageEvent({ topic: 't', message: 'mine' }); channel.onmessage({ data: { topic: 't', message: 'odd' } }); await settle(); assert.deepEqual(heard, ['mine'])
})
test('the installed WalletConnect still passes every message through the step this uses', () => {
  const code = readFileSync(createRequire(import.meta.url).resolve('@walletconnect/core'), 'utf8')
  assert.match(code, /async onMessageEvent\(/); assert.match(code, /onProviderPayload\([\s\S]{0,900}this\.onMessageEvent\(/); assert.match(code, /async restartTransport\(/)
})
