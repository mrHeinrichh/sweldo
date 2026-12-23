import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import {
  arrive, clampIndex, dialRadius, HOLES, indexAtTap, indexTyped, labelGap, labelReach, pairedOn, presence, resist, restingIndex, roll, rollDuration, runningOn, sizeForWhole, stepOf,
} from './dial-math'
import { useReducedMotion, useWide } from './hooks'
import './dial.css'

export type DialSide = 'left' | 'right'

/**
 * What the punch is doing while something is being settled, instead of marking
 * a choice. Ringed and waiting for a person, filling up with Stellar's next
 * ledger, then through the paper.
 */
export type DialWork = 'waiting' | 'running' | 'done'

const DEGREES = 180 / Math.PI
/** Whole holes the wheel turns through as it arrives, so it lands on one. */
const SPIN_IN = 3
const SPIN_IN_MS = 820
/** How far it is drawn back before the punch falls, in holes. */
const BRACE = 0.13

/** The width of each label at 1px, so the longest one can be fitted to the screen. */
function widestLabel(labels: string[]) {
  const context = document.createElement('canvas').getContext('2d')
  if (!context) return 6
  context.font = "800 100px Archivo, system-ui, sans-serif"
  // The label's own -0.045em tracking, which canvas doesn't apply.
  return Math.max(...labels.map((label) => context.measureText(label).width / 100 - label.length * 0.045), 0.6)
}

export type DialFaceProps = {
  width: number
  height: number
  /** Where the wheel's edge meets the reading line, from the side it sits on. */
  rim: number
  /** The reading line, from the top. Halfway down unless it's given. */
  line?: number
  size: number
  /** Distance between labels, as a multiple of their size. */
  pitch?: number
  /** Thickness of the paper strip round the wheel. */
  band?: number
  /** Sprocket holes round the wheel. */
  holes?: number
  /** How far the strip carries on above and below the box, so the wheel comes in from the edge as one whole arc. */
  overrun?: number
  /** The longest label's width, in label sizes. With it, a label that can't be read whole isn't shown at all. */
  widest?: number
  side?: DialSide
  labels: string[]
  position: number
  /** Extra turn of the wheel itself, in holes, so it keeps rolling between questions. */
  turned?: number
  work?: DialWork
  /** The stretch of time the ring stands for while it's running. It just turns when that isn't known. */
  passage?: { from: number; to: number } | null
  /** Sits under the chosen label, inside the gap before the next one. */
  children?: ReactNode
}

/**
 * The feed wheel, drawn at one position: payroll paper's sprocket strip wrapped
 * round a drum. The hole on the reading line is punched; every other choice
 * curves away from it, fading, so the next one is always in view.
 */
