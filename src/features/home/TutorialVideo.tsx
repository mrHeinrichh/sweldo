import { Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PunchSlot } from '../../ui/Paper'
import { Segmented } from '../../ui/Segmented'

type Cut = 'desktop' | 'phone'

/**
 * The two cuts of the one-minute tutorial share one timeline, narration and set of steps
 * (showreel/film-tutorial/plan.mjs), so a viewer can switch cuts without losing their place.
 */
const STEPS = [
  { at: 3, title: 'Connect your wallet' },
  { at: 11.9, title: 'Say who you’re paying' },
  { at: 20.95, title: 'Turn the wheel' },
  { at: 26.55, title: 'Lock it with one signature' },
  { at: 40, title: 'Claim it on payday' },
]
const VIDEO: Record<Cut, { src: string; poster: string; label: string }> = {
  desktop: { src: '/tutorial/sweldo-tutorial-desktop.mp4', poster: '/tutorial/sweldo-tutorial-desktop.jpg', label: 'On a computer' },
  phone: { src: '/tutorial/sweldo-tutorial-phone.mp4', poster: '/tutorial/sweldo-tutorial-phone.jpg', label: 'On a phone' },
}
const CAPTIONS = '/tutorial/sweldo-tutorial.vtt'

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
const firstCut = (): Cut => (typeof window !== 'undefined' && window.matchMedia('(max-width: 767px), (pointer: coarse)').matches ? 'phone' : 'desktop')

/** The whole flow, start to finish, on the device the visitor is using; the steps beside it follow along. */
export function TutorialVideo() {
  const [cut, setCut] = useState<Cut>(firstCut)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [started, setStarted] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  // Where to pick up after switching cuts: the same moment, playing if it was.
  const resume = useRef<{ at: number; play: boolean } | null>(null)

  const here = STEPS.findLastIndex((step) => time >= step.at)

  const play = (at?: number) => {
    const node = video.current
    if (!node) return
    if (at !== undefined) node.currentTime = at
    setStarted(true)
    void node.play().catch(() => { /* The browser wants a tap on the video itself; its own controls are there. */ })
  }

  const switchCut = (next: Cut) => {
    if (next === cut) return
    const node = video.current
    resume.current = node ? { at: node.currentTime, play: !node.paused } : null
    setCut(next)
  }

  useEffect(() => {
    const node = video.current
    if (!node) return
    const onTime = () => setTime(node.currentTime)
    const onPlay = () => { setPlaying(true); setStarted(true) }
    const onPause = () => setPlaying(false)
    const onReady = () => {
      const pick = resume.current
      resume.current = null
      if (!pick) return
      node.currentTime = pick.at
      if (pick.play) void node.play().catch(() => {})
    }
    node.addEventListener('timeupdate', onTime)
    node.addEventListener('play', onPlay)
    node.addEventListener('pause', onPause)
    node.addEventListener('loadedmetadata', onReady)
    return () => {
      node.removeEventListener('timeupdate', onTime)
      node.removeEventListener('play', onPlay)
      node.removeEventListener('pause', onPause)
      node.removeEventListener('loadedmetadata', onReady)
    }
  }, [cut])

  return (
    <div className={`tutorial is-${cut} ${playing ? 'is-playing' : ''}`}>
      <Segmented
        label="Show the tutorial"
        options={(Object.keys(VIDEO) as Cut[]).map((value) => ({ value, label: VIDEO[value].label }))}
        value={cut}
        onChange={switchCut}
      />
      <div className="tutorial-stage">
        <div className="tutorial-screen">
          <video
            key={cut}
            ref={video}
            className="tutorial-video"
            src={VIDEO[cut].src}
            poster={VIDEO[cut].poster}
            preload="metadata"
            controls={started}
            playsInline
            aria-label={`How to use Sweldo, ${VIDEO[cut].label.toLowerCase()}`}
          >
            <track kind="captions" src={CAPTIONS} srcLang="en" label="English" />
          </video>
          {!started && (
            <button type="button" className="tutorial-play" onClick={() => play()}>
              <span className="tutorial-play-disc" aria-hidden><Play size={26} fill="currentColor" /></span>
              <span className="tutorial-play-label">Play, 1 minute</span>
            </button>
          )}
        </div>
        <ol className="tutorial-steps" aria-label="Steps in the video">
          {STEPS.map((step, index) => {
            const state = index < here ? 'punched' : index === here && started ? 'working' : 'locked'
            return (
              <li key={step.title} className={`tutorial-step ${state === 'punched' ? 'is-done' : ''} ${state === 'working' ? 'is-here' : ''}`}>
                <button type="button" onClick={() => play(step.at)} aria-label={`Play from step ${index + 1}, ${step.title}, at ${clock(step.at)}`}>
                  <PunchSlot state={state} />
                  <span className="tutorial-step-number">Step {index + 1}</span>
                  <span className="tutorial-step-title">{step.title}</span>
                  <span className="tutorial-step-time">{clock(step.at)}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}
