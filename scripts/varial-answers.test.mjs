import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { formatJsonRpcError, formatJsonRpcResult } from '@walletconnect/jsonrpc-utils'
import { answerAtOnce, skipEmptyRefusals } from '../src/lib/wallets/answers.ts'
import { joinTabs } from '../src/lib/wallets/shared-relay.ts'

// Varial can be running twice on one phone. Then the copy nobody sees refuses
// what the other one shows and signs, and the refusal is here first.

const settle = async () => { for (let i = 0; i < 40; i += 1) await Promise.resolve() }
/** What the other side receives: an Error loses its message on the way. */
const sent = (answer) => JSON.stringify(answer)
const REFUSED_BY_THE_OLDER_ONE = sent(formatJsonRpcError(1, new Error("No matching key. session topic doesn't exist: one")))
const APPROVED = sent(formatJsonRpcResult(1, { signedXDR: 'AAAA' }))

/** A tab with the topics it has keys for. Messages are plain JSON here, and "?" can't be read. */
function tab(...topics) {
  const relayer = { heard: [], restartTransport: async () => {}, async onMessageEvent({ message }) { this.heard.push(message) } }
  const crypto = { reads: 0, hasKeys: (topic) => topics.includes(topic), async decode(_topic, message) { this.reads += 1; if (message === '?') throw new Error('Unsupported state'); return message === '' ? undefined : JSON.parse(message) } }
  skipEmptyRefusals({ relayer, crypto })
  return { relayer, crypto, get heard() { return relayer.heard }, hear: (message, topic = 'one') => relayer.onMessageEvent({ topic, message }) }
}

test('the approval still counts after an older copy of Varial refused the same request', async () => {
  assert.equal(REFUSED_BY_THE_OLDER_ONE, '{"id":1,"jsonrpc":"2.0","error":{}}')
  const page = tab('one'); await page.hear(REFUSED_BY_THE_OLDER_ONE); assert.deepEqual(page.heard, [])
  await page.hear(APPROVED); assert.deepEqual(page.heard, [APPROVED])
})
test('every refusal of Varial’s own says why, and is heard', async () => {
  for (const why of ['User rejected the request', 'O usuário rejeitou a solicitação', 'User not authenticated', 'Error: Failed to sign transaction', 'Please switch to Test Net in Varial Settings and try again', 'Connection not found. Please try creating a new connection or switch to another account which has the connection in your Varial wallet']) {
    const page = tab('one'), refusal = sent({ id: 1, jsonrpc: '2.0', error: { code: 5000, message: why } }); await page.hear(refusal); assert.deepEqual(page.heard, [refusal], why)
  }
})
test('a code is a reason too', async () => {
  const page = tab('one'), refusal = sent({ id: 1, jsonrpc: '2.0', error: { code: 5000 } }); await page.hear(refusal); assert.deepEqual(page.heard, [refusal])
})
test('everything else is WalletConnect’s to judge: requests, other topics, and what can’t be read', async () => {
  const page = tab('one'), ended = sent({ id: 2, jsonrpc: '2.0', method: 'wc_sessionDelete', params: { code: 6000, message: 'User disconnected.' } }), nothing = sent(formatJsonRpcResult(3, null))
  for (const message of [ended, nothing, '?', '']) await page.hear(message)
  assert.deepEqual(page.heard, [ended, nothing, '?', '']); const { reads } = page.crypto
  await page.hear(REFUSED_BY_THE_OLDER_ONE, 'somebody else’s'); assert.equal(page.heard.at(-1), REFUSED_BY_THE_OLDER_ONE); assert.equal(page.crypto.reads, reads, 'a topic without keys isn’t even tried')
})
test('it’s left out as well when another tab heard it, and the approval gets through', async () => {
  const channels = [], tabs = ['one', 'one'].map((topic) => {
    const page = tab(topic), channel = { onmessage: null, postMessage: (data) => channels.forEach((other) => { if (other !== channel) other.onmessage?.({ data }) }) }
    channels.push(channel); joinTabs(page.relayer, channel); return page
  })
  const [asker, other] = tabs; await other.hear(REFUSED_BY_THE_OLDER_ONE); await other.hear(APPROVED); await settle(); assert.deepEqual([asker.heard, other.heard], [[APPROVED], [APPROVED]])
})
test('a WalletConnect without this step is left as it is', () => { const relayer = {}; skipEmptyRefusals({ relayer, crypto: {} }); assert.deepEqual(relayer, {}) })

