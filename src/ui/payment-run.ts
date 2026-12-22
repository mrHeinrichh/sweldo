import { useCallback, useEffect, useRef, useState } from 'react'
import type { TransactionPhase } from '../lib/transaction-progress'
import { LOW_FUNDS_TIP, mayBeBehind, type WalletBalances } from '../lib/wallet-funds'
import type { WalletKind } from '../lib/wallets'
import { usePassage, type Passage } from './ledger-clock'

// What locking a payroll and claiming a payday have in common between the
// press of the button and the stamp: one approval, then one ledger.

/** Every stage starts with something that really happened. Time alone never moves it on. */
export type RunStage = 'idle' | 'preparing' | 'approve' | 'closing' | 'checking'

/** Stellar usually hands over the account in a third of a second, too short to mention. */
const PREPARING_MS = 1200
/** A wallet window still unanswered by now may be hidden. */
const UNANSWERED_MS = 12_000
/** Long enough to find a phone, unlock it and approve. After this, an approval most likely went missing. */
const LOST_MS = 45_000
/** Two ledgers have closed without an answer. */
const SLOW_MS = 12_000
/** The wheel is drawn back this long before the answer is due. */
const BRACE_MS = 650
/** How long a hand stays in charge of the wheel after letting go. */
const HANDS_OFF_MS = 2500

/** True once `stage` has lasted `milliseconds`. */
function useOverdue(stage: string, milliseconds: number) {
  const [late, setLate] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setLate(stage), milliseconds)
    return () => window.clearTimeout(timer)
  }, [stage, milliseconds])
  return late === stage
}

export type PaymentRun = {
  stage: RunStage
  passage: Passage | null
  /** The answer is due any moment. */
  braced: boolean
  /** The current stage has gone on for longer than it should. */
  late: boolean
  /** The wallet has been waited for so long that its answer probably never arrived. */
  lost: boolean
  /** Somebody has the wheel in hand: call it from `onHold`. */
  hold: () => void
  /** Whether they still have, or only just let go. */
  inHand: () => boolean
}

/** Follows one payment from its preparation to Stellar's answer. `phase` is null when none is on its way. */
export function usePaymentRun(phase: TransactionPhase | null): PaymentRun {
  const held = useOverdue(phase ?? '', PREPARING_MS) && phase === 'preparing'
  const stage: RunStage = phase === null ? 'idle'
    : phase === 'checking' ? 'checking'
      : phase === 'submitting' || phase === 'receipt' ? 'closing'
        : held ? 'preparing' : 'approve'
  const passage = usePassage(phase !== null, stage === 'closing')
  const unanswered = useOverdue(stage, UNANSWERED_MS)
  const lost = useOverdue(stage, LOST_MS)
  const slow = useOverdue(stage, SLOW_MS)

  const heldAt = useRef(0)
  const hold = useCallback(() => { heldAt.current = Date.now() }, [])
  const inHand = useCallback(() => Date.now() - heldAt.current < HANDS_OFF_MS, [])

  const dueAt = passage?.to
  const [bracedFor, setBracedFor] = useState<number>()
  useEffect(() => {
    if (dueAt === undefined) return
    const timer = window.setTimeout(() => { if (!inHand()) setBracedFor(dueAt) }, Math.max(0, dueAt - BRACE_MS - Date.now()))
    return () => window.clearTimeout(timer)
  }, [dueAt, inHand])
  const braced = dueAt !== undefined && bracedFor === dueAt

  return { stage, passage, braced, late: stage === 'approve' ? unanswered : stage === 'closing' && slow, lost: stage === 'approve' && lost, hold, inHand }
}

export const CLOSING_HELP = 'Stellar closes a ledger every 5 seconds.'
export const CLOSING_LATE = 'Taking longer than usual. We’ll keep asking until Stellar answers.'

/**
 * The line above the button while a wallet has the request. `next` is what happens once it's approved. After a while it
 * says where to look, and once the answer must have gone missing, what to do about it.
 */
export function awaitingApproval(next: string, { late, lost }: Pick<PaymentRun, 'late' | 'lost'>, kind: WalletKind | undefined, balances: WalletBalances | null) {
  const extension = kind === 'freighter-extension'
  if (lost) return `${extension ? `${LOW_FUNDS_TIP} ` : ''}Already approved it? Cancel and try again. Nothing has moved.`
  if (late) return kind === 'xbull'
    ? 'Can’t see it? The xBull window may be behind this one.'
    : extension ? `Can’t see it? Open Varial from your browser’s toolbar. ${LOW_FUNDS_TIP}` : 'Can’t see it? Open Varial and look for the request.'
  return extension && mayBeBehind(balances) ? `${LOW_FUNDS_TIP} It may not have heard of your new wallet’s money yet.` : next
}

/** The punch, felt in the hand on phones that can. */
export function thump() {
  try { navigator.vibrate?.([14, 40, 22]) } catch { /* Not allowed here, and not needed. */ }
}
