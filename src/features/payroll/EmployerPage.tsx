import { PageFrame } from '../../app/Shell'
import { navigate } from '../../app/router'
import { usePayrollForm } from '../../state/payroll-form'
import { Button } from '../../ui/Button'
import { useWide } from '../../ui/hooks'
import { Ask, Question } from '../../ui/Question'
import { Stage } from '../../ui/Stage'
import { MONEY_FIRST, useFreeMoney } from '../account/useFreeMoney'
import { useFeedbackDue } from '../sharing/useFeedbackDue'
import { ScheduleList, ScheduleNotices } from './ScheduleList'
import { PAYROLL_PATH } from './steps'
import './payroll.css'

/** Start a payroll, or look back at the ones already locked. On wide screens those are the paper beside the question. */
export function EmployerPage() {
  const { started } = usePayrollForm()
  const wide = useWide()
  // One thing at a time: how the last payroll went, then the money, then the next one.
  const money = useFreeMoney({ low: true })
  const due = useFeedbackDue()
  const title = due ? 'One more step.' : 'Pay your team.'
  const help = due ? due.about : money ? MONEY_FIRST : started ? 'You have a payroll to finish.' : 'We ask you one thing at a time.'
  const picture = due ? due.picture : money ? 'money' : 'people'
  const detail = due ? undefined : money?.detail
  const actions = due ? due.button : (
    <>
      {money?.button}
      <Button label={started ? 'Finish your payroll' : 'Start a payroll'} tone={money ? 'quiet' : 'primary'} large onClick={() => navigate(PAYROLL_PATH)} />
    </>
  )
  if (wide) {
    return (
      <PageFrame bleed>
        <Stage flows paper={<ScheduleList />}>
          <div className="stage-main">
            <Question id={due ? 'due' : 'start'} title={title} help={help} picture={picture} notice={<ScheduleNotices />} detail={detail} actions={actions} />
          </div>
        </Stage>
      </PageFrame>
    )
  }
  return (
    <PageFrame>
      <div className="employer">
        <section className="employer-start">
          <h1 className="question-title">{title}</h1>
          <Ask picture={picture}>{help}</Ask>
          {detail && <p className="question-detail"><span>{detail}</span></p>}
          <div className="question-actions">{actions}</div>
        </section>
        <ScheduleList />
      </div>
    </PageFrame>
  )
}