// ---- Having the answer at once

function history() {
  const listeners = new Set()
  return { listeners, on: (event, listener) => { assert.equal(event, 'history_updated'); listeners.add(listener) }, off: (_event, listener) => { listeners.delete(listener) }, tell: (params, response) => listeners.forEach((listener) => listener({ id: 1, topic: 'one', request: { method: 'wc_sessionRequest', params: { chainId: 'stellar:testnet', request: { method: 'stellar_signXDR', params, expiryTimestamp: 1 } } }, response })) }
}
const outcome = async (promise) => { let is = 'waiting'; promise.then((value) => { is = value }, (error) => { is = `no: ${error.message}` }); await settle(); return is }

test('an approval that’s here doesn’t wait for the relay to confirm the question', async () => {
  const past = history(), params = { xdr: 'AAAA' }; let confirm
  const answer = answerAtOnce(past, params, () => new Promise((resolve) => { confirm = resolve })); assert.equal(await outcome(answer), 'waiting')
  past.tell(params, { result: 'signed' }); assert.equal(await outcome(answer), 'signed'); confirm('signed'); await settle(); assert.equal(past.listeners.size, 0, 'nothing is left listening')
})
test('nor does a no', async () => {
  const past = history(), params = { xdr: 'AAAA' }, answer = answerAtOnce(past, params, () => new Promise(() => {})); answer.catch(() => {})
  past.tell(params, { error: { code: 5000, message: 'User rejected the request' } }); assert.equal(await outcome(answer), 'no: User rejected the request')
})
test('the answer to another question isn’t taken for this one, even if it asked for the same', async () => {
  const past = history(), params = { xdr: 'AAAA' }, answer = answerAtOnce(past, params, () => new Promise(() => {}))
  past.tell({ xdr: 'AAAA' }, { result: 'the earlier one' }); past.tell(params, undefined); past.listeners.forEach((listener) => listener({ request: { method: 'wc_sessionExtend' }, response: { result: true } })); assert.equal(await outcome(answer), 'waiting')
})
test('a question that never got out, or ran out, still says so', async () => {
  const past = history(); assert.equal(await outcome(answerAtOnce(past, {}, async () => { throw new Error('Request expired. Please try again.') })), 'no: Request expired. Please try again.')
  assert.equal(await outcome(answerAtOnce(past, {}, async () => 'signed')), 'signed'); assert.equal(past.listeners.size, 0)
})

test('the installed WalletConnect still works the way this counts on', () => {
  const read = (name) => readFileSync(createRequire(import.meta.url).resolve(name), 'utf8'), core = read('@walletconnect/core'), client = read('@walletconnect/sign-client')
  const has = (code, pattern, what) => assert.ok(pattern.test(code), what)
  has(core, /async onMessageEvent\(/, 'every message goes through this step'); has(core, /this\.hasKeys\s*=/, 'it says which topics it has keys for'); has(core, /this\.decode\s*=/, 'and reads their messages')
  has(core, /updated:\s*["']history_updated["']/, 'an answer is noted under this name'); has(core, /\.response\s*=\s*\w+\.isJsonRpcError\((\w+)\)\s*\?\s*\{\s*error:\s*\1\.error\s*\}\s*:\s*\{\s*result:\s*\1\.result\s*\}/, 'as an error or a result')
  has(client, /history\.resolve\((\w+)\)[;,]\s*await this\.onRelayEventResponse\(/, 'before the question hears it')
  has(client, /request:\s*\{\s*\.\.\.\w+,\s*expiryTimestamp:/, 'the question keeps its own params'); has(client, /"session_request",\s*\w+\)[;,]?[\s\S]{0,40}listenerCount\(\w+\)\s*===\s*0/, 'and only the first answer counts')
})
