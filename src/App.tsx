import { lazy, Suspense, type ComponentType } from 'react'
import { Catch } from './app/Lost'
import { Shell } from './app/Shell'
import './state/evidence'
import { ACTIVITY_PATH, isPayrollFlow, STORY_PATH, useLocation } from './app/router'
import { isFeedbackFlow, replayId } from './features/sharing/steps'
import { useFeedbackFirst } from './features/sharing/useFeedbackDue'
import { HomePage } from './features/home/HomePage'
import { FirstUse } from './features/onboarding/FirstUse'
import { EmployeePage } from './features/payouts/EmployeePage'
import { EmployerPage } from './features/payroll/EmployerPage'
import { PayrollFlow } from './features/payroll/PayrollFlow'
import { FeedbackPage } from './features/sharing/FeedbackPage'
import { TourProvider } from './features/tour/tour'
import { fetched } from './lib/again'
import { AccountProvider } from './state/account'
import { PayoutsProvider } from './state/payouts'
import { PayrollFormProvider } from './state/payroll-form'
import { RefillProvider } from './state/refill'
import { SchedulesProvider } from './state/schedules'
import { ToastProvider } from './state/toast'
import { WalletProvider } from './state/wallet'
import { ActivityProgress } from './ui/ActivityProgress'

/** The pages everybody goes through come with the app, so none of them can go missing on the way. These few open on their own. */
const late = <P extends object>(load: () => Promise<ComponentType<P>>) => lazy(async () => ({ default: await fetched(load) }))
const StoryPage = late(() => import('./features/story/StoryPage').then((m) => m.StoryPage))
const ActivityPage = late(() => import('./features/activity/ActivityPage').then((m) => m.ActivityPage))
const ReplayPage = late(() => import('./features/sharing/ReplayPage').then((m) => m.ReplayPage))

const presenting = import.meta.env.VITE_STORY_DEMO === 'true'

function Page() {
  const path = useLocation()
  if (useFeedbackFirst(path)) return null
  if (isPayrollFlow(path)) return <PayrollFlow />
  if (path === '/employer') return <EmployerPage />
  if (path === '/pay') return <EmployeePage />
  if (path === STORY_PATH) return <StoryPage />
  if (path === ACTIVITY_PATH) return <ActivityPage />
  if (isFeedbackFlow(path)) return <FeedbackPage />
  const replay = replayId(path)
  if (replay) return <ReplayPage key={replay} id={replay} />
  return <HomePage />
}

function Pages() {
  return (
    <Catch at={useLocation()}>
      <Suspense fallback={<div className="page-wait"><ActivityProgress title="Opening the page" steps={['Opening the page']} current={0} detail="One moment." /></div>}>
        <Page />
      </Suspense>
    </Catch>
  )
}

/**
 * Providers mirror the Flutter app's MultiBlocProvider: wallet, account
 * setup, and the form and lists that survive tab switches.
 */
export default function App() {
  return (
    <ToastProvider>
      <WalletProvider>
        <AccountProvider>
          <RefillProvider>
            <PayrollFormProvider>
              <SchedulesProvider>
                <PayoutsProvider>
                  <TourProvider autoStart={false}>
                    <FirstUse enabled={!presenting}>
                      <Shell>
                        <Pages />
                      </Shell>
                    </FirstUse>
                  </TourProvider>
                </PayoutsProvider>
              </SchedulesProvider>
            </PayrollFormProvider>
          </RefillProvider>
        </AccountProvider>
      </WalletProvider>
    </ToastProvider>
  )
}
