import { useEffect, useRef, useState } from 'react'
import playerStyles from 'rrweb-player/dist/style.css?url'
import { ActivityProgress } from '../../ui/ActivityProgress'
import '../../ui/question.css'
import './sharing.css'

const saveUrl = import.meta.env.VITE_TEST_SAVE_URL?.trim() ?? ''

type Meta = { type: number; data?: { width?: number; height?: number } }

/**
 * Plays back a tester's time in Sweldo, from the recording in their folder.
 * It is the page they saw, replayed: names they typed into a payroll are dots.
 */
export function ReplayPage({ id }: { id: string }) {
  const stage = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'loading' | 'missing' | 'playing'>('loading')

  // The player's own styles, on this page only.
  useEffect(() => {
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: playerStyles })
    document.head.append(link)
    return () => link.remove()
  }, [])

  useEffect(() => {
    let player: { $destroy?: () => void; pause?: () => void } | null = null
    let live = true
    const load = async () => {
      if (!saveUrl) throw new Error('This version of Sweldo keeps no recordings.')
      const [{ default: Player }, { unpack }, response] = await Promise.all([
        import('rrweb-player'),
        import('@rrweb/packer'),
        fetch(`${saveUrl}?recording=${encodeURIComponent(id)}`),
      ])
      const { result, parts } = await response.json() as { result?: string; parts?: string[] }
      if (result !== 'saved' || !parts?.length) throw new Error('No recording here.')
      const events = parts.flatMap((part) => JSON.parse(part) as string[])
      const unpackFn = (event: string) => unpack(atob(event))
      if (!live || !stage.current) return
      // Fitted to the screen it was recorded on: a phone stays tall, a desktop wide.
      const meta = events.map((event) => unpackFn(event) as unknown as Meta).find((event) => event.type === 4)?.data
      const ratio = meta?.width && meta.height ? meta.height / meta.width : 0.625
      // The whole player fits below the words, controls included, however tall the screen it was recorded on.
      // A phone's tall screen is shown scaled inside a player wide enough for its controls.
      const room = stage.current.clientWidth
      const below = Math.max(360, window.innerHeight - stage.current.getBoundingClientRect().top - 110)
      const width = Math.round(Math.min(room, Math.max(420, below / ratio)))
      const height = Math.round(Math.min(below, width * ratio))
      player = new Player({
        target: stage.current,
        props: { events: events as never, unpackFn: unpackFn as never, width, height, autoPlay: true, skipInactive: true, showController: true },
      }) as unknown as typeof player
      setState('playing')
    }
    load().catch(() => { if (live) setState('missing') })
    const box = stage.current
    return () => {
      live = false
      player?.pause?.()
      player?.$destroy?.()
      box?.replaceChildren()
    }
  }, [id])

  return (
    <div className="replay sw-content">
      <h1 className="question-title replay-title">{state === 'missing' ? 'This recording isn’t here.' : 'A tester’s session.'}</h1>
      <p className="question-help">
        {state === 'missing'
          ? 'The link may be incomplete, or the recording was removed from the tester’s folder.'
          : 'What they saw and did in Sweldo on Stellar Testnet, replayed. Names they typed into a payroll show as dots.'}
      </p>
      {state === 'loading' && <ActivityProgress title="Loading the recording" steps={['Load the recording']} current={0} detail="From the tester’s folder in Google Drive." />}
      <div ref={stage} className="replay-stage on-paper" />
    </div>
  )
}
