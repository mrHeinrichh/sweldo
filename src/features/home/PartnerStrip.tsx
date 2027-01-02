import { Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { ExternalLink } from '../../ui/ExternalLink'
import { useReducedMotion } from '../../ui/hooks'
import { pageScroller } from '../../ui/scroll-progress'
import react from './brands/react.svg'
import riseIn from './brands/rise-in.svg'
import rust from './brands/rust.svg'
import stellarMark from './brands/stellar-mark.svg'
import stellarPh from './brands/stellar-ph.png'
import stellar from './brands/stellar.svg'
import typescript from './brands/typescript.svg'
import vercel from './brands/vercel.svg'
import vite from './brands/vite.svg'
import walletconnect from './brands/walletconnect.svg'

/** Rise In's announcement of the December 2026 Instawards, which lists Sweldo among the projects in their second sprint. */
const ANNOUNCEMENT = 'https://www.risein.com/blog/stellar-instawards-december-2026-22-philippine-projects-approved-for-110k'

/** How fast the strip drifts on its own, in pixels a second. */
const DRIFT = 34
/** How much a scroll of the page pushes it, and the most it can. */
const PUSH = 1.1
const MOST_PUSH = 4

type Partner = {
  /** What it does for Sweldo, read just before its name. */
  role: string
  name: string
  /** A logo that spells the name itself: the file, its width over its height, and how tall it's set on a phone. */
  wordmark?: { src: string; ratio: number; height: number }
  /** A small mark set before the name. */
  mark?: string
}

// Only things that are true of Sweldo today. Stellar's logos are used as published (stellar.org/brand-policy);
// the Stellar Community Fund's logo stays out until its Program Policies say it may be used.
const PARTNERS: Partner[] = [
  { role: 'Built on', name: 'Stellar', wordmark: { src: stellar, ratio: 799.93 / 200, height: 25 } },
  { role: 'Powered by', name: 'XLM', mark: stellarMark },
  { role: 'Grant through', name: 'Stellar Philippines', wordmark: { src: stellarPh, ratio: 1066 / 152, height: 18 } },
  { role: 'With', name: 'Rise In', wordmark: { src: riseIn, ratio: 834 / 275, height: 34 } },
  { role: 'Contract on', name: 'Soroban' },
  { role: 'Contract in', name: 'Rust', mark: rust },
  { role: 'Written in', name: 'TypeScript', mark: typescript },
  { role: 'Made with', name: 'React', mark: react },
  { role: 'Built with', name: 'Vite', mark: vite },
  { role: 'Phone wallets via', name: 'WalletConnect', mark: walletconnect },
  { role: 'Hosted on', name: 'Vercel', mark: vercel },
]

/**
 * Who Sweldo is built with, drifting slowly left the way the overview's live numbers keep moving.
 * A scroll of the page pushes it along; a pointer, the pause button or reduced motion holds it still.
 */
export function PartnerStrip() {
  const still = useReducedMotion()
  const [stopped, setStopped] = useState(false)
  const view = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const copies = useDrift(view, track, still, stopped)
  return (
    <section className="partners">
      <div className="partners-head">
        <p className="partners-grant">
          Sweldo was approved for its second Stellar Instawards grant in December&nbsp;2026.{' '}
          <ExternalLink href={ANNOUNCEMENT} label="Read the announcement" />
        </p>
        {!still && (
          <button type="button" className="partners-pause" aria-pressed={stopped} onClick={() => setStopped((was) => !was)}>
            {stopped ? <Play size={16} aria-hidden /> : <Pause size={16} aria-hidden />}
            <span className="sr-only">Pause the moving logos</span>
          </button>
        )}
      </div>
      <div className="partners-band on-paper">
        <div
          ref={view}
          className={`partners-view ${still ? 'is-still' : ''}`}
          {...(still ? { tabIndex: 0, role: 'region', 'aria-label': 'Who Sweldo is built with' } : {})}
        >
          <div className="partners-track" ref={track}>
            {Array.from({ length: still ? 1 : copies }, (_, copy) => <PartnerList key={copy} copy={copy} />)}
          </div>
        </div>
      </div>
    </section>
  )
}

/** One run of the logos. Only the first is read out; the rest are there to fill the width as it moves. */
function PartnerList({ copy }: { copy: number }) {
  const extra = copy > 0
  return (
    <ul className="partners-list" aria-hidden={extra || undefined} inert={extra} aria-label={extra ? undefined : 'Who Sweldo is built with'}>
      {PARTNERS.map((partner) => (
        <li key={partner.name} className="partner">
          <span className="partner-role">{partner.role}</span>
          {partner.wordmark ? (
            <img
              className="partner-wordmark"
              src={partner.wordmark.src}
              alt={partner.name}
              width={Math.round(partner.wordmark.height * partner.wordmark.ratio)}
              height={partner.wordmark.height}
              style={{ '--h': `${partner.wordmark.height}px` } as CSSProperties}
              draggable={false}
            />
          ) : (
            <span className="partner-name">
              {partner.mark && <img src={partner.mark} alt="" width={20} height={20} draggable={false} />}
              {partner.name}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

/**
 * Keeps the strip drifting left, one run of logos per loop, and returns how many runs fill the width.
 * Scrolling the page speeds it up, or turns it back while scrolling up, then it settles to its own pace.
 */
function useDrift(view: RefObject<HTMLDivElement | null>, track: RefObject<HTMLDivElement | null>, still: boolean, stopped: boolean) {
  const [copies, setCopies] = useState(2)
  const stoppedNow = useRef(stopped)
  const sync = useRef(() => {})
  useEffect(() => {
    stoppedNow.current = stopped
    sync.current()
  }, [stopped])

  useEffect(() => {
    const frame = view.current
    const strip = track.current
    if (still || !frame || !strip) return
    let animation: Animation | null = null
    let width = 0
    let pointed = false
    let seen = true
    let push = 0
    let settling = 0
    const scroller = pageScroller()
    let lastTop = scroller.scrollTop
    let lastAt = performance.now()

    const apply = () => {
      if (!animation) return
      const moving = !stoppedNow.current && !pointed && seen
      if (moving && animation.playState !== 'running') animation.play()
      if (!moving && animation.playState === 'running') animation.pause()
    }
    sync.current = apply

    const measure = () => {
      const first = strip.firstElementChild as HTMLElement | null
      const next = first?.getBoundingClientRect().width ?? 0
      if (!next) return
      setCopies(Math.max(2, Math.ceil(frame.clientWidth / next) + 1))
      if (Math.abs(next - width) < 0.5 && animation) return
      const duration = (next / DRIFT) * 1000
      const done = animation ? Number(animation.currentTime ?? 0) / ((width / DRIFT) * 1000) : 0
      animation?.cancel()
      width = next
      animation = strip.animate(
        [{ transform: 'translate3d(0, 0, 0)' }, { transform: `translate3d(${-width}px, 0, 0)` }],
        { duration, iterations: Infinity },
      )
      // Start far enough in that scrolling up can run it backwards for as long as anyone scrolls.
      animation.currentTime = duration * (1000 + (done % 1))
      apply()
    }

    const rate = (value: number) => {
      if (!animation) return
      if (typeof animation.updatePlaybackRate === 'function') animation.updatePlaybackRate(value)
      else animation.playbackRate = value
    }
    const settle = () => {
      push *= 0.9
      if (Math.abs(push) < 0.02) push = 0
      rate(1 + push)
      settling = push ? requestAnimationFrame(settle) : 0
    }
    const onScroll = () => {
      const now = performance.now()
      const speed = (scroller.scrollTop - lastTop) / Math.max(8, now - lastAt)
      lastTop = scroller.scrollTop
      lastAt = now
      push = Math.max(-MOST_PUSH, Math.min(MOST_PUSH, push * 0.5 + speed * PUSH))
      if (!settling) settling = requestAnimationFrame(settle)
    }
    const hold = () => { pointed = true; apply() }
    const release = () => { pointed = false; apply() }

    const sizes = new ResizeObserver(measure)
    sizes.observe(frame)
    if (strip.firstElementChild) sizes.observe(strip.firstElementChild)
    const sight = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; apply() })
    sight.observe(frame)
    scroller.addEventListener('scroll', onScroll, { passive: true })
    frame.addEventListener('pointerenter', hold)
    frame.addEventListener('pointerleave', release)
    frame.addEventListener('pointercancel', release)
    measure()

    return () => {
      sizes.disconnect()
      sight.disconnect()
      scroller.removeEventListener('scroll', onScroll)
      frame.removeEventListener('pointerenter', hold)
      frame.removeEventListener('pointerleave', release)
      frame.removeEventListener('pointercancel', release)
      cancelAnimationFrame(settling)
      animation?.cancel()
      sync.current = () => {}
    }
  }, [still, view, track])

  return copies
}
