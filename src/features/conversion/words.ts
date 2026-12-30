import { amountUnits, ConversionProblem, QUOTE_LIFETIME_MS, type WhyNot } from '../../lib/claim-convert.ts'
import type { ConversionCheck, ConversionCheckId, ConversionReadiness } from '../../lib/conversion-readiness.ts'
import { SubmissionExpired } from '../../lib/submission.ts'
import type { TransactionPhase } from '../../lib/transaction-progress.ts'
import { formatMoney, roughUnits } from '../../state/amount.ts'
import { friendlyError, resultCodes, wasDeclined } from '../../state/errors.ts'
import { countdownLabel } from '../../ui/format.ts'

// What the checks before a conversion are called, what each thing in the way asks of somebody, and how a try went that
// didn't go through.

export const CHECKS: ConversionCheckId[] = ['wallet', 'payday', 'assets', 'rate']

/** What the words are about. */
export type About = {
  /** The wallet app's name, and whether it can say which network it's on. */
  wallet: string
  saysNetwork: boolean
  address: string
  /** The payday, in USDC. */
  amount: string
}

const WHAT: Record<ConversionCheckId, string> = { wallet: 'Your wallet', payday: 'Your payday', assets: 'Your XLM', rate: 'The rate' }

/** "57", for a payday of 25 USDC that comes to 1,425 PHPT. */
const rateOf = (receives: string, amount: string) => formatMoney(amountUnits(receives) * 10_000_000n / amountUnits(amount))

/** One line of the checklist: what it's about, and how it stands. Nothing is said about it until it's known. */
export function checkLine(id: ConversionCheckId, check: ConversionCheck, receives: string | null, { wallet, saysNetwork, amount }: About): { what: string; value: string } {
  const line = (value: string, what = WHAT[id]) => ({ what, value })
  if (check.state !== 'attention') {
    if (check.state === 'checking') return line('')
    if (id === 'wallet') return line(saysNetwork ? `${wallet}, on Test Net` : `${wallet}, connected`)
    if (id === 'payday') return line(`${formatMoney(amount)} USDC, unlocked`)
    if (id === 'assets') return line('Enough for this')
    return line(`1 USDC is ${rateOf(receives ?? '0', amount)} PHPT`)
  }
  const { why } = check
  switch (why.is) {
    case 'network': return line('Not on Test Net')
    case 'account': return line('On another account')
    case 'locked': return line('Still locked')
    case 'gone': return line('Not there anymore')
    case 'not-yours': return line('Not yours')
    case 'unsupported': return line('Can’t be converted')
    case 'empty': return line('None yet')
    case 'xlm': return line(`${roughUnits(why.short, 'more')} short`)
    case 'unauthorized': return line('Blocked', `Room for ${why.asset}`)
    case 'full': return line('Full', `Room for ${why.asset}`)
    case 'no-route': return line('Nobody is trading')
    case 'too-small': return line('Too small')
    case 'expired': return line('Ran out')
    case 'unread': return line('No answer')
  }
}

/** How many seconds a rate still holds. The page's clock ticks once a second, so it can be a moment behind the quote. */
export const secondsLeft = (expiresAt: number, now: number) => Math.ceil(Math.min(QUOTE_LIFETIME_MS, Math.max(0, expiresAt - now)) / 1000)

/** What the button under it does about it. */
export type Remedy = 'switch' | 'money' | 'look' | 'rate' | 'leave'
export type InTheWay = { title: string; text: string; remedy: Remedy }

const AS_USDC = 'You can still claim it as USDC.'

