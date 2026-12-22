import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ChevronRight, LockKeyhole, PiggyBank, TriangleAlert, Wallet } from 'lucide-react'
import { goBack, navigate, useLocation } from '../../app/router'
import { useAccount } from '../../state/account'
import { formatAmount, formatUnits, tryUnits } from '../../state/amount'
import { hasValidAddress, usePayrollForm, type PayrollRecipient } from '../../state/payroll-form'
import { CADENCES, SAMPLE_NAMES } from '../../lib/schedule'
import { useEvidenceShot } from '../../state/evidence'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { formatDay, formatTime, plural, shortKey } from '../../ui/format'
import { useKeyboardSpace, useNow, useWide } from '../../ui/hooks'
import { AnimatedNotice } from '../../ui/Notice'
import { PayrollPaper } from '../../ui/Paper'
import { Question, QuestionBar } from '../../ui/Question'
import { AccountSetupPrompts } from '../account/AccountSetupPrompts'
import { FeedbackButton, FeedbackFormLink, useAskForFeedback } from '../sharing/FeedbackPrompt'
import { useLockRun } from './LockRun'
import { firstName, usePersonProblems } from './person'
import { NameAnswer, PayAnswer, TeamAnswer, WalletAnswer } from './PersonAnswers'
import { Check, ScheduleAnswer, ScheduleInsights } from './PayScheduleBuilder'
import { PayrollProofCard } from './PayrollProofCard'
import { PaySlip } from './PaySlip'
import { RosterImport } from './RosterImport'
import { isScheduleStep, PAYROLL_PATH, PAYROLL_STEPS, stepAfter, stepBefore, stepFromPath, stepIndex, stepPath, type PayrollStep } from './steps'
import { useScheduleAnswer } from './useScheduleAnswer'
import './payroll.css'
import './flow.css'

/** What's coming, said on the button itself. */
const NEXT: Record<PayrollStep, string> = {
  who: 'Next: their wallet',
  wallet: 'Next: the amount',
  pay: 'Next: anyone else?',
  team: 'That’s everyone',
  often: 'Next: how many',
  many: 'Next: the first one',
  start: 'Check it over',
  review: 'Lock payroll on Stellar',
}

/**
 * A payroll, asked the way you'd ask it out loud: who, where, how much, how
 * often, how many, starting when. One question on screen at a time, then one
 * signature. On wide screens the slip prints beside the questions.
 */
