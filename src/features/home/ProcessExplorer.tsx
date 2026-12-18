import { useCallback, useEffect, useRef, useState } from 'react'
import { easeOutBack } from '../../ui/curves'
import { Dial } from '../../ui/Dial'
import { useReducedMotion, useResponsive, useWide } from '../../ui/hooks'
import { Tilt3D } from '../../ui/Motion'
import { FRAME, IPhoneFrame } from '../story/IPhoneFrame'
import { ConvertScreen, EmployerScreen, WorkerScreen } from '../story/PhoneScreens'
import '../story/story.css'

type Screen = 'employer' | 'worker' | 'convert'
type Step = { title: string; body: string; screen: Screen; from: number; to: number }

const STEPS: Step[] = [
  { title: 'Set it up', body: 'A few short questions, one at a time.', screen: 'employer', from: 5.1, to: 6.9 },
  { title: 'Sign once', body: 'One approval in your wallet locks every payday.', screen: 'employer', from: 7.4, to: 10.3 },
  { title: 'Payday', body: 'Each one opens on its date, to the second.', screen: 'worker', from: 17.2, to: 20.8 },
  { title: 'Claim it', body: 'One tap, and the pay is in their own wallet.', screen: 'worker', from: 21.3, to: 25.3 },
  { title: 'Get pesos', body: 'Or turn USDC into PHPT in the same transaction.', screen: 'convert', from: 27.0, to: 30.4 },
]

/**
 * How a payroll runs, one step at a time: turn the wheel and the phone plays
 * it. It runs through them by itself until someone takes over.
 */
export function ProcessExplorer() {
  const reduced = useReducedMotion()
  const [step, setStep] = useState(0)
  const [progress, setProgress] = useState(0)
  const [started, setStarted] = useState(false)
  const touring = useRef(false)
  const advance = useRef<number | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const playToken = useRef(0)

  const play = useCallback((index: number) => {
    const token = ++playToken.current
    const duration = (STEPS[index].to - STEPS[index].from) * 1000
    if (reduced) { setProgress(1); return }
    const begun = performance.now()
    const tick = (now: number) => {
      if (token !== playToken.current) return
      const t = Math.min(1, (now - begun) / duration)
      setProgress(t)
      if (t < 1) { requestAnimationFrame(tick); return }
      if (!touring.current) return
      advance.current = window.setTimeout(() => {
        if (touring.current) select((index + 1) % STEPS.length, false)
      }, 1400)
    }
    setProgress(0)
    requestAnimationFrame(tick)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced])

  const select = useCallback((index: number, byPerson = true) => {
    if (advance.current) window.clearTimeout(advance.current)
    if (byPerson) touring.current = false
    const next = Math.max(0, Math.min(STEPS.length - 1, index))
    setStep(next)
    play(next)
  }, [play])

  // Starts once it's mostly in view.
  useEffect(() => {
    const node = root.current
    if (!node || started) return
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.intersectionRatio >= 0.35)) return
      observer.disconnect()
      setStarted(true)
      touring.current = !reduced
      select(0, false)
    }, { threshold: [0, 0.35, 0.6] })
    observer.observe(node)
    return () => observer.disconnect()
  }, [started, reduced, select])

  useEffect(() => () => {
    playToken.current += 1
    if (advance.current) window.clearTimeout(advance.current)
  }, [])

  const g = started ? STEPS[step].from + (STEPS[step].to - STEPS[step].from) * progress : STEPS[0].from
  const height = useResponsive(396, { md: 540, lg: 660 })
  const scale = useResponsive(0.43, { md: 0.58, lg: 0.68 })
  const wide = useWide()

  return (
    <div ref={root} className="runs">
      <div className="runs-phone"><PhoneStage step={step} g={g} scale={scale} height={height} /></div>
      <div className="runs-wheel">
        <Dial label="Steps in a payroll" options={STEPS.map((item) => item.title)} index={step} onChange={(index) => select(index)} size={wide ? 88 : 52} pitch={wide ? 1.5 : 1.35} touch="tap" />
        <div className="runs-body">
          <p key={step}>{STEPS[step].body}</p>
          <span className="runs-progress" aria-hidden><span style={{ transform: `scaleX(${progress})` }} /></span>
        </div>
      </div>
    </div>
  )
}

/** The phone in 3D: extruded body, ground shadow, a swing toward the viewer whenever the step changes, and pointer tilt on top. */
function PhoneStage({ step, g, scale, height }: { step: number; g: number; scale: number; height: number }) {
  const screen = STEPS[step].screen === 'employer'
    ? <EmployerScreen g={g} />
    : STEPS[step].screen === 'worker' ? <WorkerScreen g={g} /> : <ConvertScreen g={g} />
  const w = FRAME.width * scale
  const h = FRAME.height * scale
  const swing = useSwing(step)
  const baseY = -14 + 30 * swing // turns in from the right

  return (
    <div className="process-stage" style={{ height }} aria-hidden>
      <span className="process-ground" style={{ width: w * (0.9 + 0.15 * Math.abs(swing)), bottom: (height - h) / 2 - 18 }} />
      <Tilt3D maxTilt={9} baseX={6} baseY={baseY} perspective={1111} radius={68 * scale} style={{ width: w, height: h }}>
        <div style={{ width: FRAME.width, height: FRAME.height, transform: `scale(${scale})`, transformOrigin: '0 0' }}>
          <ExtrudedPhone screen={screen} />
        </div>
      </Tilt3D>
    </div>
  )
}

/** 1 → 0 with an overshoot every time `key` changes. */
function useSwing(key: number) {
  const reduced = useReducedMotion()
  const [value, setValue] = useState(0)
  useEffect(() => {
    if (reduced) { setValue(0); return }
    const started = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / 900)
      setValue(1 - easeOutBack(t))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [key, reduced])
  return value
}

/** The frame plus solid layers behind it, so a turned phone shows a body with thickness. */
function ExtrudedPhone({ screen }: { screen: React.ReactNode }) {
  const layers = 9
  return (
    <div className="extruded-phone" style={{ width: FRAME.width, height: FRAME.height }}>
      {Array.from({ length: layers }, (_, k) => layers - k).map((i) => {
        const t = i / layers
        const mix = (a: number, b: number) => Math.round(a + (b - a) * t)
        return (
          <span
            key={i}
            className="extruded-layer"
            // Flutter's +z is farther away; CSS's is closer.
            style={{ transform: `translateZ(${-i * 3.2}px)`, background: `rgb(${mix(0x3A, 0x15)}, ${mix(0x3D, 0x17)}, ${mix(0x46, 0x1C)})` }}
          />
        )
      })}
      <IPhoneFrame screen={screen} />
      <span className="extruded-rim" />
    </div>
  )
}
