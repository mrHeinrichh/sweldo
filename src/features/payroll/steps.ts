// The payroll questions, in the order a person would ask them out loud.
// Each one has its own address, so a phone's back gesture returns to the
// question before it.

export const PAYROLL_STEPS = ['who', 'wallet', 'pay', 'team', 'often', 'many', 'start', 'review'] as const
export type PayrollStep = (typeof PAYROLL_STEPS)[number]

/** The questions answered on the wheel. */
export type ScheduleStep = Extract<PayrollStep, 'often' | 'many' | 'start'>
export const isScheduleStep = (step: PayrollStep): step is ScheduleStep => step === 'often' || step === 'many' || step === 'start'

export const PAYROLL_PATH = '/employer/new'

export const stepPath = (step: PayrollStep) => (step === 'who' ? PAYROLL_PATH : `${PAYROLL_PATH}/${step}`)

/** The question an address asks; anything unknown starts at the beginning. */
export function stepFromPath(path: string): PayrollStep {
  const name = path.startsWith(`${PAYROLL_PATH}/`) ? path.slice(PAYROLL_PATH.length + 1) : ''
  return PAYROLL_STEPS.find((step) => step === name) ?? 'who'
}

/**
 * Where to go instead of a later question while nothing is typed: phones open a page again by themselves, and the answers
 * go with it. That question would show sample data as if it were theirs. A payroll that was waiting to be locked may be
 * locked by now, so that one goes to the list, where it would be.
 */
export function placeInstead(step: PayrollStep, started: boolean): string | null {
  if (started || step === 'who') return null
  return step === 'review' ? '/employer' : PAYROLL_PATH
}

export const stepIndex = (step: PayrollStep) => PAYROLL_STEPS.indexOf(step)

export function stepBefore(step: PayrollStep): PayrollStep | null {
  return PAYROLL_STEPS[stepIndex(step) - 1] ?? null
}

/**
 * What comes after a question. Someone who opened one answer from the review
 * goes straight back to it, except that a person in a larger team is finished
 * first (name, wallet, pay) and then shown with the rest of the team.
 */
export function stepAfter(step: PayrollStep, { fixing, people }: { fixing: boolean; people: number }): PayrollStep {
  const next = PAYROLL_STEPS[stepIndex(step) + 1] ?? 'review'
  if (!fixing) return next
  const partOfTeam = people > 1 && (step === 'who' || step === 'wallet' || step === 'pay')
  return partOfTeam ? next : 'review'
}
