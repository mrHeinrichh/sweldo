import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CircleAlert, ClipboardPaste, SquareArrowOutUpRight } from 'lucide-react'
import { explorer } from '../../lib/explorer'
import type { ReceiptKind, SharedReceipt } from '../../lib/sharing/share'
import { Button } from '../../ui/Button'
import { Dial, useDialType } from '../../ui/Dial'
import { ExternalLink } from '../../ui/ExternalLink'
import { formatDateTime } from '../../ui/format'
import { useWide } from '../../ui/hooks'
import { ClaimedStamp, PayrollPaper, PunchSlot } from '../../ui/Paper'
import { Question, QuestionBar } from '../../ui/Question'
import { BlankPaper, OpenSlip, Stage } from '../../ui/Stage'
import { EASE, FEEDBACK_STEPS, lastDone, type FeedbackStep } from './steps'
import '../payroll/flow.css'
import './sharing.css'

export type Feedback = { ease: number; confusing: string; name: string }

const KINDS: Record<ReceiptKind, string> = { payroll: 'Payroll locked', claim: 'Pay claimed', pasted: 'Stellar receipt' }
const QUESTIONS = FEEDBACK_STEPS.length - 1

/**
 * How a test went, in four questions. The Stellar links are already filled in
 * from what this person did; pasting is only for one that is missing.
 */
export function FeedbackView({ step, direction, feedback, receipts, problem, checking, sending, arrived, formLink, canStartOver, onChange, onNext, onBack, onClose, onPaste, onPasted, onStartOver }: {
  step: FeedbackStep
  direction: 1 | -1
  feedback: Feedback
  receipts: SharedReceipt[]
  /** Why the last pasted text wasn't added. */
  problem: string | null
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
    easy: 'How easy was that?',
    confusing: 'What confused you?',
    name: 'What should we call you?',
    links: has ? `Your Stellar ${receipts.length === 1 ? 'link is' : 'links are'} in.` : 'Paste your Stellar link.',
    sent: arrived ? 'Sent. Thank you.' : 'Saved. Thank you.',
  }
  const help: Record<FeedbackStep, string> = {
    easy: `Four quick questions about your last ${lastDone(receipts) ?? 'test'}. Turn the wheel, or tap your answer.`,
    confusing: 'Anything that stopped you, or made you think twice.',
    name: 'A first name is enough. The Stellar grant team can see it.',
    links: has
      ? `Sweldo filled ${receipts.length === 1 ? 'it' : 'them'} in from your test. Pasting another is optional.`
      : 'Optional. Open your receipt on Stellar Expert, copy its address, then paste it here.',
    sent: arrived
      ? 'Your answers and Stellar links are with the Sweldo team.'
      : `Your answers couldn’t be sent just now. This browser keeps trying${formLink ? `, or you can send the form yourself${has ? '. Your links are already in it' : ''}` : ''}.`,
  }
  const actions: Record<FeedbackStep, ReactNode> = {
    easy: <Button type="submit" label="Next: what confused you" large />,
    confusing: <Button type="submit" label={feedback.confusing.trim() ? 'Next: your name' : 'Nothing did'} large />,
    name: <Button type="submit" label={feedback.name.trim() ? 'Next: your Stellar links' : 'Skip my name'} large />,
    links: has
      ? (
        <>
          <Button type="submit" label="Send to Sweldo" large loading={sending} />
          <Button label="Paste another link" icon={<ClipboardPaste />} tone="quiet" large loading={checking} disabled={sending} onClick={onPaste} />
        </>
      )
      : (
        <>
          <Button label="Paste the link" icon={<ClipboardPaste />} large loading={checking} disabled={sending} onClick={onPaste} />
          <Button type="submit" label="Send without one" tone="quiet" large loading={sending} />
        </>
      ),
    sent: (
      <>
        {!arrived && formLink
          ? <Button label="Open the form" icon={<SquareArrowOutUpRight />} large onClick={() => window.open(formLink, '_blank', 'noopener,noreferrer')} />
          : <Button type="submit" label="Done" large />}
        {!arrived && formLink
          ? <Button type="submit" label="Done" tone="quiet" large />
          : canStartOver && <Button label="Someone else is testing next" tone="quiet" large onClick={onStartOver} />}
      </>
    ),
  }

  return (
    <Stage paper={has ? <TestSlip receipts={receipts} sent={step === 'sent' && arrived} /> : <BlankPaper title="Your test" />}><form className="stage-main feedback" noValidate onSubmit={(event: FormEvent) => { event.preventDefault(); onNext() }}>
      <QuestionBar at={at} of={QUESTIONS} onBack={onBack} onClose={onClose} disabled={sending || step === 'sent'} />
      <Question
        id={step}
        direction={direction}
        title={titles[step]}
        help={help[step]}
        plain={step !== 'easy' && step !== 'sent'}
        art={step === 'sent' && arrived && !(wide && has) ? <div className="feedback-stamp"><ClaimedStamp label="Sent" animate /></div> : undefined}
        actions={actions[step]}
      >
        {step === 'easy' && <Dial label={titles.easy} options={EASE.map((item) => item.label)} index={feedback.ease} onChange={(ease) => onChange({ ease })} {...type.words} hint />}
        {step === 'confusing' && (
          <div className="answer">
            <textarea data-answer className="feedback-text" aria-labelledby="question-title" rows={3} maxLength={2000} value={feedback.confusing} placeholder="I wasn’t sure about…" onChange={(event) => onChange({ confusing: event.target.value })} />
          </div>
        )}
        {step === 'name' && (
          <div className="answer">
            <input data-answer className="answer-line" aria-labelledby="question-title" style={{ ['--letters' as string]: feedback.name.length || 1 }} maxLength={80} autoComplete="given-name" autoCapitalize="words" enterKeyHint="next" value={feedback.name} placeholder="Your name" onChange={(event) => onChange({ name: event.target.value })} />
          </div>
        )}
        {step === 'links' && <Links receipts={receipts} listed={!wide} problem={problem} onPasted={onPasted} />}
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

function Links({ receipts, listed, problem, onPasted }: { receipts: SharedReceipt[]; listed: boolean; problem: string | null; onPasted: (text: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (input.current) input.current.value = '' }, [receipts.length])
  return (
    <div className="answer feedback-links">
      {listed && receipts.length > 0 && <PayrollPaper><ReceiptLines receipts={receipts} /></PayrollPaper>}
      <div>
        {/* Pasting here adds the link at once. Typing one out is checked when it is complete. */}
        <input
          ref={input} className={`feedback-paste ${problem ? 'is-bad' : ''}`} type="url" inputMode="url" aria-label="Paste a Stellar link (optional)" aria-describedby="paste-note"
          placeholder={receipts.length ? 'Paste another Stellar link (optional)' : 'Paste a Stellar link (optional)'} autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
          onPaste={(event) => { event.preventDefault(); onPasted(event.clipboardData.getData('text')) }}
          onChange={(event) => { if (/[0-9a-f]{64}/i.test(event.target.value)) onPasted(event.target.value) }}
          onKeyDown={(event) => { if (event.key === 'Enter' && event.currentTarget.value) { event.preventDefault(); onPasted(event.currentTarget.value) } }}
        />
        <p id="paste-note" className={`answer-note ${problem ? 'is-bad' : ''}`} role={problem ? 'alert' : undefined}>{problem && <><CircleAlert size={16} />{problem}</>}</p>
      </div>
    </div>
  )
}
