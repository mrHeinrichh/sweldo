import { PAYROLL_PATH, stepPath } from '../payroll/steps'

// The guide, in the order someone meets the app. Short, because each screen
// now explains itself.

export type TourStep = {
  /** `data-tour` id to spotlight; none shows a centred card. */
  target?: string
  /** Page to open before the step. */
  route?: string
  title: string
  body: string
  /** Invites the person to use the highlighted control during the step. */
  tryIt?: string
  /** What it points at is only there with a wallet connected, or only without one. */
  wallet?: 'with' | 'without'
}

export const SWELDO_TOUR: TourStep[] = [
  {
    route: '/',
    title: 'Welcome to Sweldo',
    body: 'Lock your team’s pay once. Each person claims it on payday. This tour takes about a minute.',
  },
  {
    route: '/',
    target: 'hero-actions',
    title: 'What do you want to do?',
    body: 'Tap Pay my team to set up a payroll. Tap Get my pay to claim yours.',
  },
  {
    route: PAYROLL_PATH,
    target: 'question-bar',
    title: 'One question at a time',
    body: 'Answer it, then tap Next. The top of the page shows which step you’re on.',
  },
  {
    route: stepPath('often'),
    target: 'dial',
    title: 'Turn the wheel',
    body: 'Drag it up or down, or tap the answer you want. The big one is your answer.',
    tryIt: 'Give it a turn.',
  },
  {
    route: stepPath('review'),
    target: 'lock',
    title: 'Lock it',
    body: 'Check your answers, then lock the payroll. Your wallet asks you to say yes. That’s all.',
  },
  {
    route: '/pay',
    target: 'connect-pay',
    wallet: 'without',
    title: 'See your pay',
    body: 'Connect the wallet your employer pays. Sweldo never sees your password or secret words.',
  },
  {
    route: '/pay',
    target: 'pay-dial',
    wallet: 'with',
    title: 'Claim on payday',
    body: 'Your next payday is the big one, with a countdown. When it reaches zero, tap Claim.',
  },
  {
    title: 'You’re ready',
    body: 'You can open this guide again from the compass at the top.',
  },
]