export function DialFace({ width, height, rim, line = height / 2, size, pitch = 1.5, band = 40, holes = HOLES, overrun = 0, widest, side = 'left', labels, position, turned = 0, work, passage = null, children }: DialFaceProps) {
  const step = stepOf(holes)
  const radius = dialRadius(size, pitch, step)
  const inner = radius - band
  const way = side === 'left' ? 1 : -1
  const centerX = side === 'left' ? rim - radius : width - rim + radius
  const centerY = line
  const gap = labelGap(size)
  const angle = -(position + turned) * step * way

  const nearest = Math.round(position)
  const shown = []
  for (let i = nearest - 4; i <= nearest + 4; i += 1) {
    if (i < 0 || i >= labels.length) continue
    const distance = i - position
    const theta = distance * step
    const over = widest === undefined ? 0 : labelReach(size, pitch, widest, theta, step) - (theta < 0 ? centerY : height - centerY) - 0.5
    const opacity = presence(distance) * Math.max(0, Math.min(1, 1 - over / (size * 0.5)))
    if (opacity <= 0.01) continue
    const reach = radius + gap
    shown.push({
      index: i,
      opacity,
      x: centerX + way * reach * Math.cos(theta),
      y: centerY + reach * Math.sin(theta),
      tilt: theta * way * DEGREES,
    })
  }
  // Full when a hole is exactly on the line, empty halfway between two.
  const offHole = Math.abs(position + turned - Math.round(position + turned))
  const punched = Math.max(0, 1 - offHole * 2.6)
  const resting = offHole < 0.02

  return (
    <>
      <svg className={`dial-wheel ${work === 'done' && resting ? 'is-hit' : ''}`} style={overrun ? { top: -overrun } : undefined} width={width} height={height + overrun * 2} aria-hidden>
        <g transform={`translate(${centerX} ${centerY + overrun})`}>
          <g transform={`rotate(${angle * DEGREES})`}>
            <circle r={(radius + inner) / 2} fill="none" strokeWidth={band} className="dial-strip" />
            {Array.from({ length: holes / 2 }, (_, i) => <path key={i} d={wedge(radius, inner, (i * 2 - 0.5) * step, step)} className="dial-band" />)}
            {Array.from({ length: holes }, (_, i) => (
              <circle key={i} className="dial-hole" r={band * 0.17} cx={Math.cos(i * step) * (radius - band / 2)} cy={Math.sin(i * step) * (radius - band / 2)} />
            ))}
            <circle r={inner} className="dial-edge" />
            <circle r={radius} className="dial-perforation" />
          </g>
          {work
            ? <g transform={`translate(${way * (radius - band / 2)} 0)`}><DialPunch band={band} work={work} passage={passage} resting={resting} /></g>
            : <circle className="dial-punch" r={band * 0.2 * (0.55 + 0.45 * punched)} cx={way * (radius - band / 2)} cy={0} style={{ opacity: punched }} />}
        </g>
      </svg>
      {shown.map((item) => (
        <span
          key={item.index}
          className="dial-label"
          aria-hidden
          style={{
            fontSize: size,
            opacity: item.opacity,
            [side]: 0,
            transformOrigin: side === 'left' ? '0 50%' : '100% 50%',
            transform: `translate(${side === 'left' ? item.x : item.x - width}px, ${item.y}px) translateY(-50%) rotate(${item.tilt}deg)`,
          }}
        >
          {labels[item.index]}
        </span>
      ))}
      {children && (
        <div className={`dial-slot is-${side}`} style={{ top: centerY + size * 0.56, [side]: rim + gap, opacity: punched }}>{children}</div>
      )}
    </>
  )
}

/**
 * The punch itself, held over the reading line while the paper rolls beneath
 * it. Its ring is a real clock, so it closes when the thing is done.
 */
function DialPunch({ band, work, passage, resting }: { band: number; work: DialWork; passage: { from: number; to: number } | null; resting: boolean }) {
  const ring = band * 0.4
  const hole = band * 0.2
  if (work === 'done') {
    // It waits for the hole to arrive. The disc it cuts out drops, as it does from a real punch.
    return !resting ? <circle className="dial-ring" r={ring} /> : (
      <>
        <circle className="dial-ring is-burst" r={ring} />
        <circle className="dial-chad" r={band * 0.17} />
        <circle className="dial-punch is-landing" r={hole} />
      </>
    )
  }
  return (
    <>
      {work === 'waiting' && <circle className="dial-ring is-calling" r={ring} />}
      <circle className={`dial-ring ${work === 'running' ? 'is-track' : ''}`} r={ring} />
      {work === 'running' && (passage
        ? <RunningRing key={`${passage.from}:${passage.to}`} r={ring} from={passage.from} to={passage.to} />
        : <circle className="dial-ring is-searching" r={ring} pathLength={1} />)}
    </>
  )
}

/** The same punch on its own, for the strip laid flat. Sized like a hole on a strip `band` wide. */
export function PunchMark({ band, work, passage = null }: { band: number; work: DialWork; passage?: { from: number; to: number } | null }) {
  const half = band * 0.95
  return (
    <svg className="punch-mark" width={half * 2} height={half * 2} viewBox={`${-half} ${-half} ${half * 2} ${half * 2}`} aria-hidden>
      <DialPunch band={band} work={work} passage={passage} resting />
    </svg>
  )
}

