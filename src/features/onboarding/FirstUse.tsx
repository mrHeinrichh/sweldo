import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Wallet } from 'lucide-react'
import { ACTIVITY_PATH, navigate, useLocation } from '../../app/router'
import { isReplayPath } from '../sharing/steps'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { Dial, useDialType } from '../../ui/Dial'
import { useWide } from '../../ui/hooks'
import { SweldoLogo } from '../../ui/Logo'
import { Question } from '../../ui/Question'
import { BlankPaper, Stage } from '../../ui/Stage'
import { WalletTile } from '../../ui/WalletTile'
import './onboarding.css'

type Role = 'employer' | 'employee'
const ROLE_KEY = 'sweldo-role-v1'
const rolePath = (role: Role) => role === 'employer' ? '/employer' : '/pay'

const ROLES: { role: Role; label: string; detail: string }[] = [
  { role: 'employer', label: 'Paying my team', detail: 'Set up payroll and lock it with one signature.' },
  { role: 'employee', label: 'Getting paid', detail: 'See your paydays and claim your pay.' },
]

function savedRole(): Role | null {
  try {
    const value = localStorage.getItem(ROLE_KEY)
    return value === 'employer' || value === 'employee' ? value : null
  } catch { return null }
}

/**
 * A first visit, one question at a time: why you're here, then your wallet.
 * The wallet is asked for once. After that the app asks only when it needs it.
 */
export function FirstUse({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const wallet = useWallet()
  const wide = useWide()
  const type = useDialType()
  const here = useLocation()
  const [role, setRole] = useState<Role | null>(savedRole)
  const [picked, setPicked] = useState(0)
  const [askWallet, setAskWallet] = useState(false)
  const routed = useRef(false)

  useEffect(() => {
    if (!enabled || routed.current) return
    routed.current = true
    const path = window.location.hash.replace(/^#/, '').split('?')[0]
    if (role && (!path || path === '/')) navigate(rolePath(role))
  }, [enabled, role])

  const choose = () => {
    const next = ROLES[picked].role
    try { localStorage.setItem(ROLE_KEY, next) } catch { /* The choice still works for this visit. */ }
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
          <div className="first-use-page"><Stage paper={<BlankPaper title={(role ?? ROLES[picked].role) === 'employee' ? 'Every payday' : undefined} />}><div className="stage-main">{asking === 'role' ? (
            <Question
              id="role"
              title="What brings you here?"
              help="Turn the wheel, or tap your answer."
              detail={ROLES[picked].detail}
              actions={<Button label="Continue" large onClick={choose} />}
            >
              <Dial label="What brings you here?" options={ROLES.map((item) => item.label)} index={picked} onChange={setPicked} {...type.pair} hint />
            </Question>
          ) : (
            <Question
              id="wallet"
              art={wide ? undefined : <WalletTile />}
              title="Connect your wallet."
              help={role === 'employer'
                ? 'You’ll sign payroll with it. Sweldo never holds your money or your keys.'
                : 'Use the wallet your employer pays. Your paydays show up as soon as you connect.'}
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
