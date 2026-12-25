import type { SaveResult, SharedTest } from './share.ts'

// Screenshots and a recording of the Sweldo page, for the tester's folder in
// Google Drive. Both wait until Google has filed one of the tester's payrolls
// or claims: before that there is no folder, and someone who only looked
// around isn't a tester. They are part of sharing a test, which people agree
// to before they can connect a wallet.

export type EvidenceKind = 'screenshot' | 'recording'
export type Evidence = { kind: EvidenceKind; name: string; data: string }
/**
 * Deliberately without a wallet: a script that doesn't know about evidence
 * refuses it, instead of counting it as a wallet connecting.
 */
export type EvidenceMessage = { testId: string; agreedAt: string; evidence: Evidence }

type Options = {
  test: () => SharedTest | null
  send: (message: EvidenceMessage) => Promise<SaveResult>
  wait?: (milliseconds: number) => Promise<unknown>
}

const RETRY_DELAYS_MS = [5_000, 20_000, 60_000]
/** What a browser holds unsent before it lets the oldest go, so a long session can't grow without end. */
export const MOST_WAITING = 12_000_000

export function createEvidence({ test, send, wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)) }: Options) {
  /** Each item belongs to the test it was made in, and is never sent as anyone else's. */
  let waiting: { testId: string; item: Evidence }[] = []
  let sending: Promise<void> | null = null
  /** Asked for again while a send was under way, so it runs once more after. */
  let more = false

  const current = () => {
    const now = test()
    waiting = waiting.filter((entry) => entry.testId === now?.testId)
    return now
  }

  /** Sends what is waiting, oldest first. Stops at the first that has to wait, so the order holds. */
  async function sendOnce() {
    for (;;) {
      const now = current()
      const next = waiting[0]
      if (!now?.filed || !next) return true
      const result = await send({ testId: now.testId, agreedAt: now.agreedAt, evidence: next.item }).catch((): SaveResult => 'again')
      if (result === 'again') return false
      waiting = waiting.filter((entry) => entry !== next)
    }
  }

  function flush() {
    more = true
    sending ??= (async () => {
      while (more) {
        more = false
        for (let attempt = 0; !(await sendOnce()) && attempt < RETRY_DELAYS_MS.length; attempt += 1) await wait(RETRY_DELAYS_MS[attempt])
      }
    })().catch(() => {}).finally(() => { sending = null })
    return sending
  }

  return {
    /** Adds a screenshot or a part of the recording for the person testing now. */
    add(item: Evidence) {
      const now = current()
      if (!now) return
      waiting.push({ testId: now.testId, item })
      let size = waiting.reduce((sum, entry) => sum + entry.item.data.length, 0)
      while (size > MOST_WAITING && waiting.length > 1) size -= waiting.shift()!.item.data.length
      void flush()
    },
    /** Tries again now: after their first receipt is filed, or when the connection is back. */
    flush,
    waiting: () => { current(); return waiting.map((entry) => entry.item) },
  }
}

// ------------------------------------------------------------------- Names typed into a payroll

/** Dots for something private, never giving away more than its rough length. */
export const dots = (text: string) => '•'.repeat(Math.min(Math.max(text.trim().length, 3), 10))
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Finds the names typed into a payroll, and their first names, longest first. Null when there are none. */
export function namesPattern(names: string[]): RegExp | null {
  const words = [...new Set(names.flatMap((name) => [name.trim(), name.trim().split(/\s+/)[0]]).filter((word) => word.length >= 2))]
  return words.length ? new RegExp(words.sort((a, b) => b.length - a.length).map(escape).join('|'), 'g') : null
}

/**
 * Nobody else's business: anything inside something private, and whatever is in a wallet field without being the start of
 * an address. That can be a secret key, pasted there by mistake.
 */
export const isPrivate = (text: string, element: Element | null) =>
  !!element?.closest('[data-private]') || (!!element?.closest('[data-address]') && !/^(G[A-Z2-7]{0,55})?$/i.test(text.trim()))

/** What the recorder keeps of a field. Without `maskAllInputs` it asks about password fields only, and keeps the rest as typed. */
export const hideTyped = {
  maskAllInputs: true,
  maskInputFn: (text: string, element: Element) => (text && isPrivate(text, element) ? dots(text) : text),
}

/** Text as it may be kept: all of it hidden inside something private, typed names hidden everywhere else. */
export function hideText(text: string, names: RegExp | null, whole: boolean) {
  if (whole) return text.trim() ? dots(text) : text
  return names ? text.replace(names, dots) : text
}
