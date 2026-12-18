import type { CSSProperties, ReactNode } from 'react'
import { ArrowDown, ArrowRightLeft, Check, ChevronLeft, House, LockKeyhole, PenLine, UsersRound, Wallet, X } from 'lucide-react'
import { PAYROLL_STEPS, stepIndex, type PayrollStep } from '../payroll/steps'
import { formatAmount } from '../../state/amount'
import { stampCurve } from '../../ui/curves'
import { DialFace } from '../../ui/Dial'
import { arrive, roll } from '../../ui/dial-math'
import { SweldoLogo } from '../../ui/Logo'
import { ClaimedStamp, PayrollPaper } from '../../ui/Paper'
import { SCREEN } from './IPhoneFrame'
import { easeBack, easeInOut, easeOut, seg } from './script'
import '../../ui/question.css'
import '../../ui/dial.css'

// Every screen here is a pure function of story time, so the story can be
// paused, scrubbed and replayed frame-exactly.

const TABS = [
  { icon: House, label: 'Overview' },
  { icon: UsersRound, label: 'Pay your team' },
  { icon: Wallet, label: 'My pay' },
]

/** The Sweldo app chrome inside the phone. */
function PhoneApp({ title, tab = 2, children }: { title: string; tab?: number; children: ReactNode }) {
  return (
    <div className="phone-app">
      <div className="phone-app-body">
        <div className="phone-app-top">
          <SweldoLogo />
          <span className="phone-testnet">Testnet</span>
        </div>
        <h3 className="phone-app-title">{title}</h3>
        {children}
      </div>
      <div className="phone-tabs">
        {TABS.map((item, index) => {
          const Icon = item.icon
          return (
            <div key={item.label} className={`phone-tab ${index === tab ? 'selected' : ''}`}>
              <span className="phone-tab-indicator"><Icon size={21} /></span>
              <span className="phone-tab-label">{item.label}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** A finger tap: a dot that presses in and a ring that spreads. */
function Tapped({ t, children, style }: { t: number; children: ReactNode; style?: CSSProperties }) {
  const active = t > 0 && t < 1
  const press = active ? Math.sin(t * Math.PI) : 0
  return (
    <div className="phone-tapped" style={style}>
      <div style={{ transform: `scale(${1 - 0.04 * press})` }}>{children}</div>
      {active && (
        <>
          <span className="phone-tap-ring" style={{ transform: `translate(-50%, -50%) scale(${0.6 + 1.4 * t})`, borderColor: `rgba(20, 33, 58, ${0.35 * (1 - t)})` }} />
          <span className="phone-tap-dot" style={{ background: `rgba(20, 33, 58, ${0.28 * press})` }} />
        </>
      )}
    </div>
  )
}

function PhoneButton({ label, color = 'var(--stamp)', tap = 0, icon, waiting }: { label: string; color?: string; tap?: number; icon?: ReactNode; waiting?: boolean }) {
  return (
    <Tapped t={tap}>
      <div className={`phone-button ${waiting ? 'is-waiting' : ''}`} style={waiting ? undefined : { background: color }}>
        {icon}
        <span>{label}</span>
      </div>
    </Tapped>
  )
}

/** A stamp whose landing is driven by story time. */
function TimedStamp({ t, label = 'Claimed', color = 'var(--stamp)' }: { t: number; label?: string; color?: string }) {
  if (t <= 0) return null
  const scale = 1.9 - 0.9 * stampCurve(t)
  return (
    <span style={{ display: 'inline-block', opacity: Math.min(1, t * 2.5), transform: `scale(${scale})` }}>
      <ClaimedStamp label={label} color={color} />
    </span>
  )
}

/** The wallet's approval sheet sliding over the app. */
function ConfirmSheet({ visible, approveTap, title, rows }: { visible: number; approveTap: number; title: string; rows: [string, string][] }) {
  if (visible <= 0) return null
  const shift = (1 - easeOut(visible)) * 420
  return (
    <div className="phone-overlay">
      <div className="phone-scrim" style={{ background: `rgba(20, 33, 58, ${0.32 * visible})` }} />
      <div className="phone-confirm" style={{ transform: `translateY(${shift}px)` }}>
        <span className="phone-confirm-handle" />
        <div className="phone-confirm-head">
          <span className="phone-confirm-icon"><PenLine size={18} /></span>
          <span className="t-subtitle" style={{ fontSize: 18 }}>{title}</span>
        </div>
        {rows.map(([label, value]) => (
          <div key={label} className="phone-confirm-row">
            <span className="t-body-sm">{label}</span>
            <span className="t-figures">{value}</span>
          </div>
        ))}
        <div style={{ height: 18 }} />
        <PhoneButton label="Approve" tap={approveTap} />
      </div>
    </div>
  )
}

const PAYDAYS = ['Nov 3', 'Dec 3', 'Jan 3', 'Feb 3', 'Mar 3', 'Apr 3']
const COUNTS = Array.from({ length: 12 }, (_, i) => String(i + 1))

/** One payroll question on the phone, as the app asks it. */
function PhoneQuestion({ step, title, detail, action, children, style }: {
  step: PayrollStep; title: string; detail?: string; action: ReactNode; children: ReactNode; style?: CSSProperties
}) {
  const at = stepIndex(step)
  return (
    <div className="phone-question" style={style}>
      <div className="phone-question-bar">
        <ChevronLeft size={24} />
        <span className="question-slots">
          {PAYROLL_STEPS.map((item, i) => <span key={item} className={`question-slot ${i < at ? 'is-punched' : i === at ? 'is-ready' : ''}`} />)}
        </span>
        <X size={22} />
      </div>
      <h3 className="phone-app-title">{title}</h3>
      {children}
      <div className="phone-question-foot">
        {detail && <p className="phone-detail">{detail}</p>}
        {action}
      </div>
    </div>
  )
}

/** Scene 2: the wheel rolls to six paydays, then one signature locks them. */
export function EmployerScreen({ g }: { g: number }) {
  const position = roll(seg(g, 5.5, 6.6), 5)
  const count = Math.max(1, Math.min(COUNTS.length, Math.round(position) + 1))
  const turn = easeInOut(seg(g, 7, 7.35))
  const sheet = seg(g, 7.9, 8.3) - seg(g, 9.2, 9.6)
  const locked = seg(g, 9.5, 10)
  const lines: [string, string][] = [
    ['For', 'Ana Santos'], ['Into', 'GBX7…Q2LM'], ['Total', '1,800 USDC'],
    ['How often', 'Every month'], ['How many', '6 paydays of 300'], ['Starting', 'Nov 3'],
  ]

  return (
    <div className="phone-screen phone-app">
      {turn < 1 && (
        <PhoneQuestion
          step="many"
          title="How many paydays?"
          detail={`${formatAmount(1800 / count)} USDC each. The last is ${PAYDAYS[Math.min(count, PAYDAYS.length) - 1]}.`}
          action={<PhoneButton label="Next: the first one" tap={seg(g, 6.7, 7.05)} />}
          style={{ opacity: 1 - turn, transform: `translateY(${-40 * turn}px)` }}
        >
          <div className="phone-wheel" style={{ height: 420 }}>
            <DialFace width={SCREEN.width} height={420} rim={50} size={104} pitch={1.2} labels={COUNTS} position={position} />
          </div>
        </PhoneQuestion>
      )}
      {turn > 0 && (
        <PhoneQuestion
          step="review"
          title={locked > 0 ? 'Payroll locked.' : 'Ready to lock it?'}
          action={locked > 0
            ? <PhoneButton label="Done" icon={<Check size={18} />} />
            : <PhoneButton label="Lock payroll on Stellar" icon={<LockKeyhole size={18} />} tap={seg(g, 7.5, 7.9)} />}
          style={{ opacity: turn, transform: `translateY(${40 * (1 - turn)}px)` }}
        >
          <div className="phone-slip">
            <PayrollPaper>
              {lines.map(([label, value]) => (
                <div key={label} className="phone-slip-line"><span className="t-body-sm">{label}</span><span>{value}</span></div>
              ))}
            </PayrollPaper>
            <span className="phone-slip-stamp"><TimedStamp t={locked} label="Locked" /></span>
          </div>
        </PhoneQuestion>
      )}
      <ConfirmSheet visible={sheet} approveTap={seg(g, 8.7, 9.1)} title="Confirm in Varial" rows={[['Lock', '1,800 USDC'], ['Paydays', '6, monthly'], ['Network', 'Testnet']]} />
    </div>
  )
}

/** Scenes 4 and 5: the countdown runs out, one tap claims it, and the wheel moves on. */
export function WorkerScreen({ g }: { g: number }) {
  const onward = seg(g, 25.75, 26.4)
  const position = g < 17.2 ? -arrive(seg(g, 16.3, 17.2), 3) : roll(onward, 1)
  const stamp = onward > 0.5 ? 0 : seg(g, 23.9, 24.5)
  const claimed = g >= 23.9
  const moved = onward > 0.5
  const ready = g >= 20 && !claimed
  const remaining = Math.ceil(Math.min(3, Math.max(0, 20 - Math.max(g, 17))))
  const title = moved ? 'Payday is in 30d 0h.' : claimed ? 'It’s in your wallet.' : ready ? 'It’s payday!' : `Payday is in 0m 0${remaining}s.`

  return (
    <div className="phone-screen">
      <PhoneApp title={title}>
        <p className="phone-help">{claimed ? '1,500 USDC still to come, over 5 paydays.' : '1,800 USDC still to come, over 6 paydays.'}</p>
        <div className="phone-wheel" style={{ height: 316, margin: '0 -24px' }}>
          <DialFace width={SCREEN.width} height={316} rim={50} size={64} pitch={1.95} labels={PAYDAYS} position={position}>
            <span className={`phone-mark ${ready ? 'is-ready' : ''}`}>
              {stamp > 0
                ? <TimedStamp t={stamp} />
                : <>{ready ? <span className="phone-dot" /> : <LockKeyhole size={16} />}300 USDC</>}
            </span>
          </DialFace>
        </div>
      </PhoneApp>
      <div className="phone-cta">
        {moved
          ? <PhoneButton label="Claim on Dec 3" icon={<LockKeyhole size={18} />} waiting />
          : claimed
            ? <PhoneButton label="Next: Dec 3" tap={seg(g, 25.4, 25.75)} />
            : ready
              ? <div style={{ transform: `scale(${0.94 + 0.06 * easeBack(seg(g, 20, 20.35))})` }}><PhoneButton label="Claim 300 USDC" color="var(--payday)" tap={seg(g, 21.6, 22)} /></div>
              : <PhoneButton label="Claim on Nov 3" icon={<LockKeyhole size={18} />} waiting />}
      </div>
      <ConfirmSheet visible={seg(g, 21.9, 22.4) - seg(g, 23.3, 23.8)} approveTap={seg(g, 23, 23.4)} title="Confirm in Varial" rows={[['Claim', '300 USDC'], ['To', 'Your wallet'], ['Network', 'Testnet']]} />
    </div>
  )
}

/** Scene 6: claim-and-convert to PHPT. */
export function ConvertScreen({ g }: { g: number }) {
  const counted = easeOut(seg(g, 27.2, 28.6))
  const quoteLeft = Math.round(Math.min(60, Math.max(0, 60 - (g - 27) * 1.2)))
  const tap = seg(g, 29, 29.4)
  const stamp = seg(g, 29.6, 30.2)

  return (
    <div className="phone-screen">
      <PhoneApp title="Claim as PHPT">
        <div className="phone-card" style={{ padding: 18 }}>
          <div className="t-caption">You claim</div>
          <div className="t-amount">300 test-USDC</div>
          <div style={{ padding: '10px 0', color: 'var(--stamp)', height: 44, boxSizing: 'border-box' }}><ArrowDown size={24} /></div>
          <div className="t-caption">You receive about</div>
          <div className="t-amount-lg" style={{ color: 'var(--payday)' }}>{formatAmount(Math.round(17040 * counted))} PHPT</div>
          <div className="phone-divider" />
          <div className="phone-row"><span className="t-body-sm">At least</span><span className="t-figures">16,869.6 PHPT</span></div>
          <div className="phone-row" style={{ marginTop: 6 }}><span className="t-body-sm">Price may move</span><span className="t-figures">Up to 1%</span></div>
          <div className="phone-row" style={{ marginTop: 6 }}><span className="t-body-sm">Quote</span><span className="t-figures">{quoteLeft}s left</span></div>
        </div>
        <div style={{ height: 22 }} />
        <div style={{ height: 80 }}>
          {stamp > 0
            ? (
              <div className="phone-row" style={{ height: '100%' }}>
                <span className="t-subtitle">17,040 PHPT is in your wallet.</span>
                <TimedStamp t={stamp} label="Converted" color="var(--payday)" />
              </div>
            )
            : <PhoneButton label="Claim and convert" icon={<ArrowRightLeft size={18} />} tap={tap} />}
        </div>
        <p className="t-caption m0">Test assets on Stellar Testnet. One transaction claims and converts, or nothing happens.</p>
      </PhoneApp>
    </div>
  )
}
