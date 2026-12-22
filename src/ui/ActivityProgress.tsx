import { useEffect, useState, type CSSProperties } from 'react'
import type { TransactionPhase } from '../lib/transaction-progress'
import { LedgerCloses } from './Countdown'
import { PunchMark } from './Dial'
import { usePassage } from './ledger-clock'
import './activity.css'

/** Past this, the line under the steps says what to do about the wait. */
const LONG_MS = 15_000

/**
 * The wheel's strip laid flat, one hole to a step. Finished steps are punched,
 * the one under way is in front with the punch over it, and what comes next
 * waits at half strength. Steps move on only when something really happened.
 */
export function ActivityProgress({ title, steps, current, detail, approval = false, help, passage = null }: {
  title: string; steps: string[]; current: number; detail: string; approval?: boolean
  /** What to do about a long wait, where there's more to say than usual. */
  help?: string
  /** While Stellar is closing the ledger that carries it, the punch fills up with that ledger. */
  passage?: { from: number; closesAt: number; to: number } | null
}) {
  const at = Math.max(0, Math.min(current, steps.length - 1))
  // Each step has its own patience, and time away from the page doesn't count: whoever
  // comes back from their wallet app has only just started to wait.
  const [longAt, setLongAt] = useState(-1)
  const long = longAt === at
  useEffect(() => {
    const wait = () => window.setTimeout(() => setLongAt(at), LONG_MS)
    let timer = wait()
    const moved = () => {
      window.clearTimeout(timer)
      setLongAt(-1)
      if (document.visibilityState === 'visible') timer = wait()
    }
    document.addEventListener('visibilitychange', moved)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', moved)
    }
  }, [at])
  const usual = approval
    ? 'Approve the request in your wallet, then come back here. It’s still waiting for you.'
    : 'This is taking longer than usual. Keep this page open; it carries on by itself.'
  return (
    <section className="run-strip" aria-label={title} aria-busy="true" style={{ ['--at' as string]: at, ['--steps' as string]: steps.length } as CSSProperties}>
      <div className="run-strip-rows">
        <span className="run-strip-paper" aria-hidden />
        <span className="run-strip-punch" aria-hidden>
          <PunchMark band={40} work={approval ? 'waiting' : 'running'} passage={passage} />
        </span>
        <ol>
          {steps.map((step, index) => (
            <li key={step} className={index < at ? 'is-done' : index === at ? 'is-now' : ''} aria-current={index === at ? 'step' : undefined}>
              <span>{step}</span>
              <span className="sr-only">{index < at ? ', done' : index === at ? ', under way' : ', next'}</span>
            </li>
          ))}
        </ol>
      </div>
      <p className="run-strip-detail" role="status">
        {long ? help ?? usual : detail}
        {passage && <> <LedgerCloses passage={passage} say="Yours closes in" after="Yours just closed." /></>}
      </p>
    </section>
  )
}

/** One signature on its way: ready, approved, then on the ledger. */
export function TransactionActivity({ phase, title = 'Your transaction is on its way', wallet = 'your wallet' }: { phase: TransactionPhase; title?: string; wallet?: string }) {
  const sent = phase === 'submitting' || phase === 'receipt' || phase === 'checking'
  const passage = usePassage(true, phase === 'submitting')
  const steps = ['Ready', `Approve it in ${wallet}`, 'Stellar confirms it']
  const current = phase === 'preparing' ? 0 : phase === 'approval' ? 1 : 2
  const details: Record<TransactionPhase, string> = {
    preparing: 'Reading your account from Stellar.',
    approval: 'Your wallet is asking you to approve it.',
    submitting: 'Stellar closes a ledger every 5 seconds.',
    checking: 'Stellar’s answer got lost on the way back, so we’re looking it up. Keep this page open.',
    receipt: 'Stellar has it.',
  }
  return <ActivityProgress title={title} steps={steps} current={current} detail={details[phase]} approval={phase === 'approval'} passage={sent ? passage : null} />
}
