import { useEffect, useState, type CSSProperties } from 'react'
import { Check, Pause, Play } from 'lucide-react'
import { useReducedMotion } from '../../ui/hooks'
import type { Shot } from './shots'
import { VarialScreen } from './VarialScreens'
import './guide.css'

/** Time to find the thing, see it tapped, and look at the line about it. */
const SHOT_MS = 3000
/** Before it starts over, what it looks like when it's done stays up longer. */
const LAST_MS = 4200

/**
 * Shows how something is done in another app: one tap to a picture, the finger doing it, and all the taps written out
 * underneath, the one that's showing in front. It plays by itself, over and over. Tapping a line shows that one and stays
 * there, for whoever is doing it along with the picture.
 */
export function Guide({ shots, device = 'phone', label }: { shots: Shot[]; device?: 'phone' | 'window'; label: string }) {
  const still = useReducedMotion()
  const [at, setAt] = useState(0)
  const [held, setHeld] = useState(false)
  const paused = still || held
  useEffect(() => {
    if (paused) return
    const timer = window.setTimeout(() => setAt((now) => (now + 1) % shots.length), at === shots.length - 1 ? LAST_MS : SHOT_MS)
    return () => window.clearTimeout(timer)
  }, [at, paused, shots.length])
  const shot = shots[at]
  return (
    <div className="guide" role="group" aria-label={label}>
      <div className={`guide-picture on-paper is-${device}`} style={{ ['--y' as string]: `${shot.y ?? 0}px` } as CSSProperties}>
        <div className="guide-device" aria-hidden><VarialScreen screen={shot.screen} tap={shot.tap} device={device} /></div>
        {!still && (
          <button type="button" className="guide-hold" aria-label={held ? 'Play the pictures' : 'Pause the pictures'} title={held ? 'Play' : 'Pause'} onClick={() => setHeld(!held)}>
            {held ? <Play /> : <Pause />}
          </button>
        )}
      </div>
      <ol className="guide-steps">
        {shots.map((step, index) => (
          <li key={index}>
            <button type="button" className={index === at ? 'is-now' : index < at ? 'is-done' : ''} aria-current={index === at ? 'step' : undefined} onClick={() => { setAt(index); setHeld(true) }}>
              <span className="guide-number">{index < at ? <Check /> : index + 1}</span>
              <span>{step.say}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}
