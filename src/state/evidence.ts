import { useEffect } from 'react'
import { createEvidence, dots, hideText, hideTyped, isPrivate, namesPattern, type EvidenceMessage } from '../lib/sharing/evidence'
import type { SaveResult } from '../lib/sharing/share'
import { testSharing } from './sharing'

// Screenshots and a recording of the Sweldo page while someone shares their
// test. Only this page is captured, never other tabs, apps or the wallet's own
// window, so no browser permission is involved. Names typed into a payroll are
// hidden in both, as the sharing guide promises.

const saveUrl = import.meta.env.VITE_TEST_SAVE_URL?.trim() ?? ''

async function send(message: EvidenceMessage): Promise<SaveResult> {
  // Plain text, like the rest of the test, so the browser makes no permission check first.
  const response = await fetch(saveUrl, { method: 'POST', body: JSON.stringify(message), signal: AbortSignal.timeout(60_000) })
  const { result } = await response.json() as { result?: SaveResult }
  return result === 'saved' || result === 'refused' ? result : 'again'
}

export const evidence = createEvidence({ test: testSharing.state, send })

// ------------------------------------------------------------------- Private words

let privateNames: RegExp | null = null

/** Names typed into the payroll. Wherever they appear on the page, both captures show dots. */
export function keepPrivate(names: string[]) {
  privateNames = namesPattern(names)
}

/** Text as it may be kept: all of it hidden inside `[data-private]`, typed names hidden everywhere else. */
const hidden = (text: string, element: Element | null) => hideText(text, privateNames, isPrivate(text, element))

// ------------------------------------------------------------------- The recording

/** A part is sent at least this often, and after every payroll or claim. */
const PART_MS = 60_000
/** A part never grows past this, and no page load records more than the most. */
const PART_SIZE = 1_500_000
const MOST_RECORDED = 8_000_000

let recording: { testId: string; stop: () => void; cut: () => void } | null = null
const stamp = (date: Date) => date.toISOString().slice(0, 19).replace('T', ' ').replaceAll(':', '.')

async function record(testId: string) {
  const [{ record: start }, { pack }] = await Promise.all([import('rrweb'), import('@rrweb/packer')])
  // Here before the first picture is taken, in case a new version of Sweldo replaces the files until then.
  void import('modern-screenshot').catch(() => {})
  // Agreeing or starting over may have happened while the code loaded.
  if (testSharing.state()?.testId !== testId || recording?.testId !== testId) return
  const started = stamp(new Date())
  let events: string[] = [], size = 0, total = 0, part = 0
  let stop: (() => void) | undefined
  const cut = () => {
    if (!events.length) return
    part += 1
    evidence.add({ kind: 'recording', name: `Session ${started} part ${String(part).padStart(3, '0')}.json`, data: JSON.stringify(events) })
    events = []
    size = 0
  }
  stop = start({
    emit(event) {
      const packed = event as unknown as string
      events.push(packed)
      size += packed.length
      total += packed.length
      if (size > PART_SIZE) cut()
      if (total > MOST_RECORDED) halt()
    },
    // Compressed, then written in plain letters and digits, so no step on the way can change a byte of it.
    packFn: (event) => btoa(pack(event)),
    maskTextSelector: '*',
    maskTextFn: (text, element) => hidden(text, element),
    ...hideTyped,
    sampling: { mousemove: 100, scroll: 200, input: 'last', media: 800 },
    recordCanvas: false,
    collectFonts: false,
    slimDOMOptions: 'all',
  })
  const timer = window.setInterval(cut, PART_MS)
  const away = () => { if (document.visibilityState === 'hidden') { cut(); void evidence.flush() } }
  document.addEventListener('visibilitychange', away)
  function halt() {
    stop?.()
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', away)
    cut()
  }
  if (recording?.testId === testId) recording = { testId, stop: halt, cut }
}

/** Starts or stops the recording with the test, and sends what waited once the tester has a folder. */
function follow() {
  const test = testSharing.required ? testSharing.state() : null
  if (recording && recording.testId !== test?.testId) {
    recording.stop()
    recording = null
  }
  if (test && !recording) {
    recording = { testId: test.testId, stop: () => {}, cut: () => {} }
    void record(test.testId).catch(() => { recording = null })
  }
  if (test?.filed) void evidence.flush()
}

if (saveUrl && typeof window !== 'undefined') {
  testSharing.subscribe(follow)
  window.addEventListener('online', () => { void evidence.flush() })
  follow()
}

/** Ends the current part, so what just happened goes out without waiting for the next minute. */
export const cutRecording = () => recording?.cut()

// ------------------------------------------------------------------- Screenshots

const taken = new Set<string>()

/** A picture of the page as the tester sees it now, with typed names hidden. */
async function screenshot(name: string) {
  const target = document.querySelector<HTMLElement>('.shell') ?? document.body
  const { domToJpeg } = await import('modern-screenshot')
  const url = await domToJpeg(target, {
    quality: 0.8,
    scale: Math.min(2, window.devicePixelRatio || 1),
    backgroundColor: getComputedStyle(document.body).backgroundColor,
    filter: (node) => !(node instanceof HTMLElement && node.classList.contains('sw-toast-host')),
    onCreateForeignObjectSvg: (svg) => {
      const walker = document.createTreeWalker(svg, NodeFilter.SHOW_TEXT)
      for (let text = walker.nextNode(); text; text = walker.nextNode()) text.textContent = hidden(text.textContent ?? '', text.parentElement)
      svg.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea').forEach((field) => {
        if (!field.value || !isPrivate(field.value, field)) return
        field.setAttribute('value', dots(field.value))
        field.value = dots(field.value)
      })
    },
  })
  evidence.add({ kind: 'screenshot', name: `${stamp(new Date())} ${name}.jpg`, data: url.slice(url.indexOf(',') + 1) })
}

/**
 * Takes one screenshot when `key` first appears, once the screen has settled.
 * Nothing happens unless this person is sharing their test.
 */
export function useEvidenceShot(name: string, key: string | null | undefined, settleMs = 1100) {
  useEffect(() => {
    if (!key || !saveUrl || !testSharing.state() || taken.has(`${name}:${key}`)) return
    const timer = window.setTimeout(() => {
      if (!testSharing.state()) return
      taken.add(`${name}:${key}`)
      cutRecording()
      void screenshot(name).catch(() => taken.delete(`${name}:${key}`))
    }, settleMs)
    return () => window.clearTimeout(timer)
  }, [name, key, settleMs])
}
