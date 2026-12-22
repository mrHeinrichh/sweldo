import { useEffect, useState, type ReactNode } from 'react'
import { LockKeyhole, LockKeyholeOpen, SquareArrowOutUpRight } from 'lucide-react'
import { isMobileBrowser, openFreighter, walletName } from '../../lib/wallets'
import { lowFundsTip } from '../../lib/wallet-funds'
import { useAccount } from '../../state/account'
import { formatAmount, formatUnits, tryUnits } from '../../state/amount'
import { usePayrollForm } from '../../state/payroll-form'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { LedgerCloses } from '../../ui/Countdown'
import { Dial } from '../../ui/Dial'
import { paydayLabels } from '../../ui/format'
import { useReducedMotion, useWide } from '../../ui/hooks'
import { ClaimedStamp } from '../../ui/Paper'
import { awaitingApproval, CLOSING_HELP, CLOSING_LATE, thump, usePaymentRun } from '../../ui/payment-run'
import { firstName } from './person'

/** One payday rolls past in this time while the ledger is closing. */
const FEED_MS = 900
/** Long enough to see the punch and the stamp land, then the receipt prints. */
const MOMENT_MS = 1600
const LEAVING_MS = 240

/**
 * The payroll going through the machine, from the press of the lock button to
 * the stamp. The wheel carries the very paydays being locked, and can be rolled
 * to check them at any point.
 */
export function useLockRun(locked: boolean) {
  const form = usePayrollForm()
  const { session } = useWallet()
  const reduced = useReducedMotion()
  const wide = useWide()
  const { state, assetLabel } = form
  const { submitting, registry } = state
  const run = usePaymentRun(submitting ? state.transactionPhase ?? 'preparing' : null)
  const stage = locked ? 'locked' : run.stage

  // The wheel stays for the punch, then makes way for the receipt.
  const [shown, setShown] = useState<'wheel' | 'leaving' | 'receipt'>('receipt')
  const [punched, setPunched] = useState(false)
  const [front, setFront] = useState(0)
  const [wasSubmitting, setWasSubmitting] = useState(false)
  if (submitting !== wasSubmitting) {
    setWasSubmitting(submitting)
    if (submitting) { setShown('wheel'); setPunched(false); setFront(0) }
  }
  const running = submitting || (locked && !reduced && shown !== 'receipt')
  useEffect(() => {
    if (!locked || !running || (shown === 'wheel' && !punched)) return
    const timer = window.setTimeout(() => setShown(shown === 'wheel' ? 'leaving' : 'receipt'), shown === 'wheel' ? MOMENT_MS : LEAVING_MS)
    return () => window.clearTimeout(timer)
  }, [locked, running, shown, punched])

  // The paydays run through one at a time, unless somebody is turning the wheel themselves.
  const paydays = form.signedPaydays
  const count = paydays.length
  const dueAt = run.passage?.to ?? Infinity
  const { inHand } = run
  useEffect(() => {
    if (stage !== 'closing' || reduced || count < 2) return
    const timer = window.setInterval(() => {
      // It holds still when the answer is due, so the punch finds a hole.
      if (inHand() || dueAt - Date.now() < FEED_MS) return
      setFront((at) => (at + 1) % count)
    }, FEED_MS)
    return () => window.clearInterval(timer)
  }, [stage, reduced, count, dueAt, inHand])

  const wallet = session ? walletName(session.kind) : 'your wallet'
  const { balances } = useAccount()
  const people = state.recipients
  const who = people.length === 1 ? firstName(people[0].name) || 'one person' : `${people.length} people`
  const total = `${formatUnits(form.totalLockedUnits)} ${assetLabel}`
  const perPayday = people.reduce((sum, row) => sum + (tryUnits(form.amountPerPayout(row.total)) ?? 0n), 0n)
  const amount = `${formatAmount(Number(perPayday) / 1e7)} ${assetLabel}`

  const words = (): { title: string; help: ReactNode; detail?: ReactNode } => {
    switch (stage) {
      case 'idle': return { title: '', help: undefined }
      case 'preparing': return { title: 'Getting it ready.', help: 'Reading your account from Stellar.', detail: `Next: approve it in ${wallet}.` }
      case 'approve': return {
        title: `Approve\u00a0it in\u00a0${wallet}.`,
        help: `This moves ${total} into ${count === 1 ? 'one payday' : `${count} paydays`} for ${who}. Nothing is locked until you approve it.`,
        detail: awaitingApproval('Next: Stellar locks it, in about 5 seconds.', run, session?.kind, balances),
      }
      case 'closing': return {
        title: 'Stellar is locking it.',
        // The registry's approval comes up in the seconds the ledger takes anyway.
        ...(registry?.status === 'approval'
          ? {
            help: `One more approval in ${wallet} adds it to the payroll registry.${lowFundsTip(session?.kind, balances)}`,
            detail: <>Your money is already on its way. <LedgerCloses passage={run.passage} say="Its ledger closes in" after="Its ledger just closed." /></>,
          }
          : {
            help: run.late ? CLOSING_LATE : <>{CLOSING_HELP} <LedgerCloses passage={run.passage} say="Yours closes in" after="Yours just closed." /></>,
            detail: count === 1 ? `${total} for ${who}.` : `All ${count} paydays lock together.`,
          }),
      }
      case 'checking': return {
        title: 'Checking the ledger.',
        help: 'Stellar’s answer got lost on the way back, so we’re looking your payroll up. Keep this page open.',
        detail: 'It may already be in, so don’t lock it again.',
      }
      case 'locked': return { title: 'Payroll locked.', help: 'Every payday is on the Stellar ledger. You can cancel any of them until it arrives.' }
    }
  }

  const labels = paydayLabels(paydays)
  const at = Math.min(front, Math.max(0, count - 1))
  const wheel = running && (
    <Dial
      className={shown === 'leaving' ? 'is-leaving' : ''}
      label="The paydays being locked"
      options={labels}
      index={at}
      onChange={setFront}
      onHold={run.hold}
      spoken={`${labels[at]}, ${amount}`}
      size={64}
      pitch={1.95}
      hint={stage === 'approve'}
      work={locked ? 'done' : stage === 'approve' ? 'waiting' : 'running'}
      passage={run.passage}
      braced={run.braced}
      onPunch={() => { setPunched(true); thump() }}
    >
      {/* On wide screens the stamp lands on the slip beside the wheel. One is enough. */}
      <span className={`lock-mark ${punched ? 'is-locked' : ''}`}>
        {punched && !wide
          ? <ClaimedStamp label="Locked" animate />
          : <>{punched ? <LockKeyhole size={17} /> : <LockKeyholeOpen size={17} />}{amount}{people.length > 1 && ` for ${people.length} people`}</>}
      </span>
    </Dial>
  )

  const actions = (stage === 'approve' || stage === 'preparing') && (
    <>
      {session?.kind === 'freighter-mobile' && isMobileBrowser() && (
        <Button label={`Open ${wallet}`} icon={<SquareArrowOutUpRight />} large onClick={() => openFreighter(undefined, { storeFallback: false })} />
      )}
      <Button label="Cancel" tone="quiet" large onClick={form.stopWaiting} />
    </>
  )

  return { running, stage, front: at, punched, wheel, actions, ...words() }
}
