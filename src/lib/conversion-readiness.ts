import type { Horizon } from '@stellar/stellar-sdk'
import {
  bestRoute, checkPayout, checkTrustlines, ConversionProblem, conversionQuote, currentPayout, latestLedgerTime, minimumReceived, QUOTE_LIFETIME_MS, requireSupported,
  type Account, type ConversionPair, type ConversionQuote, type ConversionRoute, type Payout, type WhyNot,
} from './claim-convert.ts'
import { readInSight } from './in-sight.ts'
import { payrollTerms, type LedgerOperation } from './payroll-ledger.ts'
import { conversionShortage, walletBalances } from './wallet-funds.ts'
import { isOnTestnet, requireTestnetAccount } from './wallets/signing.ts'
import type { WalletAccount } from './wallets/types.ts'

// Whether a payday can be claimed and converted right now, one check at a time, before anybody is asked to approve it.
// The rules are the ones signing goes by. Here they're all looked at, instead of stopping at the first that fails.

export type Answer<T> = { is: T } | { failed: unknown }

/** What has come back so far. What isn't here is still being asked. */
export type ConversionFacts = {
  wallet?: Answer<WalletAccount>
  payout?: Answer<Payout>
  ledgerTime?: Answer<number>
  account?: Answer<Account>
  route?: Answer<ConversionRoute>
}

/** Every question has its answer, whatever it was. */
export const allAnswered = (facts: ConversionFacts) =>
  (['wallet', 'payout', 'ledgerTime', 'account', 'route'] as const).every((question) => facts[question])

export type ConversionCheckId = 'wallet' | 'payday' | 'assets' | 'rate'
export type ConversionCheck = { state: 'checking' | 'ready' } | { state: 'attention'; why: WhyNot; message: string }
export type ConversionReadiness = {
  /** Checking until all four are settled, then ready only if every one of them is. */
  state: 'checking' | 'ready' | 'attention'
  checks: Record<ConversionCheckId, ConversionCheck>
  /** What comes out of it at the rate Stellar gave, whatever else is in the way. */
  receives: string | null
  /** Only when it's ready. */
  quote: ConversionQuote | null
}

const STILL_ASKING = Symbol('still asking')

function known<T>(answer: Answer<T> | undefined): T {
  if (!answer) throw STILL_ASKING
  if ('failed' in answer) throw answer.failed
  return answer.is
}

/** For a check that can do without it. Whatever went wrong there is another check's to say. */
const settled = <T>(answer: Answer<T> | undefined): T | null => (answer && 'failed' in answer ? null : known(answer))

function check(look: () => void): ConversionCheck {
  try { look(); return { state: 'ready' } } catch (stop) {
    if (stop === STILL_ASKING) return { state: 'checking' }
    return stop instanceof ConversionProblem
      ? { state: 'attention', why: stop.why, message: stop.message }
      : { state: 'attention', why: { is: 'unread' }, message: 'No answer came. Check your connection and try again.' }
  }
}

/** Payroll names the employer beside the worker, so that they can cancel it until payday. Taking it back isn't being paid. */
const isOwnPayroll = (payout: Payout, address: string) =>
  payrollTerms({ ...payout, type: 'create_claimable_balance', source_account: address } as unknown as LedgerOperation, address) !== null

