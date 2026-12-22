import { Dial } from '../../ui/Dial'
import type { ScheduleStep } from './steps'
import type { useScheduleAnswer } from './useScheduleAnswer'

/** The schedule as three turns of one wheel: how often, how many, starting when. */
export function ScheduleAnswer({ step, title, direction, schedule }: {
  step: ScheduleStep; title: string; direction: 1 | -1; schedule: ReturnType<typeof useScheduleAnswer>
}) {
  const answer = schedule.answers[step]
  return (
    <Dial
      data-tour="dial"
      label={title}
      wheelKey={step}
      direction={direction}
      options={answer.options}
      index={answer.index}
      onChange={answer.onChange}
      spoken={answer.spoken}
      // Numbers are short, so they get the whole height of the wheel.
      size={step === 'many' ? 104 : 72}
      pitch={step === 'many' ? 1.16 : 1.5}
      hint={step === 'often'}
    />
  )
}
