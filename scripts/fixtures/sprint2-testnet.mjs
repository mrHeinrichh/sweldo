import { resolveObjectURL } from 'node:buffer'
import { Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk'

// Stand-ins for the acceptance tests: a Stellar Testnet, a wallet and a browser. The ledger answers the web addresses
// Horizon answers, in the shapes Horizon answers with, and what the app sends to it is what it then lists. Any other
// request fails, so nothing leaves this computer. No hash or address here is a receipt or a person.

const HORIZON = 'https://horizon-testnet.stellar.org'
const iso = (time) => new Date(time).toISOString().replace(/\.\d{3}Z$/, 'Z')
export const keys = (byte) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, byte))

const named = (asset) => (asset.isNative() ? 'native' : `${asset.code}:${asset.issuer}`)
function predicate(xdr) {
  const kind = xdr.switch().name
  if (kind === 'claimPredicateNot') return { not: predicate(xdr.notPredicate()) }
  if (kind === 'claimPredicateBeforeAbsoluteTime') {
    const seconds = Number(xdr.absBefore())
    return { abs_before: iso(seconds * 1000), abs_before_epoch: String(seconds) }
  }
  throw new Error(`Sweldo doesn’t use ${kind}.`)
}
/** An operation the way Horizon lists it. */
const listed = {
  createClaimableBalance: ({ asset, amount, claimants }) => ({
    type: 'create_claimable_balance', asset: named(asset), amount, claimants: claimants.map((claimant) => ({ destination: claimant.destination, predicate: predicate(claimant.predicate) })),
  }),
  claimClaimableBalance: ({ balanceId }, source) => ({ type: 'claim_claimable_balance', balance_id: balanceId, claimant: source }),
  changeTrust: ({ line }) => ({ type: 'change_trust', asset_code: line.code, asset_issuer: line.issuer }),
  pathPaymentStrictSend: ({ sendAmount, destMin }) => ({ type: 'path_payment_strict_send', source_amount: sendAmount, destination_min: destMin, amount: destMin }),
}

export function testnet() {
  const accounts = new Map()
  const balances = new Map()
  const transactions = new Map()
  const net = {
    /** Everything it was asked, such as "GET /accounts/G…". */
    asked: [],
    /** The rates `paths/strict-send` answers with. */
    paths: [],
    /** The codes it refuses the next transactions with. It lists them all the same, as failed. */
    refuses: null,
    /** Nobody can reach it. */
    down: false,
    /** Something it was asked that it can't answer. The test fails for it. */
    trouble: null,
    transactions, balances,
    now: () => Date.now(),
    /** What `accounts/:id` holds. `spendable` is in stroops, on top of what Stellar makes the account keep. */
    holds(address, { spendable, lines = [], sponsoring = 0 }) {
      const native = spendable + BigInt(2 + lines.length + sponsoring) * 5_000_000n
      accounts.set(address, {
        _links: { data: { href: `${HORIZON}/accounts/${address}/data/{key}`, templated: true } },
        id: address, account_id: address, sequence: '4100000000000001', subentry_count: lines.length, num_sponsoring: sponsoring, num_sponsored: 0, data: {},
        last_modified_ledger: 954_000, last_modified_time: iso(net.now() - 86_400_000), thresholds: {}, flags: {}, signers: [],
        balances: [...lines.map(({ asset, balance = 0n }) => ({
          asset_type: 'credit_alphanum4', asset_code: asset.code, asset_issuer: asset.issuer, balance: decimal(balance), limit: '922337203685.4775807',
          buying_liabilities: '0.0000000', selling_liabilities: '0.0000000', is_authorized: true,
        })), { asset_type: 'native', balance: decimal(native), buying_liabilities: '0.0000000', selling_liabilities: '0.0000000' }],
      })
    },
    /** Simulate a transaction that Horizon no longer lists. */
    forget: (hash) => transactions.delete(hash),
  }

  const page = (records) => ({ _links: {}, _embedded: { records } })
  const gone = [404, { status: 404, title: 'Resource Missing' }]
  function send(xdr) {
    const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET)
    const hash = tx.hash().toString('hex')
    const successful = !net.refuses
    const created_at = iso(net.now())
    const operations = tx.operations.map((operation, index) => {
      const listOperation = listed[operation.type]
      if (!listOperation) throw new Error(`Unsupported fixture operation: ${operation.type}`)

      return {
        id: `${transactions.size + 1}-${index}`,
        source_account: tx.source,
        transaction_hash: hash,
        transaction_successful: successful,
        created_at,
        ...listOperation(operation, tx.source),
      }
    })
    transactions.set(hash, { hash, successful, source_account: tx.source, created_at, operations })
    if (!successful) return [400, { status: 400, title: 'Transaction Failed', extras: { result_codes: net.refuses } }]
    operations.forEach((operation, index) => {
      if (operation.type === 'create_claimable_balance') {
        const id = tx.getClaimableBalanceId(index)
        balances.set(id, { id, asset: operation.asset, amount: operation.amount, sponsor: tx.source, claimants: operation.claimants, history: [operation], open: true })
      }
      if (operation.type === 'claim_claimable_balance') {
        const balance = balances.get(operation.balance_id)
        balance.open = false
        balance.history.push(operation)
      }
    })
    return [200, { hash, successful, ledger: 1 }]
  }
  function answer(method, { pathname, searchParams }, body) {
    if (method === 'POST' && pathname === '/transactions') return send(new URLSearchParams(body).get('tx'))
    const [, what, id, more] = pathname.split('/')
    if (method !== 'GET') return null
    if (what === 'accounts' && !more) return accounts.has(id) ? [200, accounts.get(id)] : gone
    if (what === 'ledgers') return [200, page([{ sequence: 1, closed_at: iso(net.now() - 3000) }])]
    if (what === 'fee_stats') return [200, { last_ledger_base_fee: '100' }]
    if (what === 'paths' && id === 'strict-send') return [200, page(net.paths.map((path) => ({ ...path, source_amount: searchParams.get('source_amount') })))]
    if (what === 'claimable_balances') {
      const balance = balances.get(id)
      if (!balance) return gone
      if (more === 'operations') return [200, page(balance.history)]
      return balance.open ? [200, { ...balance, history: undefined, open: undefined }] : gone
    }
    if (what === 'transactions') {
      const found = transactions.get(id)
      if (!found) return gone
      return [200, more === 'operations' ? page(found.operations) : { ...found, operations: undefined }]
    }
    return null
  }
  net.fetch = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input)
    const method = init.method?.toUpperCase() ?? 'GET'
    net.asked.push(`${method} ${url.pathname}`)
    let found
    try {
      found = net.down ? [503, { status: 503 }] : url.origin === HORIZON && answer(method, url, init.body)
      if (!found) throw new Error(`The tests ask nobody else, and this was for ${method} ${url}`)
    } catch (error) {
      net.trouble = error
      found = [400, { status: 400, title: 'Bad Request' }]
    }
    return Response.json(found[1], { status: found[0] })
  }
  return net
}
const decimal = (stroops) => `${stroops / 10_000_000n}.${String(stroops % 10_000_000n).padStart(7, '0')}`