export function conversionReadiness(facts: ConversionFacts, { address, amount, pair, now = Date.now() }: {
  address: string; amount: string; pair: ConversionPair; now?: number
}): ConversionReadiness {
  const checks: ConversionReadiness['checks'] = {
    wallet: check(() => {
      const wallet = known(facts.wallet)
      // Signing's own rule decides. This only tells its two answers apart.
      try { requireTestnetAccount(wallet, address) } catch (error) {
        throw new ConversionProblem({ is: isOnTestnet(wallet) ? 'account' : 'network' }, (error as Error).message)
      }
    }),
    payday: check(() => {
      const payout = known(facts.payout)
      if (isOwnPayroll(payout, address)) throw new ConversionProblem({ is: 'not-yours' }, 'You locked this payday for someone else, so it isn’t yours to claim.')
      checkPayout(payout, address, known(facts.ledgerTime))
    }),
    assets: check(() => {
      const account = known(facts.account)
      const payout = settled(facts.payout)
      if (payout) requireSupported(payout, pair)
      const missing = checkTrustlines(account, pair.source, pair.destination, amount, settled(facts.route)?.receives ?? '0')
      const { short, freeXlmCovers } = conversionShortage(walletBalances(account, pair.source), missing.length)
      if (short > 0n) throw new ConversionProblem({ is: 'xlm', short, freeXlmCovers }, 'Not enough test XLM for trustline reserves and fees. Fund the worker wallet and retry.')
    }),
    rate: check(() => {
      const { receives, at } = known(facts.route)
      minimumReceived(receives)
      if (now >= at + QUOTE_LIFETIME_MS) throw new ConversionProblem({ is: 'expired' }, 'Your quote expired. Refresh it before signing.')
    }),
  }
  const states = Object.values(checks).map(({ state }) => state)
  const state = states.includes('checking') ? 'checking' : states.includes('attention') ? 'attention' : 'ready'
  return {
    state,
    checks,
    receives: facts.route && 'is' in facts.route ? facts.route.is.receives : null,
    quote: state === 'ready' ? conversionQuote({ address, payout: known(facts.payout), account: known(facts.account), route: known(facts.route), pair }) : null,
  }
}

/** After this, no answer is the answer. One that still comes is used. */
const ANSWER_MS = 15_000
/** The newest ledger is always a few seconds old, so a payday that opened this moment isn't open by Stellar's clock yet. */
const onlyJustOpened = (opensAt: number, now: number) => now >= opensAt && now - opensAt < 15_000
const LOOK_AGAIN_MS = 2000
const pause = (milliseconds: number) => new Promise<void>((resolve) => { setTimeout(resolve, milliseconds) })

async function heldBy(server: Horizon.Server, address: string) {
  try { return await server.loadAccount(address) } catch (error) {
    if ((error as { response?: { status?: number } }).response?.status !== 404) throw error
    throw new ConversionProblem({ is: 'empty' }, 'This wallet isn’t on Stellar Testnet yet. Use “Get free money”, then try again.')
  }
}

/**
 * Asks everything a conversion depends on, all of it at once, and passes on what is known each time an answer comes.
 * It only reads. Returns how to stop.
 */
export function readConversion(server: Horizon.Server, { address, balanceId, amount, opensAt, pair, wallet }: {
  address: string
  balanceId: string
  amount: string
  /** When the payday opens, as far as the page knows. */
  opensAt: number | null
  pair: ConversionPair
  /** The account the wallet is on right now, found out without asking anybody. */
  wallet: () => Promise<WalletAccount>
}, onFacts: (facts: ConversionFacts) => void, { patience = ANSWER_MS, attempt = readInSight, now = Date.now, wait = pause }: {
  patience?: number
  attempt?: (read: () => Promise<void>) => Promise<void>
  now?: () => number
  wait?: (milliseconds: number) => Promise<void>
} = {}): () => void {
  let facts: ConversionFacts = {}
  let stopped = false
  const tell = (more: ConversionFacts) => {
    if (stopped) return
    facts = { ...facts, ...more }
    onFacts(facts)
  }

  const ask = <K extends keyof ConversionFacts>(what: K, question: () => Promise<Extract<ConversionFacts[K], { is: unknown }>['is']>) => {
    attempt(() => new Promise((resolve, reject) => {
      const patient = setTimeout(() => reject(new Error('No answer in time.')), patience)
      question()
        .then((is) => { tell({ [what]: { is } }); resolve() }, reject)
        .finally(() => clearTimeout(patient))
    })).catch((failed: unknown) => tell({ [what]: { failed } }))
  }

  ask('wallet', wallet)
  ask('payout', () => currentPayout(server, balanceId))
  ask('account', () => heldBy(server, address))
  ask('route', () => bestRoute(server, amount, pair))
  ask('ledgerTime', async () => {
    let time = await latestLedgerTime(server)
    while (!stopped && opensAt !== null && time < opensAt && onlyJustOpened(opensAt, now())) {
      await wait(LOOK_AGAIN_MS)
      time = await latestLedgerTime(server)
    }
    return time
  })
  return () => { stopped = true }
}
