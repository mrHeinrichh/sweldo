import { Fragment, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { goBack, navigate, useLocation } from '../../app/router'
import { useAccount } from '../../state/account'
import { tryUnits } from '../../state/amount'
import { hasValidAddress, usePayrollForm, type PayrollRecipient } from '../../state/payroll-form'
import { useEvidenceShot } from '../../state/evidence'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { useKeyboardSpace, useWide } from '../../ui/hooks'
import { AnimatedNotice } from '../../ui/Notice'
import type { PictureName } from '../../ui/Picture'
import { Question, QuestionBar } from '../../ui/Question'
import { Stage } from '../../ui/Stage'
import { FeedbackFormLink } from '../sharing/FeedbackPrompt'
import { useFeedbackAhead, useFeedbackDue } from '../sharing/useFeedbackDue'
import { useTour } from '../tour/tour'
import { useLockRun } from './LockRun'
import { NameAnswer } from './NameAnswer'
import { firstName, usePersonProblems } from './person'
import { PayAnswer, TeamAnswer, WalletAnswer } from './PersonAnswers'
import { ScheduleAnswer } from './PayScheduleBuilder'
import { PayrollProofCard } from './PayrollProofCard'
import { PayrollTerms } from './PayrollTerms'
import { PaySlip } from './PaySlip'
import { RosterImport } from './RosterImport'
import { isScheduleStep, PAYROLL_PATH, PAYROLL_STEPS, placeInstead, stepAfter, stepBefore, stepFromPath, stepIndex, stepPath, type PayrollStep } from './steps'
import { useLockStep } from './useLockStep'
import { useScheduleAnswer } from './useScheduleAnswer'
import './payroll.css'
import './flow.css'

/** Each question's moving picture. */
const PICTURES: Record<PayrollStep, PictureName> = {
  who: 'person', wallet: 'address', pay: 'pay', team: 'people', often: 'often', many: 'many', start: 'first', review: 'lock',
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
  const due = useFeedbackDue()
  const run = useLockRun(locked, due && { help: due.help, picture: due.picture })
  // Saying how it went is the last step, so it's counted from the first one on.
  const steps = PAYROLL_STEPS.length + (useFeedbackAhead() ? 1 : 0)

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
  // Looked at when the page opens and when the tour, which shows later questions on purpose, closes.
  const touring = useTour().isOpen
  useLayoutEffect(() => {
    const instead = touring || locked ? null : placeInstead(step, form.started)
    if (instead) navigate(instead, { replace: true })
  }, [touring]) // eslint-disable-line react-hooks/exhaustive-deps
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
    // Whatever went wrong was about the answers as they were.
    form.dismissNotice()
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
    if (running) root.current?.querySelector<HTMLElement>('.dial, .question-title')?.focus({ preventScroll: true })
    else if (wasRunning.current) root.current?.querySelector<HTMLElement>('.question-title')?.focus({ preventScroll: true })
    wasRunning.current = running
  }, [running])
  const lockStep = useLockStep(fix)
  const back = () => (stepBefore(step) ? goBack(stepPath(stepBefore(step)!)) : navigate('/employer', { replace: true }))
  const close = () => navigate('/employer', { replace: true })

  // For the tester's folder, when they share their test: what they set up, and what they got.
  const setUp = people.map((row) => `${row.id}${row.employee}${row.total}`).join() + state.payouts + state.cadence + state.firstPaydayIn
  useEvidenceShot('Payroll review', step === 'review' && !locked && !state.submitting && employer ? setUp : null)
  useEvidenceShot('Payroll locked', locked && !running ? state.lastProof?.hash : null, 900)

  const name = firstName(person.name)
  const titles: Record<PayrollStep, string> = {
    who: personAt > 0 ? 'Who’s next?' : 'Who are you paying?',
    wallet: `What is ${name ? `${name}’s` : 'their'} wallet address?`,
    pay: `How much will ${name || 'they'} get?`,
    team: 'Anyone else?',
    often: 'How often is payday?',
    many: 'How many paydays?',
    start: 'When’s the first payday?',
    review: 'Ready to lock it?',
  }

  /** The one thing to do on each page. */
  const asks: Record<PayrollStep, string> = {
    who: 'Type the name of the person you pay.',
    wallet: 'Paste it in the box. It starts with G.',
    pay: 'Type the total for all paydays together.',
    team: `${people.length > 1 ? `You have ${people.length} people.` : 'You have one person.'} Add another, or go on.`,
    often: 'Turn the wheel, or tap your answer.',
    many: 'Turn the wheel, or tap your answer.',
    start: 'Turn the wheel, or tap your answer.',
    review: 'Check it. Tap anything underlined to change it.',
  }

  const finishing = locked || state.submitting
  const actions: ReactNode = locked
    ? due ? due.button : (
      <>
        <Button label="Done" large onClick={close} />
        <Button label="Start another payroll" tone="quiet" large onClick={() => { form.startDraft(); flushSync(() => navigate(PAYROLL_PATH, { replace: true })) }} />
      </>
    )
    : step === 'review'
      // Kept apart from the questions' own button. As the same one, a press here would also press "Done" on the question it opens.
      ? state.submitting ? run.actions : <Fragment key="lock">{lockStep.button}</Fragment>
      : (
        <>
          <Button type="submit" label="Next" large />
          {step === 'who' && personAt === 0 && people.length === 1 && <RosterImport label="Import a roster instead" onImported={() => open('team')} />}
          {step === 'team' && <RosterImport label="Import a roster" onImported={() => open('team')} />}
          {isScheduleStep(step) && schedule.other(step)}
        </>
      )

  return (
    <Stage paper={<PaySlip step={step} locked={locked && (run.punched || !running)} front={running ? run.front : null} />}>
      <form ref={root} className="stage-main" noValidate onSubmit={(event: FormEvent) => { event.preventDefault(); if (step !== 'review') forward() }}>
        <QuestionBar
          at={locked ? due ? steps - 1 : steps : stepIndex(step)}
          of={steps}
          onBack={back}
          onClose={close}
          closeLabel="Close, and keep this draft"
          disabled={state.submitting || locked}
        />
        <Question
          id={finishing ? run.stage : `${step}:${person.id}`}
          direction={finishing ? 1 : direction}
          title={finishing ? run.title : titles[step]}
          help={finishing ? run.help : asks[step]}
          picture={finishing ? run.picture : PICTURES[step]}
          plain={!isScheduleStep(step) && (!running || run.guiding)}
          steady={running && !run.guiding}
          detail={running ? run.detail : isScheduleStep(step) ? schedule.answers[step].detail : step === 'review' && !finishing ? lockStep.detail : undefined}
          actions={actions}
        >
          {step === 'who' && <NameAnswer key={person.id} person={person} onName={(name) => form.changeRecipient(person.id, { name })} />}
          {step === 'wallet' && <WalletAnswer key={person.id} person={person} attempts={attempts} />}
          {step === 'pay' && <PayAnswer key={person.id} person={person} attempts={attempts} />}
          {step === 'team' && <TeamAnswer onEdit={(row) => { setPersonId(row.id); open('who') }} onAdd={add} />}
          {isScheduleStep(step) && <ScheduleAnswer step={step} title={titles[step]} direction={direction} schedule={schedule} />}
          {step === 'review' && (running ? run.show : locked && state.lastProof
            ? <><AnimatedNotice data={state.notice?.tone === 'error' ? state.notice : null} /><PayrollProofCard proof={state.lastProof} registry={state.registry} stamped={!wide} onAddToRegistry={form.addToRegistry} /><FeedbackFormLink hash={state.lastProof.hash} kind="payroll" className="feedback-form-link" /></>
            : <PayrollTerms onFix={fix} />)}
        </Question>
        <p className="sr-only" role="status">{finishing ? run.title : ''}</p>
        {schedule.calendar}
      </form>
    </Stage>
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
