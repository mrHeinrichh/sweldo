import { useEffect, useState } from 'react'
import { ANSWER_MS, closingFor, LEDGER_MS, newestClose, trustedClose } from '../lib/ledger-clock'

/** Looked at again this often, in case Stellar ever drifts. */
const AGAIN_MS = 15_000

/** One payment on its way: when it was sent, when its ledger closes and when Stellar should answer. */
export type Passage = { from: number; closesAt: number; to: number }

/**
 * Follows a payment through the ledger that carries it. Starts looking at the
 * clock while `watching`, so it's known by the time something is `sent`. Null
 * until then, and whenever the clock can't be trusted.
 */
export function usePassage(watching: boolean, sent: boolean): Passage | null {
  const [closedAt, setClosedAt] = useState<number | null>(null)
  useEffect(() => {
    if (!watching) return
    let live = true
    const look = async () => {
      try {
        const closedAt = await newestClose()
        if (live) setClosedAt(trustedClose(closedAt, Date.now()))
      } catch { /* No clock, then. The ring just turns. */ }
    }
    void look()
    const timer = window.setInterval(look, AGAIN_MS)
    return () => { live = false; window.clearInterval(timer) }
  }, [watching])

  const [sentAt, setSentAt] = useState<number | null>(null)
  const [missed, setMissed] = useState(0)
  useEffect(() => { setSentAt(sent ? Date.now() : null); setMissed(0) }, [sent])

  const closesAt = sentAt === null || closedAt === null ? null : closingFor(sentAt, closedAt, missed)
  // No answer well after its ledger closed: it must have gone into a later one.
  useEffect(() => {
    if (closesAt === null) return
    const timer = window.setTimeout(() => setMissed((count) => count + 1), Math.max(0, closesAt + ANSWER_MS * 2 - Date.now()))
    return () => window.clearTimeout(timer)
  }, [closesAt])

  if (sentAt === null || closesAt === null) return null
  const to = closesAt + ANSWER_MS
  return { from: missed ? to - LEDGER_MS : sentAt, closesAt, to }
}
