import { Dial, useDialType } from '../../ui/Dial'
import type { ScheduleStep } from './steps'
import type { useScheduleAnswer } from './useScheduleAnswer'

/** The schedule as three turns of one wheel: how often, how many, starting when. */
export function ScheduleAnswer({ step, title, direction, schedule }: {
  step: ScheduleStep; title: string; direction: 1 | -1; schedule: ReturnType<typeof useScheduleAnswer>
}) {
  const answer = schedule.answers[step]
  const type = useDialType()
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
      {...(step === 'many' ? type.numbers : type.words)}
      hint={step === 'often'}
    />
  )
}
