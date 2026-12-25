import assert from 'node:assert/strict'
import test from 'node:test'
import { Keypair, StrKey } from '@stellar/stellar-sdk'
import { ADDRESS_LENGTH, checkAddress, readPasted } from '../src/lib/wallet-address.ts'

const pair = Keypair.random()
const G = pair.publicKey()
const S = pair.secret()
const other = Keypair.random().publicKey()

test('an address is found wherever it was copied from', () => {
  for (const text of [
    G,
    `  ${G}\n`,
    G.toLowerCase(),
    `Here is my wallet: ${G}. Thanks!`,
    `https://stellar.expert/explorer/testnet/account/${G}?order=desc`,
    `web+stellar:pay?destination=${G}&amount=5`,
    `${G.slice(0, 28)}\n${G.slice(28)}`,
    `\u200B${G}\u200B`,
    `${G} ${G}`,
  ]) assert.deepEqual(readPasted(text), { kind: 'address', address: G }, JSON.stringify(text))
  assert.deepEqual(checkAddress(G), { state: 'good' })
  assert.equal(G.length, ADDRESS_LENGTH)
})

test('two different addresses are never guessed between', () => {
  assert.deepEqual(readPasted(`${G}\n${other}`), { kind: 'several', count: 2 })
})

test('a secret is refused, whole, typed in part, or inside a message', () => {
  for (const text of [S, S.toLowerCase(), `my key ${S}`, `${S.slice(0, 20)} ${S.slice(20)}`, S.slice(0, 30), `${G} ${S}`]) {
    assert.deepEqual(readPasted(text), { kind: 'secret', what: 'key' }, 'a secret key')
  }
  const words = 'apple river stone cloud table green house light music paper chair ocean'
  for (const text of [words, words.toUpperCase(), words.replaceAll(' ', '\n'), words.replaceAll(' ', ', '), `${words} ${words}`]) {
    assert.deepEqual(readPasted(text), { kind: 'secret', what: 'words' }, 'recovery words')
  }
  // An ordinary sentence isn't one.
  assert.equal(readPasted('Please send it to my new wallet').kind, 'text')
})

test('half an address is not a mistake yet', () => {
  assert.deepEqual(checkAddress(''), { state: 'empty' })
  assert.deepEqual(checkAddress('G'), { state: 'typing', count: 1 })
  assert.deepEqual(checkAddress(G.slice(0, 40)), { state: 'typing', count: 40 })
  assert.deepEqual(readPasted(G.slice(0, 40).toLowerCase()), { kind: 'text', text: G.slice(0, 40) })
})

test('every wrong answer is named, and says what to do', () => {
  const typo = G.slice(0, 20) + (G[20] === 'A' ? 'B' : 'A') + G.slice(21)
  const contract = StrKey.encodeContract(Buffer.alloc(32, 7))
  const muxed = StrKey.encodeMed25519PublicKey(Buffer.alloc(40, 7))
  const cases = [
    [typo, /One character in this address is wrong/, true],
    [`${G}AB`, /too long.*58.*56/, true],
    ['GABC0', /“0” is never part of an address/, true],
    [contract, /an app’s address/, false],
    [muxed, /belongs to an exchange/, false],
    ['0x52908400098527886E0F7030069857D2E4169EE7', /Ethereum/, false],
    ['bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', /another coin/, false],
    ['ana@example.com', /email address/, false],
    ['ana*sweldo.com', /short name/, false],
    ['09171234567', /a number/, false],
    ['https://example.com/pay', /no wallet address in this link/, false],
    ['Ana', /isn’t a wallet address/, false],
    ['SABC', /secret key/, false],
  ]
  for (const [text, wrong, startsWithG] of cases) {
    const read = readPasted(text)
    assert.equal(read.kind, 'text', text)
    const check = checkAddress(read.text)
    assert.equal(check.state, 'bad', text)
    assert.match(check.wrong, wrong)
    assert.equal(check.startsWithG, startsWithG, text)
    assert.ok(check.fix.length > 10 && /[.]$/.test(check.fix), 'the fix is a sentence')
  }
})
