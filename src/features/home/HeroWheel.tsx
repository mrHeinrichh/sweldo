import { useEffect, useRef, useState } from 'react'
import { LockKeyhole } from 'lucide-react'
import { Dial } from '../../ui/Dial'
import { countdownLabel, formatShortDate } from '../../ui/format'
import { useNow, useWide } from '../../ui/hooks'
import { ClaimedStamp } from '../../ui/Paper'

/** The payday that's ready when the page opens. */
const READY = 2

/**
 * Twice a month, on the 15th and the last day, as payrolls commonly run in the
 * Philippines. Two already claimed, the latest one ready, the next ones ahead.
 */
function samplePaydays(now: Date) {
  const days: Date[] = []
  for (let month = -3; month <= 3; month += 1) {
    days.push(new Date(now.getFullYear(), now.getMonth() + month, 15, 9), new Date(now.getFullYear(), now.getMonth() + month + 1, 0, 9))
  }
  const latest = days.filter((day) => day <= now).length - 1
  return days.slice(latest - READY, latest + 5)
}

/**
 * The hero is the product: a worker's paydays on the wheel, one of them ready.
 * Claim it and the stamp lands, then the wheel rolls to the next one, already
 * counting down.
 */
export function HeroWheel({ assetLabel }: { assetLabel: string }) {
  const wide = useWide()
  const now = useNow()
  const [paydays] = useState(() => samplePaydays(new Date()))
  const [index, setIndex] = useState(READY)
  const [claimed, setClaimed] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const claim = () => {
    setClaimed(true)
    // Rolls on by itself, unless someone has already turned it elsewhere.
    timer.current = window.setTimeout(() => setIndex((at) => (at === READY ? READY + 1 : at)), 1500)
  }
  const again = () => {
    window.clearTimeout(timer.current)
    setClaimed(false)
    setIndex(READY)
  }

  const status = index < READY || (index === READY && claimed) ? 'claimed' : index === READY ? 'ready' : 'locked'
  const left = paydays[index].getTime() - now.getTime()
  return (
    <>
      <div className="hero-wheel">
        <Dial
          label="Ana’s paydays, a sample"
          options={paydays.map(formatShortDate)}
          index={index}
          onChange={setIndex}
          spoken={`${formatShortDate(paydays[index])}, 300 ${assetLabel}, ${status === 'ready' ? 'ready to claim' : status}`}
          side={wide ? 'right' : 'left'}
          size={wide ? 112 : 60}
          pitch={wide ? 1.72 : 1.95}
          touch="tap"
        >
          <span key={`${index}${status}`} className={`hero-mark is-${status}`}>
            {status === 'ready' && <button type="button" className="hero-claim" onClick={claim}>Claim 300 {assetLabel}</button>}
            {status === 'claimed' && <ClaimedStamp animate={index === READY} />}
            {status === 'locked' && <><LockKeyhole size={16} />300 {assetLabel} in {countdownLabel(left)}</>}
          </span>
        </Dial>
      </div>
      <p className="hero-caption">
        {claimed
          ? <>One tap, and it’s hers. The next one is already on its way. <button type="button" className="text-button" onClick={again}>Start over</button></>
          : 'The wheel shows a sample: Ana’s paydays. Claim the one that’s ready.'}
      </p>
    </>
  )
}