/** A wallet on Testnet. It signs what it's shown, or says no, and remembers being asked. */
export function signer(key, { kind = 'freighter-extension' } = {}) {
  const wallet = {
    kind, address: key.publicKey(), asked: [], refuses: false,
    account: async () => ({ address: key.publicKey(), network: 'TESTNET', networkPassphrase: Networks.TESTNET }),
    sign: async (xdr) => {
      wallet.asked.push(xdr)
      if (wallet.refuses) throw new Error('You declined the request in Varial. Nothing was submitted.')
      const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET)
      tx.sign(key)
      return tx.toXDR()
    },
  }
  return wallet
}

/** A browser nobody has used yet. Its tabs share what is kept between visits, and each has its own session. */
export function browser() {
  const listeners = new Set(), sessions = [], written = []
  const store = (changed = () => {}) => {
    const held = new Map()
    return {
      held, getItem: (key) => held.get(key) ?? null,
      setItem: (key, value) => { held.set(key, String(value)); written.push(String(value)); changed() },
      removeItem: (key) => { if (held.delete(key)) changed() },
    }
  }
  const localStorage = store(() => listeners.forEach((listener) => listener()))
  const saved = []
  return {
    localStorage,
    /** Everything it has kept, in both places. */
    kept: () => [localStorage, ...sessions].flatMap(({ held }) => [...held].flat()).join('\n'),
    /** Everything it was ever given to keep, also for a moment. */
    written,
    /** Files it was given to save, in the order they came. */
    saved,
    tab() {
      const sessionStorage = store()
      sessions.push(sessionStorage)
      return { localStorage, sessionStorage, setTimeout: () => 0, addEventListener: (type, listener) => { if (type === 'storage') listeners.add(listener) } }
    },
    document: {
      visibilityState: 'visible', hidden: false, addEventListener: () => {}, removeEventListener: () => {}, body: { append: () => {} },
      createElement: () => ({ click() { saved.push(resolveObjectURL(this.href).text().then((text) => ({ name: this.download, text }))) }, remove() {} }),
    },
  }
}