export function PayrollFlow() {
  const form = usePayrollForm()
  const account = useAccount()
  const employer = useWallet().session?.address
  const wide = useWide()
  const step = stepFromPath(useLocation())
  const { state } = form
  const people = state.recipients
  // One locked on an earlier visit is finished business, not a reason to leave this one.
  const [earlier] = useState(state.lastProof)
  const locked = state.lastProof !== null && state.lastProof !== earlier
  const run = useLockRun(locked)
  const askForFeedback = useAskForFeedback()

  const [personId, setPersonId] = useState('')
  const person = people.find((row) => row.id === personId) ?? people[0]
  const personAt = people.indexOf(person)
  /** Times someone tried to move on from this question without an answer it can use. */
  const [attempts, setAttempts] = useState(0)
  /** Set while one answer is being changed from the review. */
  const [fixing, setFixing] = useState(false)
  const [trail, setTrail] = useState<{ step: PayrollStep; direction: 1 | -1 }>({ step, direction: 1 })
  if (trail.step !== step) {
    setTrail({ step, direction: stepIndex(step) > stepIndex(trail.step) ? 1 : -1 })
    setAttempts(0)
    if (step === 'review') setFixing(false)
  }
  const direction = trail.step === step ? trail.direction : 1

  const schedule = useScheduleAnswer()
  const problems = usePersonProblems(person)
  const root = useRef<HTMLFormElement>(null)
  useKeyboardSpace()

  const { startDraft, dropBlankRecipients } = form
  useLayoutEffect(() => { startDraft() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (step === 'team' || step === 'review') dropBlankRecipients() }, [step]) // eslint-disable-line react-hooks/exhaustive-deps

  // A new proof means balances changed.
  const lastHash = state.lastProof?.hash
  useEffect(() => { if (lastHash) account.refresh() }, [lastHash]) // eslint-disable-line react-hooks/exhaustive-deps
  // Once it's locked, going back means leaving, not editing what was signed.
  useEffect(() => { if (locked && step !== 'review') navigate('/employer', { replace: true }) }, [locked, step])

  /** True while the review is the page right before this one. */
  const besideReview = useRef(false)
  /** Opens a question and hands it the keyboard, inside the tap so phones allow it. */
  const open = (next: PayrollStep) => {
    besideReview.current = false
    flushSync(() => navigate(stepPath(next)))
    focusAnswer(root.current)
  }
  const fix = (next: PayrollStep, who?: PayrollRecipient) => {
    if (who) setPersonId(who.id)
    setFixing(true)
    open(next)
    besideReview.current = true
  }
  const forward = () => {
    const blocked = step === 'wallet' ? problems.wallet : step === 'pay' ? problems.pay : null
    if (blocked) {
      setAttempts((count) => count + 1)
      root.current?.querySelector<HTMLElement>('[data-answer]')?.focus()
      return
    }
    if (step === 'team') {
      // Anyone left unfinished is asked about next, at the question they're missing.
      for (const row of people) {
        const missing = !hasValidAddress(row) || row.employee === employer ? 'wallet' : (tryUnits(form.amountPerPayout(row.total)) ?? 0n) <= 0n ? 'pay' : null
        if (missing) { setPersonId(row.id); open(missing); return }
      }
    }
    if (step === 'start' && schedule.needsDate) { schedule.pickStart(); return }
    const next = stepAfter(step, { fixing, people: people.length })
    // Going back, not forward again, so the review isn't in the history twice.
    if (next === 'review' && besideReview.current) { besideReview.current = false; window.history.back(); return }
    open(next)
  }
  const add = () => {
    const id = form.addRecipient()
    setPersonId(id)
    open('who')
  }
  // The button that was pressed is gone: the wheel takes the keyboard, then the result does.
  const { running } = run
  const wasRunning = useRef(false)
  useEffect(() => {
    if (running) root.current?.querySelector<HTMLElement>('.dial')?.focus({ preventScroll: true })
    else if (wasRunning.current) root.current?.querySelector<HTMLElement>('.question-title')?.focus({ preventScroll: true })
    wasRunning.current = running
  }, [running])
  const back = () => (stepBefore(step) ? goBack(stepPath(stepBefore(step)!)) : navigate('/employer', { replace: true }))
  const close = () => navigate('/employer', { replace: true })

  // For the tester's folder, when they share their test: what they set up, and what they got.
  const setUp = people.map((row) => `${row.id}${row.employee}${row.total}`).join() + state.payouts + state.cadence + state.firstPaydayIn
  useEvidenceShot('Payroll review', step === 'review' && !locked && !state.submitting && employer ? setUp : null)
  useEvidenceShot('Payroll locked', locked && !running ? state.lastProof?.hash : null, 900)

  const name = firstName(person.name)
  const titles: Record<PayrollStep, string> = {
    who: personAt > 0 ? 'Who’s next?' : 'Who are you paying?',
    wallet: `Where does ${name ? `${name}’s` : 'their'} pay go?`,
    pay: `How much will ${name || 'they'} get?`,
    team: 'Anyone else?',
    often: 'How often is payday?',
    many: 'How many paydays?',
    start: 'When’s the first payday?',
    review: 'Ready to lock it?',
  }
  const help: Partial<Record<PayrollStep, ReactNode>> = {
    who: SAMPLE_NAMES.includes(person.name)
      ? 'A sample name to start with. Tap it to use a real one.'
      : 'Only you see this name. It isn’t written to Stellar.',
    wallet: 'Their Stellar wallet address. It starts with G.',
    pay: 'The total. Next you’ll split it into paydays.',
    review: 'One signature moves the money to Stellar. You can cancel a payday until it arrives.',
  }

  const nextStep = stepAfter(step, { fixing, people: people.length })
  const nextLabel = step === 'start' && schedule.needsDate
    ? 'Pick the date'
    : fixing && nextStep === 'review' ? 'Done' : NEXT[step]

  const finishing = locked || state.submitting
  const actions: ReactNode = locked
    ? state.registry?.status === 'offered' ? <><Button label="Add it to the registry" large onClick={form.addToRegistry} /><Button label="Not now" tone="quiet" large onClick={form.skipRegistry} /></>
    : askForFeedback ? <><FeedbackButton /><Button label="Not now" tone="quiet" large onClick={close} /></> : (
      <>
        <Button label="Done" large onClick={close} />
        <Button label="Start another payroll" tone="quiet" large onClick={() => { form.startDraft(); flushSync(() => navigate(PAYROLL_PATH, { replace: true })) }} />
      </>
    )
    : step === 'review'
      ? state.submitting ? run.actions : <LockButton />
      : (
        <>
          <Button type="submit" label={nextLabel} large />
          {step === 'who' && personAt === 0 && people.length === 1 && <RosterImport label="Import a roster instead" onImported={() => open('team')} />}
          {step === 'team' && <RosterImport label="Import a roster" onImported={() => open('team')} />}
          {isScheduleStep(step) && schedule.other(step)}
        </>
      )

  return (
    <div className="payroll-flow">
      <form ref={root} className="payroll-questions" noValidate onSubmit={(event: FormEvent) => { event.preventDefault(); if (step !== 'review') forward() }}>
        <QuestionBar
          at={locked ? PAYROLL_STEPS.length : stepIndex(step)}
          of={PAYROLL_STEPS.length}
          onBack={back}
          onClose={close}
          closeLabel="Close, and keep this draft"
          disabled={state.submitting || locked}
        />
        <Question
          id={finishing ? run.stage : `${step}:${person.id}`}
          direction={finishing ? 1 : direction}
          title={finishing ? run.title : titles[step]}
          help={finishing ? run.help : help[step]}
          plain={!isScheduleStep(step) && !running}
          steady={running}
          detail={running ? run.detail : isScheduleStep(step) ? schedule.answers[step].detail : undefined}
          actions={actions}
        >
          {step === 'who' && <NameAnswer key={person.id} person={person} />}
          {step === 'wallet' && <WalletAnswer key={person.id} person={person} attempts={attempts} />}
          {step === 'pay' && <PayAnswer key={person.id} person={person} attempts={attempts} />}
          {step === 'team' && <TeamAnswer onEdit={(row) => { setPersonId(row.id); open('who') }} onAdd={add} />}
          {isScheduleStep(step) && <ScheduleAnswer step={step} title={titles[step]} direction={direction} schedule={schedule} />}
          {step === 'review' && (running ? run.wheel : locked && state.lastProof
            ? <><AnimatedNotice data={state.notice?.tone === 'error' ? state.notice : null} /><PayrollProofCard proof={state.lastProof} registry={state.registry} stamped={!wide} onAddToRegistry={form.addToRegistry} /><FeedbackFormLink hash={state.lastProof.hash} kind="payroll" className="feedback-form-link" /></>
            : <Review onFix={fix} />)}
        </Question>
        <p className="sr-only" role="status">{finishing ? run.title : ''}</p>
        {schedule.calendar}
      </form>
      {wide && <PaySlip step={step} locked={locked && (run.punched || !running)} front={running ? run.front : null} />}
    </div>
  )
}

