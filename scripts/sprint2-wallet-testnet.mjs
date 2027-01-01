// Live Testnet smoke run. Only disposable accounts and issued test assets are used.
// The wallet approvals call the app's normal conversion code with programmatic signers.
import assert from 'node:assert/strict'
import { Asset, Claimant, Horizon, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk'
import { createServer } from 'vite'

const HORIZON = 'https://horizon-testnet.stellar.org'
const FRIENDBOT = 'https://friendbot.stellar.org'
const EXPECTED_FEE = 100
const EXPECTED_RESERVE = 5_000_000
const SHORT_BALANCE = '2.0000399'
const EXACT_BALANCE = '2.0000400'
const PAYOUT = '5'
const server = new Horizon.Server(HORIZON)

async function submit(key, operations) {
  const account = await server.loadAccount(key.publicKey())
  const fee = String(await server.fetchBaseFee())
  const builder = new TransactionBuilder(account, { fee, networkPassphrase: Networks.TESTNET })
  for (const operation of operations) builder.addOperation(operation)
  const transaction = builder.setTimeout(180).build()
  transaction.sign(key)
  const receipt = await server.submitTransaction(transaction)
  assert.equal(receipt.successful, true)
  return { receipt, transaction }
}

async function setUp() {
  const { records: [latest] } = await server.ledgers().order('desc').limit(1).call()
  assert.equal(latest.base_reserve_in_stroops, EXPECTED_RESERVE, 'The current Testnet reserve changed.')
  assert.equal(await server.fetchBaseFee(), EXPECTED_FEE, 'The current Testnet base fee changed.')

  const employer = Keypair.random()
  const issuer = Keypair.random()
  const workers = [
    { label: 'Varial stand-in', key: Keypair.random() },
    { label: 'xBull stand-in', key: Keypair.random() },
  ]
  const pair = {
    source: new Asset('USDC', issuer.publicKey()),
    destination: new Asset('PHPT', issuer.publicKey()),
  }

  const friendbot = new URL(FRIENDBOT)
  friendbot.searchParams.set('addr', employer.publicKey())
  const funding = await fetch(friendbot, { signal: AbortSignal.timeout(30_000) })
  assert.ok(funding.ok, `Testnet Friendbot returned HTTP ${funding.status}.`)
  await funding.body?.cancel()

  await submit(employer, [
    Operation.createAccount({ destination: issuer.publicKey(), startingBalance: '10' }),
    ...workers.map(({ key }) => Operation.createAccount({ destination: key.publicKey(), startingBalance: SHORT_BALANCE })),
    Operation.changeTrust({ asset: pair.source }),
    Operation.changeTrust({ asset: pair.destination }),
  ])
  await submit(issuer, [
    Operation.payment({ destination: employer.publicKey(), asset: pair.source, amount: '20' }),
    Operation.payment({ destination: employer.publicKey(), asset: pair.destination, amount: '20' }),
  ])

  const openedAt = String(Math.floor(Date.now() / 1000) - 120)
  const beforePayday = Claimant.predicateBeforeAbsoluteTime(openedAt)
  const { transaction } = await submit(employer, [
    Operation.manageSellOffer({ selling: pair.destination, buying: pair.source, amount: '20', price: '1' }),
    ...workers.map(({ key }) => Operation.createClaimableBalance({
      asset: pair.source,
      amount: PAYOUT,
      claimants: [
        new Claimant(key.publicKey(), Claimant.predicateNot(beforePayday)),
        new Claimant(employer.publicKey(), beforePayday),
      ],
    })),
  ])
  return { employer, pair, workers: workers.map((worker, index) => ({ ...worker, balanceId: transaction.getClaimableBalanceId(index + 1) })) }
}

async function main() {
  const vite = await createServer({
    configFile: false,
    mode: 'test',
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })

  try {
    const { allAnswered, conversionReadiness, readConversion } = await vite.ssrLoadModule('/src/lib/conversion-readiness.ts')
    const { approveConversion } = await vite.ssrLoadModule('/src/lib/conversion-approval.ts')
    const { employer, pair, workers } = await setUp()

    for (const { label, key, balanceId } of workers) {
      const address = key.publicKey()
      const account = async () => ({ address, network: 'TESTNET', networkPassphrase: Networks.TESTNET })
      let approvals = 0
      const wallet = {
        account,
        async sign(xdr) {
          approvals += 1
          const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET)
          tx.sign(key)
          return tx.toXDR()
        },
      }
      const read = async () => {
        let stop
        const facts = await new Promise((resolve) => {
          stop = readConversion(server, { address, balanceId, pair, amount: PAYOUT, opensAt: null, wallet: account }, (partial) => {
            if (allAnswered(partial)) resolve(partial)
          }, { attempt: (check) => check() })
        })
        stop()
        return conversionReadiness(facts, { address, amount: PAYOUT, pair })
      }

      const short = await read()
      assert.equal(short.state, 'attention', `${label} should require more XLM.`)
      assert.equal(short.checks.assets.why?.is, 'xlm')
      assert.equal(short.checks.assets.why.short, 1n)
      assert.equal(short.quote, null)
      assert.equal(approvals, 0)

      const { receipt: topUp } = await submit(employer, [
        Operation.payment({ destination: address, asset: Asset.native(), amount: '0.0000001' }),
      ])
      const ready = await read()
      assert.equal(ready.state, 'ready', `${label} should be ready at the exact balance.`)
      assert.ok(ready.quote)
      assert.equal(await server.fetchBaseFee(), EXPECTED_FEE, 'The conversion fee changed before approval.')
      const receipt = await approveConversion(wallet, server, ready.quote)
      assert.equal(approvals, 1)
      const record = await server.transactions().transaction(receipt.hash).call()
      assert.equal(record.successful, true)
      const { records } = await server.operations().forTransaction(receipt.hash).call()
      assert.deepEqual(records.map(({ type }) => type), [
        'change_trust', 'change_trust', 'claim_claimable_balance', 'path_payment_strict_send',
      ])
      assert.equal(records[2].balance_id, balanceId)
      assert.equal(records[3].amount, '5.0000000')
      console.log(JSON.stringify({
        wallet: label, shortXlm: SHORT_BALANCE, readyXlm: EXACT_BALANCE,
        topUp: topUp.hash, conversion: receipt.hash, closedAt: record.created_at,
        feeStroops: record.fee_charged, receivedPhpt: records[3].amount,
      }))
    }
  } finally {
    await vite.close()
  }
}

main().catch((error) => {
  console.error(error.response?.data?.extras?.result_codes ?? error.message)
  process.exitCode = 1
})
