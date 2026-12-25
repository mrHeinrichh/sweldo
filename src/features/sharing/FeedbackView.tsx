import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ClipboardPaste, SquareArrowOutUpRight } from 'lucide-react'
import { explorer } from '../../lib/explorer'
import type { ReceiptKind, SharedReceipt } from '../../lib/sharing/share'
import { Button } from '../../ui/Button'
import { Dial, useDialType } from '../../ui/Dial'
import { ExternalLink } from '../../ui/ExternalLink'
import { Field } from '../../ui/Field'
import { formatDateTime } from '../../ui/format'
import { useWide } from '../../ui/hooks'
import { ClaimedStamp, PayrollPaper, PunchSlot } from '../../ui/Paper'
import type { PictureName } from '../../ui/Picture'
import { Question, QuestionBar } from '../../ui/Question'
import { BlankPaper, OpenSlip, Stage } from '../../ui/Stage'
import { Trouble } from '../../ui/Trouble'
import { EASE, FEEDBACK_STEPS, lastDone, type FeedbackStep } from './steps'
import '../payroll/flow.css'
import './sharing.css'

export type Feedback = { ease: number; confusing: string; name: string }
/** Why a pasted text wasn't added, and what to do about it. */
export type PasteProblem = { title: string; text: string }

const KINDS: Record<ReceiptKind, string> = { payroll: 'Payroll locked', claim: 'Pay claimed', pasted: 'Stellar receipt' }
const QUESTIONS = FEEDBACK_STEPS.length - 1
const PICTURES: Record<FeedbackStep, PictureName> = { easy: 'rate', confusing: 'ask', name: 'person', links: 'send', sent: 'done' }

/**
 * How a test went, in four questions, laid out like the ones before it so they
 * read as the same walk: one thing to do on each, and Next. The Stellar links
 * are already filled in from what this person did; pasting is only for one that
 * is missing.
 */
export function FeedbackView({ step, direction, feedback, receipts, problem, checking, sending, arrived, formLink, canStartOver, onChange, onNext, onBack, onClose, onPaste, onPasted, onStartOver }: {
  step: FeedbackStep
  direction: 1 | -1
  feedback: Feedback
  receipts: SharedReceipt[]
  /** Why the last pasted text wasn't added. */
  problem: PasteProblem | null
  /** A pasted link is being looked up on Stellar. */
  checking: boolean
  sending: boolean
  /** Whether the answers reached the Sweldo team. */
  arrived: boolean
  /** The Google Form with the links in it, for when the answers can't be sent from here. */
  formLink: string | null
  canStartOver: boolean
  onChange: (change: Partial<Feedback>) => void
  onNext: () => void
  onBack: () => void
  /** Left out while the answers are due. */
  onClose?: () => void
  onPaste: () => void
  onPasted: (text: string) => void
  onStartOver: () => void
}) {
  const wide = useWide()
  const type = useDialType()
  const at = FEEDBACK_STEPS.indexOf(step)
  const has = receipts.length > 0
  const titles: Record<FeedbackStep, string> = {
    easy: 'Was it easy?',
    confusing: 'What confused you?',
    name: 'What is your name?',
    links: has ? 'Ready to send?' : 'Paste your Stellar link.',
    sent: arrived ? 'Sent. Thank you.' : 'Saved. Thank you.',
  }
  const help: Record<FeedbackStep, string> = {
    easy: `Think of your last ${lastDone(receipts) ?? 'test'}. Turn the wheel, or tap your answer.`,
    confusing: 'Type what stopped you, or made you think twice.',
    name: 'Type your first name. The Stellar grant team can see it.',
    links: has
      ? `Your ${receipts.length === 1 ? 'Stellar receipt is' : 'Stellar receipts are'} already in. Tap Send.`
      : 'Open your receipt on Stellar Expert, and copy its address.',
    sent: arrived
      ? 'The Sweldo team has your answers.'
      : `Your answers couldn’t be sent just now. This browser keeps trying${formLink ? `, or you can send the form yourself${has ? '. Your links are already in it' : ''}` : ''}.`,
  }
  const next = <Button type="submit" label="Next" large />
  const actions: Record<FeedbackStep, ReactNode> = {
    easy: next,
    confusing: next,
    name: next,
    links: <Button type="submit" label="Send" large loading={sending} disabled={checking} />,
    sent: (
      <>
        {!arrived && formLink
          ? <Button label="Open the form" icon={<SquareArrowOutUpRight />} large onClick={() => window.open(formLink, '_blank', 'noopener,noreferrer')} />
          : <Button type="submit" label="Done" large />}
        {!arrived && formLink
          ? <Button type="submit" label="Done" tone="quiet" large />
          : canStartOver && <Button label="Let someone else test" tone="quiet" large onClick={onStartOver} />}
      </>
    ),
  }

  return (
    <Stage paper={has ? <TestSlip receipts={receipts} sent={step === 'sent' && arrived} /> : <BlankPaper title="Your test" />}><form className="stage-main feedback" noValidate onSubmit={(event: FormEvent) => { event.preventDefault(); onNext() }}>
      <QuestionBar word="Question" at={at} of={QUESTIONS} onBack={onBack} onClose={onClose} disabled={sending || step === 'sent'} />
      <Question
        id={step}
        direction={direction}
        title={titles[step]}
        help={help[step]}
        picture={PICTURES[step]}
        plain={step !== 'easy' && step !== 'sent'}
        actions={actions[step]}
      >
        {step === 'easy' && <Dial label={titles.easy} options={EASE.map((item) => item.label)} index={feedback.ease} onChange={(ease) => onChange({ ease })} {...type.words} hint />}
        {step === 'confusing' && (
          <div className="answer">
            <Field label="Your answer" optional>
              {(id) => <textarea id={id} data-answer className="answer-text" rows={3} maxLength={2000} value={feedback.confusing} placeholder="I wasn’t sure about…" onChange={(event) => onChange({ confusing: event.target.value })} />}
            </Field>
          </div>
        )}
        {step === 'name' && (
          <div className="answer">
            <Field label="Your name" optional>
              {(id) => <input id={id} data-answer className="answer-name" style={{ ['--letters' as string]: Math.max(10, feedback.name.length) }} maxLength={80} autoComplete="given-name" autoCapitalize="words" enterKeyHint="next" value={feedback.name} placeholder="Your first name" onChange={(event) => onChange({ name: event.target.value })} />}
            </Field>
          </div>
        )}
        {step === 'links' && <Links receipts={receipts} listed={!wide} problem={problem} busy={checking || sending} onPaste={onPaste} onPasted={onPasted} />}
      </Question>
    </form></Stage>
  )
}

