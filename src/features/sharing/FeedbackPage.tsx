import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { goBack, navigate, useLocation } from '../../app/router'
import { activityLog } from '../../state/activity'
import { formWith, pasteReceipt, testSharing, useSharedTest, type PasteResult } from '../../state/sharing'
import { useToast } from '../../state/toast'
import { useWallet } from '../../state/wallet'
import { useKeyboardSpace } from '../../ui/hooks'
import { FeedbackView, type Feedback, type PasteProblem } from './FeedbackView'
import { EASE, feedbackHome, feedbackPath, feedbackStep, FEEDBACK_STEPS, type FeedbackStep } from './steps'
import { useFeedbackDue } from './useFeedbackDue'

const PROBLEMS: Partial<Record<PasteResult, PasteProblem>> = {
  'no link': { title: 'This isn’t a Stellar link.', text: 'Open your receipt, copy its address, then paste it here.' },
  'already here': { title: 'That one is already in.', text: 'You can send your answers now.' },
  'not on Stellar': { title: 'Stellar doesn’t know this link.', text: 'Check it, then paste it again.' },
  'not ours': { title: 'This isn’t a payroll or a claim.', text: 'Open your own receipt, then copy its address.' },
}

const BLANK: Feedback = { ease: 2, confusing: '', name: '' }
/** What was answered so far, kept while somebody looks at another page. It belongs to one test, so the next person starts blank. */
let draft = { testId: '', feedback: BLANK }

/** Asks how a test went, then saves it with the Stellar links Sweldo already knows. */
export function FeedbackPage() {
  const test = useSharedTest()
  const testId = test?.testId ?? ''
  const due = useFeedbackDue() !== null
  const wallet = useWallet()
  const toast = useToast()
  const step = feedbackStep(useLocation())
  const [feedback, setFeedback] = useState(draft.testId === testId ? draft.feedback : BLANK)
  useEffect(() => { draft = { testId, feedback } }, [testId, feedback])
  const [problem, setProblem] = useState<PasteProblem | null>(null)
  const [busy, setBusy] = useState<'checking' | 'sending' | null>(null)
  const [arrived, setArrived] = useState(false)
  const [started] = useState(step === 'easy')
  const [trail, setTrail] = useState<{ step: FeedbackStep; direction: 1 | -1 }>({ step, direction: 1 })
  if (trail.step !== step) setTrail({ step, direction: FEEDBACK_STEPS.indexOf(step) > FEEDBACK_STEPS.indexOf(trail.step) ? 1 : -1 })
  useKeyboardSpace()

  const receipts = test?.receipts ?? []
  // Back to where the last thing was done.
  const leave = () => navigate(feedbackHome(receipts), { replace: true })

  // Nothing to answer without a shared test, and a question opened on its own starts at the first.
  useEffect(() => {
    if (!testSharing.required || !testSharing.state()) navigate('/', { replace: true })
    else if (!started) navigate(feedbackPath('easy'), { replace: true })
  }, [started])
  if (!test) return null

  const open = (next: FeedbackStep, options?: { replace?: boolean }) => {
    // Inside the tap, so phones allow the keyboard to open.
    flushSync(() => navigate(feedbackPath(next), options))
    const answer = document.querySelector<HTMLElement>('.feedback [data-answer]')
    ;(answer ?? document.getElementById('question-title'))?.focus({ preventScroll: true })
  }

  const next = async () => {
    if (step === 'sent') { leave(); return }
    if (step !== 'links') { open(FEEDBACK_STEPS[FEEDBACK_STEPS.indexOf(step) + 1]); return }
    if (busy) return
    setBusy('sending')
    const saved = await testSharing.answer({ ease: EASE[feedback.ease].score, confusing: feedback.confusing.trim(), name: feedback.name.trim() })
    setBusy(null)
    setArrived(saved)
    open('sent', { replace: true })
  }

  const add = async (text: string) => {
    if (busy) return
    setBusy('checking')
    const result = await pasteReceipt(text)
    setBusy(null)
    // A link that is added prints itself on the paper. A message would cover the button on phones.
    setProblem(PROBLEMS[result] ? { ...PROBLEMS[result] } : null)
  }
  const paste = async () => {
    let text
    try { text = await navigator.clipboard.readText() } catch {
      // The browser keeps the clipboard to itself; the box still takes a normal paste.
      document.querySelector<HTMLInputElement>('.feedback .answer-link')?.focus()
      toast('Press and hold the box, then choose Paste.')
      return
    }
    await add(text)
  }

  const startOver = () => {
    testSharing.startOver()
    // The next person answers for themselves, about this and about the activity log.
    activityLog.optOut()
    wallet.disconnect({ forget: true })
    navigate('/', { replace: true })
  }

  return (
    <FeedbackView
      step={step}
      direction={trail.step === step ? trail.direction : 1}
      feedback={feedback}
      receipts={receipts}
      problem={problem}
      checking={busy === 'checking'}
      sending={busy === 'sending'}
      arrived={arrived || test.waiting.length === 0}
      formLink={formWith(receipts)}
      canStartOver={test.waiting.length === 0}
      onChange={(change) => setFeedback((previous) => ({ ...previous, ...change }))}
      onNext={() => { void next() }}
      onBack={() => (step === 'easy' ? leave() : goBack(feedbackPath(FEEDBACK_STEPS[FEEDBACK_STEPS.indexOf(step) - 1])))}
      onClose={due || busy === 'sending' || step === 'sent' ? undefined : leave}
      onPaste={() => { void paste() }}
      onPasted={(text) => { void add(text) }}
      onStartOver={startOver}
    />
  )
}