/** Closes over a stretch of time, starting from however far along it already is. */
function RunningRing({ r, from, to }: { r: number; from: number; to: number }) {
  const [along] = useState(() => Date.now() - from)
  return (
    <g transform="rotate(-90)">
      <circle className="dial-ring is-filling" r={r} pathLength={1} style={{ animationDuration: `${to - from}ms`, animationDelay: `${-along}ms` }} />
    </g>
  )
}

/** One greenbar band: a slice of the strip, a single hole wide. */
function wedge(outer: number, inner: number, from: number, step: number) {
  const to = from + step
  const point = (r: number, a: number) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`
  return `M${point(outer, from)}A${outer} ${outer} 0 0 1 ${point(outer, to)}L${point(inner, to)}A${inner} ${inner} 0 0 0 ${point(inner, from)}Z`
}

/**
 * One choice at a time. Drag it, flick it, tap a neighbour, scroll over it, or
 * use the arrow keys; on a wheel of numbers, type one. `onChange` fires at each
 * hole, so whatever depends on the choice moves with the wheel.
 */
export function Dial({ label, options, index, onChange, spoken, wheelKey = '', direction = 1, side = 'left', size: maxSize = 44, pitch = 1.5, lead, holes, touch = 'drag', hint = false, work, passage, braced = false, onPunch, onHold, className = '', children, ...rest }: {
  /** What is being chosen, for screen readers. */
  label: string
  options: string[]
  index: number
  onChange: (index: number) => void
  /** The choice in words, when the label alone isn't enough out loud. */
  spoken?: string
  /** Changing it spins a new set of options in, on the same wheel. */
  wheelKey?: string
  direction?: 1 | -1
  side?: DialSide
  /** Largest label size; long labels shrink to fit the screen. */
  size?: number
  pitch?: number
  /** For choices that run on from the first: how far below the top the first one sits, with the rest under it. */
  lead?: number
  /** Holes round this wheel, when it isn't the page's usual one. */
  holes?: number
  /** `tap` leaves vertical swipes to the page, for wheels inside a page that scrolls. */
  touch?: 'drag' | 'tap'
  /** Rocks once if nobody has touched it, to show that it turns. */
  hint?: boolean
  work?: DialWork
  passage?: { from: number; to: number } | null
  /** Draws the wheel back, like a hammer, until whatever is expected arrives. */
  braced?: boolean
  /** The punch has gone through: `work` is done and the hole is under it. */
  onPunch?: () => void
  /** Somebody has the wheel in hand, even if they haven't rolled it anywhere yet. */
  onHold?: () => void
  className?: string
  children?: ReactNode
  'data-tour'?: string
}) {
  const reduced = useReducedMotion()
  const box = useRef<HTMLDivElement>(null)
  const [frame, setFrame] = useState({ width: 0, height: 0, edge: 46, flush: false, band: 40, holes: HOLES, overrun: 0, whole: false })
  const [widest, setWidest] = useState(0)
  const [position, setPosition] = useState(index)
  const [turned, setTurned] = useState(0)
  const [grabbed, setGrabbed] = useState(false)
  const count = options.length
  const list = options.join('\n')

  // The latest values, for handlers and animation frames that outlive a render.
  const live = useRef({ position: index, reported: index, count, onChange, onHold })
  useEffect(() => { live.current.count = count; live.current.onChange = onChange; live.current.onHold = onHold })
  const animation = useRef(0)
  const touched = useRef(false)

  useLayoutEffect(() => {
    const node = box.current
    if (!node) return
    const measure = () => {
      const style = getComputedStyle(node)
      setFrame({
        width: node.clientWidth,
        height: node.clientHeight,
        edge: parseFloat(side === 'left' ? style.paddingLeft : style.paddingRight) || 46,
        flush: style.getPropertyValue('--dial-flush').trim() === '1',
        band: parseFloat(style.getPropertyValue('--dial-band')) || 40,
        holes: parseInt(style.getPropertyValue('--dial-holes'), 10) || HOLES,
        overrun: parseFloat(style.getPropertyValue('--dial-overrun')) || 0,
        whole: style.getPropertyValue('--dial-whole').trim() === '1',
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [side])

  useLayoutEffect(() => {
    let current = true
    const measure = () => { if (current) setWidest(widestLabel(list.split('\n'))) }
    measure()
    document.fonts?.load("800 48px Archivo").then(measure, () => {})
    return () => { current = false }
  }, [list])

  const place = useCallback((next: number) => {
    live.current.position = next
    setPosition(next)
  }, [])

  const report = useCallback((next: number) => {
    const at = clampIndex(next, live.current.count)
    if (at === live.current.reported) return
    live.current.reported = at
    live.current.onChange(at)
  }, [])

  const stop = useCallback(() => {
    if (animation.current) cancelAnimationFrame(animation.current)
    animation.current = 0
  }, [])

  /** Runs `at(t)` every frame for `duration`; lands at once when motion is off or the page is hidden. */
  const animate = useCallback((duration: number, at: (t: number) => number, onStep?: (value: number) => void) => {
    stop()
    const land = () => { animation.current = 0; const end = at(1); place(end); onStep?.(end) }
    if (reduced || document.visibilityState === 'hidden') { land(); return }
    const started = performance.now()
    const tick = (now: number) => {
      const t = (now - started) / duration
      if (t >= 1) { land(); return }
      const value = at(Math.max(0, t))
      place(value)
      onStep?.(value)
      animation.current = requestAnimationFrame(tick)
    }
    animation.current = requestAnimationFrame(tick)
  }, [place, reduced, stop])

  /** Leans back, rolls to a hole, settles. A wheel already turning skips the lean. */
  const rollTo = useCallback((target: number) => {
    const from = live.current.position
    const distance = target - from
    const moving = animation.current !== 0
    animate(rollDuration(distance), (t) => from + (moving ? distance * (1 - (1 - t) ** 3) : roll(t, distance)))
  }, [animate])

  const choose = useCallback((target: number) => {
    touched.current = true
    live.current.onHold?.()
    const next = clampIndex(target, live.current.count)
    report(next)
    rollTo(next)
  }, [report, rollTo])

  // The wheel arrives turning, and turns on into the next question's answers.
  const firstSpin = useRef(true)
  useLayoutEffect(() => {
    const target = clampIndex(index, options.length)
    const left = Math.round(live.current.position)
    live.current.reported = target
    live.current.count = options.length
    if (!firstSpin.current) setTurned((previous) => previous + left - target + SPIN_IN * direction)
    firstSpin.current = false
    place(target - (reduced ? 0 : SPIN_IN * direction))
    animate(SPIN_IN_MS, (t) => target - arrive(t, SPIN_IN * direction))
    return stop
    // Only a new question spins the wheel; its answers are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wheelKey])

  // A choice made elsewhere (a date picked, a limit reached) rolls the wheel to it.
  useEffect(() => {
    if (index === live.current.reported) return
    live.current.reported = index
    rollTo(clampIndex(index, options.length))
  }, [index, options.length, rollTo])

  useEffect(() => {
    if (!hint || reduced) return
    const timer = window.setTimeout(() => {
      if (touched.current || animation.current) return
      const from = live.current.position
      const way = from >= live.current.count - 1 ? -1 : 1
      animate(900, (t) => from + way * 0.34 * Math.sin(Math.PI * t) ** 2)
    }, 2200)
    return () => window.clearTimeout(timer)
  }, [hint, reduced, animate])

  const onPunchRef = useRef(onPunch)
  useEffect(() => { onPunchRef.current = onPunch })
  const through = work === 'done' && Math.abs(position - Math.round(position)) < 0.02
  useEffect(() => { if (through) onPunchRef.current?.() }, [through])

  useEffect(() => {
    if (!braced || reduced) return
    const wheel = live.current
    const hole = wheel.reported
    animate(560, (t) => hole - BRACE * Math.sin((t * Math.PI) / 2))
    return () => {
      const from = wheel.position
      // It falls back onto its hole, unless somebody has rolled it elsewhere.
      if (Math.abs(from - hole) < 0.5) animate(110, (t) => from + (hole - from) * t * t)
    }
  }, [braced, reduced, animate])

  const turn = holes ?? frame.holes
  const step = stepOf(turn)
  const { size, line, rim } = useMemo(() => {
    const { width, height, edge, flush, whole } = frame
    const middle = { size: maxSize, line: height / 2 }
    const fitted = () => {
      if (!width || !widest) return middle
      // The longest label still clears the far edge, gap included.
      const largest = Math.min(maxSize, (width - edge - (whole ? 24 : 16)) / (widest + (flush ? 0 : 0.36)))
      if (lead !== undefined) return runningOn(height, lead, largest, pitch, widest, step)
      if (whole && count === 2) return pairedOn(height, largest, pitch, widest, step)
      // However short the screen, the next choice stays in view.
      return { ...middle, size: Math.min(largest, whole ? sizeForWhole(height / 2, pitch, widest, step) : (height * 0.4) / pitch) }
    }
    const fit = fitted()
    // Set flush, the answer starts exactly on the page's margin and the wheel keeps its distance from it.
    return { ...fit, rim: flush ? edge - labelGap(fit.size) : edge }
  }, [frame, widest, maxSize, pitch, step, lead, count])
  const spacing = size * pitch

  // --- pointer ---------------------------------------------------------------
  const drag = useRef<{ id: number; startY: number; from: number; moved: boolean; trail: { y: number; at: number }[] } | null>(null)

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest('.dial-slot')) return
    live.current.onHold?.()
    drag.current = { id: event.pointerId, startY: event.clientY, from: live.current.position, moved: false, trail: [{ y: event.clientY, at: event.timeStamp }] }
    if (touch === 'tap' && event.pointerType !== 'mouse') return
    event.currentTarget.setPointerCapture(event.pointerId)
    stop()
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const grip = drag.current
    if (!grip || grip.id !== event.pointerId) return
    const travelled = event.clientY - grip.startY
    if (!grip.moved && Math.abs(travelled) < 6) return
    if (touch === 'tap' && event.pointerType !== 'mouse') { drag.current = null; return }
    if (!grip.moved) { grip.moved = true; touched.current = true; setGrabbed(true) }
    live.current.onHold?.()
    grip.trail = [...grip.trail.filter((point) => event.timeStamp - point.at < 90), { y: event.clientY, at: event.timeStamp }]
    const next = resist(grip.from - travelled / spacing, live.current.count)
    const before = live.current.reported
    place(next)
    report(Math.round(next))
    if (live.current.reported !== before) tick()
  }
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const grip = drag.current
    drag.current = null
    if (!grip || grip.id !== event.pointerId) return
    setGrabbed(false)
    if (!grip.moved) {
      const rect = event.currentTarget.getBoundingClientRect()
      // How far the tap is from the wheel's edge on the reading line, then from its hub.
      const past = side === 'left' ? event.clientX - rect.left - rim : rect.right - rim - event.clientX
      const tapped = indexAtTap(dialRadius(size, pitch, step) + past, event.clientY - rect.top - line, live.current.position, live.current.count, step)
      choose(tapped ?? live.current.reported)
      return
    }
    const first = grip.trail[0]
    const last = grip.trail[grip.trail.length - 1]
    const seconds = (event.timeStamp - first.at) / 1000
    const velocity = seconds > 0.012 ? -(last.y - first.y) / spacing / seconds : 0
    coast(restingIndex(live.current.position, velocity, live.current.count))
  }

  /** Rolls out a flick, choosing each hole as it passes. */
  const coast = (target: number) => {
    const from = live.current.position
    const distance = target - from
    animate(Math.min(1100, 260 + 70 * Math.abs(distance)), (t) => from + distance * (1 - (1 - t) ** 3), (value) => {
      const before = live.current.reported
      report(Math.round(value))
      if (live.current.reported !== before) tick()
    })
  }

  // --- mouse wheel and trackpad ----------------------------------------------
  const coastRef = useRef(coast)
  useEffect(() => { coastRef.current = coast })
  const spacingRef = useRef(spacing)
  useEffect(() => { spacingRef.current = spacing })
  useEffect(() => {
    const node = box.current
    if (!node || touch === 'tap') return
    let idle = 0
    const onWheel = (event: globalThis.WheelEvent) => {
      event.preventDefault()
      touched.current = true
      live.current.onHold?.()
      stop()
      const next = resist(live.current.position + event.deltaY / (spacingRef.current * 1.4), live.current.count)
      place(next)
      report(Math.round(next))
      window.clearTimeout(idle)
      idle = window.setTimeout(() => coastRef.current(clampIndex(Math.round(live.current.position), live.current.count)), 110)
    }
    node.addEventListener('wheel', onWheel, { passive: false })
    return () => { node.removeEventListener('wheel', onWheel); window.clearTimeout(idle) }
  }, [touch, place, report, stop])

  // --- keyboard ----------------------------------------------------------------
  const typed = useRef({ digits: '', at: 0 })
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || event.metaKey || event.ctrlKey || event.altKey) return
    if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.closest('form')?.requestSubmit(); return }
    const at = live.current.reported
    const moves: Record<string, number> = {
      ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1,
      PageDown: at + 5, PageUp: at - 5, Home: 0, End: count - 1,
    }
    if (event.key in moves) {
      event.preventDefault()
      choose(moves[event.key])
      return
    }
    if (!/^\d$/.test(event.key)) return
    const fresh = event.timeStamp - typed.current.at > 900
    const digits = (fresh ? '' : typed.current.digits) + event.key
    const target = indexTyped(digits, options) ?? indexTyped(event.key, options)
    typed.current = { digits, at: event.timeStamp }
    if (target !== null) choose(target)
  }

  const chosen = clampIndex(index, count)
  return (
    <div
      ref={box}
      {...rest}
      className={`dial is-${side} touch-${touch} ${lead !== undefined ? 'runs-on' : ''} ${grabbed ? 'grabbed' : ''} ${className}`}
      style={{ ['--line' as string]: `${line}px`, ['--label' as string]: `${size}px` }}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={1}
      aria-valuemax={count}
      aria-valuenow={chosen + 1}
      aria-valuetext={spoken ?? options[chosen]}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { const moved = drag.current?.moved; drag.current = null; setGrabbed(false); if (moved) coast(clampIndex(Math.round(live.current.position), live.current.count)) }}
      onKeyDown={onKeyDown}
    >
      {frame.width > 0 && frame.height > 0 && (
        <DialFace width={frame.width} height={frame.height} rim={rim} line={line} band={frame.band} holes={turn} overrun={frame.overrun} widest={frame.whole ? widest : undefined} size={size} pitch={pitch} side={side} labels={options} position={position} turned={turned} work={work} passage={passage}>
          {children}
        </DialFace>
      )}
    </div>
  )
}

/**
 * The largest type for what a wheel can carry: words, only two of them, numbers, or dates in order with room under them
 * for what they pay. On wide screens they come out at much the same wheel, so it doesn't change size between questions.
 */
export function useDialType() {
  return useWide()
    ? { words: { size: 84, pitch: 1.4 }, pair: { size: 84, pitch: 1.25, holes: 40 }, numbers: { size: 120, pitch: 1 }, dates: { size: 76, pitch: 1.8, lead: 44 } }
    : { words: { size: 72, pitch: 1.5 }, pair: { size: 72, pitch: 1.3, holes: 36 }, numbers: { size: 104, pitch: 1.16 }, dates: { size: 64, pitch: 1.95, lead: 18 } }
}

/** A small tick in the hand at each hole, on phones that have one. */
function tick() {
  try { navigator.vibrate?.(4) } catch { /* Not allowed here, and not needed. */ }
}