/** Each thing this person did, with its link on Stellar. Only one added while someone is looking prints itself. */
function ReceiptLines({ receipts }: { receipts: SharedReceipt[] }) {
  const [seen] = useState(() => new Set(receipts.map((item) => item.hash)))
  return [...receipts].reverse().map((item) => (
    <div key={item.hash} className={`feedback-link ${seen.has(item.hash) ? '' : 'is-new'}`}>
      <PunchSlot state="punched" />
      <span className="feedback-link-text">
        <span className="t-subtitle">{KINDS[item.kind]}</span>
        <span className="t-body-sm">{formatDateTime(new Date(item.at))}</span>
      </span>
      <ExternalLink href={explorer.transaction(item.hash)} label="See it" small />
    </div>
  ))
}

/** The test these answers are about, beside them on wide screens. */
function TestSlip({ receipts, sent }: { receipts: SharedReceipt[]; sent: boolean }) {
  return (
    <OpenSlip label="Your test" header={<><span className="t-title">Your test</span>{sent && <ClaimedStamp label="Sent" animate />}</>}>
      <ReceiptLines receipts={receipts} />
    </OpenSlip>
  )
}

function Links({ receipts, listed, problem, busy, onPaste, onPasted }: { receipts: SharedReceipt[]; listed: boolean; problem: PasteProblem | null; busy: boolean; onPaste: () => void; onPasted: (text: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (input.current) input.current.value = '' }, [receipts.length])
  return (
    <div className="answer feedback-links">
      {listed && receipts.length > 0 && <PayrollPaper><ReceiptLines receipts={receipts} /></PayrollPaper>}
      <Field
        label={receipts.length ? 'Another Stellar link' : 'Stellar link'}
        optional
        state={problem ? 'bad' : null}
        end={<button type="button" className="answer-button" disabled={busy} onClick={onPaste}><ClipboardPaste aria-hidden />Paste</button>}
      >
        {/* Pasting here adds the link at once. Typing one out is checked when it is complete. */}
        {(id) => (
          <input
            id={id} ref={input} className="answer-link" type="url" inputMode="url" aria-describedby="paste-note"
            placeholder="https://…" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
            onPaste={(event) => { event.preventDefault(); onPasted(event.clipboardData.getData('text')) }}
            onChange={(event) => { if (/[0-9a-f]{64}/i.test(event.target.value)) onPasted(event.target.value) }}
            onKeyDown={(event) => { if (event.key === 'Enter' && event.currentTarget.value) { event.preventDefault(); onPasted(event.currentTarget.value) } }}
          />
        )}
      </Field>
      <div id="paste-note" className="answer-note">{problem && <Trouble trigger={problem} {...problem} />}</div>
    </div>
  )
}
