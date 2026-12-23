import type { SharedReceipt } from '../../lib/sharing/share'

// How it went, asked after a payroll or a claim. One address per question, so
// the phone's back gesture returns to the one before.

export const FEEDBACK_PATH = '/feedback'
export const FEEDBACK_STEPS = ['easy', 'confusing', 'name', 'links', 'sent'] as const
export type FeedbackStep = (typeof FEEDBACK_STEPS)[number]

/** A tester's recorded session, played back for whoever has the link from their folder. */
export const REPLAY_PATH = '/replay'
export const isReplayPath = (path: string) => /^\/replay\/[\w-]{10,100}$/.test(path)
export const replayId = (path: string) => (isReplayPath(path) ? path.slice(REPLAY_PATH.length + 1) : null)

export const isFeedbackFlow = (path: string) => path === FEEDBACK_PATH || path.startsWith(`${FEEDBACK_PATH}/`)
export const feedbackPath = (step: FeedbackStep) => (step === 'easy' ? FEEDBACK_PATH : `${FEEDBACK_PATH}/${step}`)

export function feedbackStep(path: string): FeedbackStep {
  const name = path.startsWith(`${FEEDBACK_PATH}/`) ? path.slice(FEEDBACK_PATH.length + 1) : ''
  return FEEDBACK_STEPS.find((step) => step === name) ?? 'easy'
}

type Done = Pick<SharedReceipt, 'kind' | 'pasted'>[]
/** What the answers are about: the last thing this person did here. */
export function lastDone(receipts: Done) {
  const kind = receipts.filter((item) => !item.pasted).at(-1)?.kind
  return kind === 'payroll' || kind === 'claim' ? kind : null
}
const HOMES = { payroll: '/employer', claim: '/pay' }
/** The page that shows it. */
export function feedbackHome(receipts: Done) {
  const did = lastDone(receipts)
  return did ? HOMES[did] : '/'
}
/** While the answers are due every page waits for them, except the one that shows what they are about. */
export const waitsForFeedback = (path: string, receipts: Done) => path !== feedbackHome(receipts) && !isFeedbackFlow(path) && !isReplayPath(path)

/** Easiest first, so the wheel starts where nothing went wrong. The number is what gets saved. */
export const EASE = [
  { label: 'Very easy', score: 5 },
  { label: 'Easy', score: 4 },
  { label: 'Okay', score: 3 },
  { label: 'Hard', score: 2 },
  { label: 'Very hard', score: 1 },
] as const
