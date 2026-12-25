import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Wallet } from 'lucide-react'
import { ACTIVITY_PATH, navigate, useLocation } from '../../app/router'
import { isReplayPath } from '../sharing/steps'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { useWide } from '../../ui/hooks'
import { SweldoLogo } from '../../ui/Logo'
import { PictureChoice, type PictureName } from '../../ui/Picture'
import { Question } from '../../ui/Question'
import { BlankPaper, Stage } from '../../ui/Stage'
import { saveRole, savedRole, type Role } from './role'
import './onboarding.css'

const rolePath = (role: Role) => role === 'employer' ? '/employer' : '/pay'

const ROLES: { role: Role; picture: PictureName; label: string; note: string }[] = [
  { role: 'employer', picture: 'people', label: 'Pay my team', note: 'Set up a payroll and lock it.' },
  { role: 'employee', picture: 'money', label: 'Get my pay', note: 'See your paydays and claim them.' },
]

/**
 * A first visit, one question at a time: what you came to do, on two cards that
 * go on by themselves, then your wallet. The wallet is asked for once. After
 * that the app asks only when it needs it.
 */
export function FirstUse({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const wallet = useWallet()
  const wide = useWide()
  const here = useLocation()
  const [role, setRole] = useState<Role | null>(savedRole)
  const [askWallet, setAskWallet] = useState(false)
  const routed = useRef(false)

  useEffect(() => {
    if (!enabled || routed.current) return
    routed.current = true
    const path = window.location.hash.replace(/^#/, '').split('?')[0]
    if (role && (!path || path === '/')) navigate(rolePath(role))
  }, [enabled, role])

  const choose = (next: Role) => {
    saveRole(next)
    setRole(next)
    setAskWallet(!wallet.session)
    // An employer's next question is the payroll itself.
    navigate(next === 'employer' ? '/employer/new' : '/pay')
  }
  const later = useCallback(() => setAskWallet(false), [])
  // Answered once a wallet connects, so disconnecting later doesn't ask again.
  if (askWallet && wallet.session) setAskWallet(false)

  // The activity log asks a question of its own, and can be opened from the wallet picker here.
  // Someone opening a tester's recording has come to watch, not to use Sweldo.
  const asking = !enabled || here === ACTIVITY_PATH || isReplayPath(here) ? null : role === null ? 'role' : askWallet && !wallet.session ? 'wallet' : null
  return (
    <>
      <div inert={asking !== null} aria-hidden={asking !== null || undefined}>{children}</div>
      {asking && createPortal(
        <div className="first-use" role="dialog" aria-modal="true" aria-labelledby="question-title">
          <div className="first-use-bar"><SweldoLogo /></div>
          {/* The paper this person will be working with: a payroll to fill in, or the paydays coming to them. */}
          <div className="first-use-page"><Stage paper={<BlankPaper title={role === 'employee' ? 'Every payday' : undefined} />}><div className="stage-main">{asking === 'role' ? (
            <Question id="role" plain picture="tap" title="What do you want to do?" help={`${wide ? 'Click' : 'Tap'} one to start.`} actions={null}>
              <div className="picture-choices">
                {ROLES.map(({ role: one, ...card }) => <PictureChoice key={one} {...card} onClick={() => choose(one)} />)}
              </div>
            </Question>
          ) : (
            <Question
              id="wallet"
              picture="wallet"
              title="Connect your wallet."
              help={`${role === 'employer' ? 'You need one to pay your team.' : 'Use the one your employer pays.'} We show you how, step by step.`}
              actions={(
                <>
                  <Button label="Connect wallet" icon={<Wallet />} large onClick={wallet.openSheet} />
                  <Button label="Look around first" tone="quiet" large onClick={later} />
                </>
              )}
            />
          )}</div></Stage></div>
        </div>,
        document.body,
      )}
    </>
  )
}
