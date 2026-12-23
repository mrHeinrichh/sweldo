import { PageFrame } from '../../app/Shell'
import { navigate } from '../../app/router'
import { usePayrollForm } from '../../state/payroll-form'
import { Button } from '../../ui/Button'
import { useWide } from '../../ui/hooks'
import { Question } from '../../ui/Question'
import { Stage } from '../../ui/Stage'
import { useFreeMoney } from '../account/useFreeMoney'
import { ScheduleList, ScheduleNotices } from './ScheduleList'
import { PAYROLL_PATH } from './steps'
import './payroll.css'

const TITLE = 'Pay your team.'
const HELP = 'A few quick questions, then one signature. Everyone claims their own pay on payday.'

/** Start a payroll, or look back at the ones already locked. On wide screens those are the paper beside the question. */
export function EmployerPage() {
  const { started } = usePayrollForm()
  const wide = useWide()
  // One main button at a time: the money comes first.
  const money = useFreeMoney({ low: true })
  const start = <Button label={started ? 'Finish your payroll' : 'Start a payroll'} tone={money ? 'quiet' : 'primary'} large onClick={() => navigate(PAYROLL_PATH)} />
  if (wide) {
    return (
      <PageFrame bleed>
        <Stage flows paper={<ScheduleList />}>
          <div className="stage-main">
            <Question id="start" title={TITLE} help={HELP} notice={<ScheduleNotices />} detail={money?.detail} actions={<>{money?.button}{start}</>} />
          </div>
        </Stage>
      </PageFrame>
    )
  }
  return (
    <PageFrame>
      <div className="employer">
        <section className="employer-start">
          <h1 className="question-title">{TITLE}</h1>
          <p className="question-help">{HELP}</p>
          {money && <p className="question-detail"><span>{money.detail}</span></p>}
          {money?.button}
          {start}
        </section>
        <ScheduleList />
      </div>
    </PageFrame>
  )
}