function inTheWay(id: ConversionCheckId, why: WhyNot, { wallet, address }: About): InTheWay {
  const account = `the account that ends in ${address.slice(-4)}`
  switch (why.is) {
    case 'network': return { title: `${wallet} isn’t on Test Net.`, text: 'Sweldo uses free test money. Switch it, and this goes on by itself.', remedy: 'switch' }
    case 'account': return { title: `${wallet} is on another account.`, text: `This payday belongs to ${account}. Choose that one, then check again.`, remedy: 'look' }
    case 'locked': return { title: 'This payday is still locked.', text: why.opensIn === null ? 'Stellar hasn’t opened it yet.' : `By Stellar’s clock it opens in ${countdownLabel(why.opensIn)}.`, remedy: 'look' }
    case 'gone': return { title: 'This payday isn’t there anymore.', text: 'It was claimed already, or your employer cancelled it.', remedy: 'leave' }
    case 'not-yours': return { title: 'This payday isn’t yours to claim.', text: 'It was locked for another wallet.', remedy: 'leave' }
    case 'unsupported': return { title: 'This payday can’t be turned into PHPT.', text: 'You can still claim it as it is.', remedy: 'leave' }
    case 'empty': return { title: 'Your wallet is empty.', text: 'It needs a little test money to claim with. It’s free.', remedy: 'money' }
    case 'xlm': return {
      title: `Your wallet needs ${roughUnits(why.short, 'more')} more XLM for this.`,
      ...(why.freeXlmCovers ? { text: 'It’s free, and has no real value.', remedy: 'money' } : { text: 'Add it, then check again.', remedy: 'look' }),
    }
    case 'unauthorized': return { title: `Your wallet isn’t allowed to hold ${why.asset}.`, text: `Only whoever issues it can change that. ${why.asset === 'PHPT' ? AS_USDC : 'Your payday stays where it is.'}`, remedy: 'leave' }
    case 'full': return { title: `Your wallet has no room for more ${why.asset}.`, text: `Raise its limit for ${why.asset}, then check again.`, remedy: 'look' }
    case 'no-route': return { title: 'Nobody is trading PHPT.', text: 'Try again in a while, or claim it as USDC.', remedy: 'look' }
    case 'too-small': return { title: 'This payday is too small to convert.', text: AS_USDC, remedy: 'leave' }
    case 'expired': return { title: 'The rate ran out.', text: 'Get a new one to go on.', remedy: 'rate' }
    case 'unread': return id === 'wallet'
      ? { title: `${wallet} didn’t answer.`, text: `Open it, unlock it, and choose ${account}. Then check again.`, remedy: 'look' }
      : { title: 'Stellar didn’t answer.', text: 'Check your internet, then check again.', remedy: 'look' }
  }
}

/** Nothing anybody does about the rest makes these go away. */
const FINAL = new Set<WhyNot['is']>(['gone', 'not-yours', 'unsupported', 'too-small'])

/** The one thing to do first, and what that makes of the whole. `null` when nothing is in the way. */
export function firstInTheWay({ checks }: ConversionReadiness, about: About): (InTheWay & { why: WhyNot['is']; said: string }) | null {
  const all = CHECKS.flatMap((id) => { const check = checks[id]; return check.state === 'attention' ? [{ id, why: check.why }] : [] })
  // Whatever is done about the rest brings a new rate with it.
  const [first] = [...all.filter(({ why }) => FINAL.has(why.is)), ...all.filter(({ why }) => why.is !== 'expired'), ...all]
  if (!first) return null
  const { id, why } = first
  const words = inTheWay(id, why, about)
  return { ...words, why: why.is, said: why.is === 'expired' ? words.title : FINAL.has(why.is) ? 'Can’t be converted.' : 'Not ready yet.' }
}

/** How the last try went, when it didn't go through. */
export type Outcome = { declined: boolean; text: string }

/** What Stellar's codes come down to. It takes back everything it turns down, so nothing was claimed. */
const REFUSALS: [string[], string][] = [
  [['op_under_dest_min'], 'The rate moved more than 1% while you approved it.'],
  [['op_too_few_offers'], 'Nobody was left to trade with.'],
  [['op_low_reserve', 'tx_insufficient_balance'], 'Your wallet needs more XLM for this.'],
  [['op_no_trust', 'op_src_no_trust', 'op_line_full', 'op_not_authorized', 'op_src_not_authorized'], 'Your wallet couldn’t take it in.'],
  [['op_cannot_claim'], 'Stellar says this payday isn’t open to you yet.'],
  [['tx_too_late'], 'The rate ran out while you were approving.'],
  [['tx_bad_seq'], 'Your wallet sent something else at the same time.'],
]

/** Somebody changed their mind before they said yes. */
export const CANCELLED: Outcome = { declined: true, text: 'You cancelled it, so nothing was claimed.' }

/**
 * What to say about a try that didn't go through. The checks run again either way, and say what is in the way now. `tip`
 * is for a wallet that may have warned them off.
 */
export function howItWent(error: unknown, phase: TransactionPhase, tip = ''): Outcome {
  if (wasDeclined(error)) return { declined: true, text: `You didn’t approve it, so nothing was claimed.${tip}` }
  const said = (what: string) => ({ declined: false, text: `${what} Nothing was claimed.` })
  const answer = resultCodes(error)
  if (answer) {
    const codes = [answer.transaction, ...(answer.operations ?? [])].filter((code) => code !== undefined && code !== 'op_success') as string[]
    if (codes.includes('op_does_not_exist')) return { declined: false, text: 'This payday isn’t there anymore.' }
    return said(REFUSALS.find(([known]) => known.some((code) => codes.includes(code)))?.[1] ?? `Stellar turned it down (${codes.join(', ')}).`)
  }
  if (error instanceof ConversionProblem && error.why.is === 'expired') return said('The rate ran out while you were approving.')
  if (error instanceof SubmissionExpired) return said('Stellar didn’t take it in time.')
  // The wallet hadn't been asked yet: something changed since the checks, and they're about to say what.
  if (phase === 'preparing') return said('We couldn’t start it.')
  return { declined: false, text: friendlyError(error) }
}