/** Desktop keyboards start in the answer; phones keep their keyboard down until it's asked for. */
function focusAnswer(root: HTMLElement | null) {
  if (!root) return
  const answer = root.querySelector<HTMLInputElement>('[data-answer]')
  const precise = window.matchMedia('(hover: hover) and (pointer: fine)').matches
  const target = answer && (precise || answer.value === '' && answer.tagName === 'INPUT')
    ? answer
    : precise ? root.querySelector<HTMLElement>('.dial') : null
  ;(target ?? root.querySelector<HTMLElement>('.question-title'))?.focus({ preventScroll: true })
  if (target === answer && precise) answer?.select()
}

/** Whether free test money is what stands between this payroll and its lock: the wallet is new, or not far short. */
function useShortOfFreeMoney() {
  const { needsFunding } = useAccount()
  const { cover } = usePayrollForm()
  return needsFunding || !!cover?.freeXlmCovers
}

/** Every answer on one slip. Tapping a line opens that question and nothing else. */
function Review({ onFix }: { onFix: (step: PayrollStep, person?: PayrollRecipient) => void }) {
  const form = usePayrollForm()
  const { error, refresh } = useAccount()
  const moneyProblem = useShortOfFreeMoney() ? error : null
  // What the wallet holds may have changed since it was last read, and here it decides something.
  useEffect(() => { refresh() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const now = useNow()
  const { state, problems, assetLabel } = form
  const people = state.recipients
  const one = people.length === 1 ? people[0] : null
  const first = form.firstPayday(now)
  const total = `${formatUnits(form.totalLockedUnits)} ${assetLabel}`
  const perPayday = one ? `${formatAmount(form.amountPerPayout(one.total))} ${assetLabel}` : null

  const lines: { step: PayrollStep; label: string; value: string; bad?: boolean; mono?: boolean }[] = [
    ...(one
      ? [
        { step: 'who' as const, label: 'For', value: one.name.trim() || 'No name yet' },
        hasValidAddress(one)
          ? { step: 'wallet' as const, label: 'Into', value: shortKey(one.employee, 5), mono: true }
          : { step: 'wallet' as const, label: 'Into', value: 'Add a wallet address', bad: true },
        { step: 'pay' as const, label: 'Total', value: total },
      ]
      : [
        { step: 'team' as const, label: 'For', value: `${people.length} people` },
        { step: 'team' as const, label: 'Total', value: total },
      ]),
    { step: 'often', label: 'How often', value: CADENCES[state.cadence].phrase.replace('every', 'Every') },
    { step: 'many', label: 'How many', value: state.payouts === 1 ? 'Just one payday' : one ? `${state.payouts} paydays of ${perPayday}` : `${state.payouts} paydays` },
    { step: 'start', label: 'Starting', value: state.firstPaydayIn === 0 && !state.firstPaydayAt ? 'Right away' : state.cadence === 'minute' ? formatTime(first) : formatDay(first) },
  ]

  return (
    <div className="answer review-answer">
      <AccountSetupPrompts trustlineMessage={`Add a ${assetLabel} trustline so this wallet can hold and lock ${assetLabel} for payroll.`} />
      <AnimatedNotice data={moneyProblem ? { tone: 'error', text: moneyProblem } : state.notice} />
      <PayrollPaper>
        {lines.map((line) => (
          <button key={line.label} type="button" className="review-line" onClick={() => onFix(line.step, one ?? undefined)} aria-label={`${line.label}: ${line.value}. Change`}>
            <span className="review-label">{line.label}</span>
            <span className={`review-value ${line.mono ? 'is-mono' : ''} ${line.bad ? 'is-bad' : ''}`}>{line.value}</span>
            <ChevronRight size={18} />
          </button>
        ))}
      </PayrollPaper>
      <ScheduleInsights onLower={() => onFix(one ? 'pay' : 'team', one ?? undefined)}>
        {!one && problems.missingAddresses > 0 && (
          <Check icon={TriangleAlert} tone="danger" text={`${problems.missingAddresses} ${plural(problems.missingAddresses, 'person needs', 'people need')} a wallet address.`} actionLabel="Add" onAction={() => onFix('team')} />
        )}
        {problems.ownWallet > 0 && (
          <Check icon={TriangleAlert} tone="danger" text={`${problems.ownWallet === 1 ? 'Someone has' : `${problems.ownWallet} people have`} your own wallet address.`} actionLabel="Fix" onAction={() => onFix(one ? 'wallet' : 'team')} />
        )}
        {problems.invalidAmounts > 0 && (
          <Check icon={TriangleAlert} tone="danger" text={`${problems.invalidAmounts === 1 ? 'An amount' : `${problems.invalidAmounts} amounts`} can’t be split into ${state.payouts} paydays.`} actionLabel="Fix" onAction={() => onFix(one ? 'pay' : 'team')} />
        )}
      </ScheduleInsights>
    </div>
  )
}

/** Connect, then the money, then the lock. A lock the wallet can't pay for never starts. */
function LockButton() {
  const form = usePayrollForm()
  const wallet = useWallet()
  const { fund, funding } = useAccount()
  const needsMoney = useShortOfFreeMoney()
  const { problems, cover } = form
  const session = wallet.session
  const blocked = problems.missingAddresses > 0 || problems.invalidAmounts > 0 || problems.ownWallet > 0 || problems.overLimit || cover?.covered === false
  const ready = () => { if (session && !blocked && !needsMoney) form.getReady(session) }
  return (
    <span
      data-tour="lock"
      className="review-lock"
      // A hand on its way to the button is enough notice to have the wallet ready.
      onPointerEnter={ready}
      onPointerDown={ready}
      onFocus={ready}
    >
      {needsMoney
        ? <Button expand large label="Get free test XLM" icon={<PiggyBank />} loading={funding} onClick={() => { form.dismissNotice(); fund() }} />
        : (
          <Button
            expand
            large
            label={!session ? 'Connect wallet to lock' : NEXT.review}
            icon={!session ? <Wallet /> : <LockKeyhole />}
            disabled={!!session && blocked}
            onClick={() => (!session ? wallet.openSheet() : form.submit(session))}
          />
        )}
    </span>
  )
}
