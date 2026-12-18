import { PageFrame } from '../../app/Shell'
import { navigate } from '../../app/router'
import { usePayrollForm } from '../../state/payroll-form'
import { Button } from '../../ui/Button'
import { ScheduleList } from './ScheduleList'
import { PAYROLL_PATH } from './steps'
import './payroll.css'

/** Start a payroll, or look back at the ones already locked. */
export function EmployerPage() {
  const { started } = usePayrollForm()
  return (
    <PageFrame>
      <div className="employer">
        <section className="employer-start">
          <h1 className="headline">Pay your team.</h1>
          <p className="lede">A few quick questions, then one signature. Everyone claims their own pay on payday.</p>
          <Button label={started ? 'Finish your payroll' : 'Start a payroll'} large onClick={() => navigate(PAYROLL_PATH)} />
        </section>
        <ScheduleList />
      </div>
    </PageFrame>
  )
}
