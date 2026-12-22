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
}

export const SWELDO_TOUR: TourStep[] = [
  {
    route: '/',
    title: 'Welcome to Sweldo',
    body: 'Lock a team’s pay on Stellar once, and each person claims it on payday. This takes about a minute. Use → and ← to move, Esc to close.',
  },
  {
    route: '/',
    target: 'hero-actions',
    title: 'Two sides, one app',
    body: 'Employers set up payroll. Workers open “See my pay” to claim.',
  },
  {
    route: PAYROLL_PATH,
    target: 'question-bar',
    title: 'One question at a time',
    body: 'Answer, then press the button. The slots at the top fill in as you go, and Back always returns to the question before.',
  },
  {
    route: stepPath('often'),
    target: 'dial',
    title: 'Turn the wheel',
    body: 'Drag it, tap a neighbour, or use the arrow keys. The punched hole marks your answer, and the next ones are already in view.',
    tryIt: 'Give it a turn.',
  },
  {
    route: stepPath('review'),
    target: 'lock',
    title: 'Lock it with one signature',
    body: 'Your wallet shows the transaction. Once you approve, every payday is locked on Stellar. Tap any answer above to change it first.',
  },
  {
    route: '/pay',
    target: 'connect-pay',
    title: 'Workers connect to see their pay',
    body: 'Use the wallet your employer pays. Sweldo never sees your keys.',
  },
  {
    route: '/pay',
    target: 'pay-dial',
    title: 'Claim on payday',
    body: 'The next payday is always in front, counting down. When it reaches zero, the button turns into Claim.',
  },
  {
    title: 'You’re set',
    body: 'Open this guide any time from the compass in the top bar.',
  },
]
