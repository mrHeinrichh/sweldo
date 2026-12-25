import { useEffect, useState, type ReactNode } from 'react'
import { LockKeyhole, LockKeyholeOpen, SquareArrowOutUpRight } from 'lucide-react'
import { openFreighter, varialIsHere, walletName } from '../../lib/wallets'
import { lowFundsTip } from '../../lib/wallet-funds'
import { useAccount } from '../../state/account'
import { formatMoney, tryUnits } from '../../state/amount'
import { usePayrollForm } from '../../state/payroll-form'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { LedgerCloses } from '../../ui/Countdown'
import { Dial, useDialType } from '../../ui/Dial'
import { paydayLabels, unbroken } from '../../ui/format'
import { useReducedMotion, useWide } from '../../ui/hooks'
import { ClaimedStamp } from '../../ui/Paper'
import { awaitingApproval, CLOSING_HELP, CLOSING_LATE, thump, usePaymentRun } from '../../ui/payment-run'
import type { PictureName } from '../../ui/Picture'
import { approveGuide } from '../wallet/ApproveGuide'
import { firstName } from './person'

/** One payday rolls past in this time while the ledger is closing. */
const FEED_MS = 900
/** Long enough to see the punch and the stamp land, then the receipt prints. */
const MOMENT_MS = 1600
const LEAVING_MS = 240

/**
 * The payroll going through the machine, from the press of the lock button to
 * the stamp. While the wallet waits for a yes, moving pictures show where to say
 * it. Then the wheel comes up with the very paydays being locked, and can be
 * rolled to check them. `after` is what is left to do once it's locked.
 */
export function useLockRun(locked: boolean, after: { help: string; picture: PictureName } | null) {
  const form = usePayrollForm()
  const { session } = useWallet()
  const reduced = useReducedMotion()
  const wide = useWide()
  const type = useDialType()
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
  const total = `${formatMoney(form.totalLockedUnits)} ${assetLabel}`
  const perPayday = people.reduce((sum, row) => sum + (tryUnits(form.amountPerPayout(row.total)) ?? 0n), 0n)
  const amount = `${formatMoney(perPayday)} ${assetLabel}`

  const words = (): { title: string; help: ReactNode; picture?: PictureName; detail?: ReactNode } => {
    switch (stage) {
      case 'idle': return { title: '', help: undefined }
      case 'preparing': return { title: 'Getting it ready.', picture: 'lock', help: `Wait a moment. ${wallet} asks you soon.`, detail: '' }
      case 'approve': return {
        title: `Approve\u00a0it in\u00a0${wallet}.`,
        picture: 'tap',
        help: `This locks ${unbroken(total)} for ${who}, in ${unbroken(count === 1 ? 'one payday' : `${count} paydays`)}.`,
        detail: awaitingApproval('Nothing is locked until you say yes.', run, session?.kind, balances),
      }
      case 'closing': return {
        title: 'Stellar is locking it.',
        picture: 'lock',
        // The registry's approval comes up in the seconds the ledger takes anyway.
        ...(registry?.status === 'approval'
          ? {
            help: `${wallet} asks one more time. Say yes to add a public record of this payroll.${lowFundsTip(session?.kind, balances)}`,
            detail: <>Your money is already on its way. <LedgerCloses passage={run.passage} /></>,
          }
          : {
            help: run.late ? CLOSING_LATE : <>{CLOSING_HELP} <LedgerCloses passage={run.passage} /></>,
            detail: count === 1 ? `${total} for ${who}.` : `All ${count} paydays lock together.`,
          }),
      }
      case 'checking': return {
        title: 'Checking if it went in.',
        picture: 'warning',
        help: 'Keep this page open, and don’t lock it again. It may already be in.',
        detail: 'Stellar’s answer got lost on the way back, so we’re looking your payroll up.',
      }
      case 'locked': return { title: 'Payroll locked.', picture: 'done', help: 'You can cancel a payday until it arrives.', ...after }
    }
  }

  // What to do in the wallet is all there is to look at until it's done.
  const guide = running && (stage === 'preparing' || stage === 'approve') ? approveGuide(session?.kind) : null
  const labels = paydayLabels(paydays)
  const at = Math.min(front, Math.max(0, count - 1))
  const show = running && (guide ?? (
    <Dial
      className={shown === 'leaving' ? 'is-leaving' : ''}
      label="The paydays being locked"
      options={labels}
      index={at}
      onChange={setFront}
      onHold={run.hold}
      spoken={`${labels[at]}, ${amount}`}
      {...type.dates}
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
  ))

  const actions = (stage === 'approve' || stage === 'preparing') && (
    <>
      {session?.kind === 'freighter-mobile' && varialIsHere() && (
        <Button label={`Open ${wallet}`} icon={<SquareArrowOutUpRight />} large onClick={() => openFreighter()} />
      )}
      <Button label="Cancel" tone="quiet" large onClick={form.stopWaiting} />
    </>
  )

  return { running, guiding: guide !== null, stage, front: at, punched, show, actions, ...words() }
}
