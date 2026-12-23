import { useLayoutEffect, useState, type ReactNode } from 'react'
import { navigate } from '../../app/router'
import { testSharing, useSharedTest } from '../../state/sharing'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { useTour } from '../tour/tour'
import { FEEDBACK_PATH, lastDone, waitsForFeedback } from './steps'

/**
 * Saying how it went is part of the test, so nobody can skip it. From someone's first payroll or claim until they have
 * answered, this is the only thing to do next: the line to say above the button, and the button. `null` when nothing is
 * due. Disconnecting ends the test, and this with it.
 */
export function useFeedbackDue(): { detail: string; button: ReactNode } | null {
  const test = useSharedTest()
  const { session } = useWallet()
  const did = test?.answeredAt === null ? lastDone(test.receipts) : null
  if (!testSharing.required || !session || !did) return null
  return {
    detail: `Four quick answers about your last ${did} come first.`,
    button: <Button label="Tell us how it went" large onClick={() => navigate(FEEDBACK_PATH)} />,
  }
}

/** Opens the questions in place of any other page while the answers are due. True when `path` has to wait for them. */
export function useFeedbackFirst(path: string) {
  const test = useSharedTest()
  // The guide walks through every page. It isn't a way around the questions: they are back with the next page someone opens.
  const { isOpen: guided } = useTour()
  const due = useFeedbackDue() !== null && !guided
  // The page someone is on when the answers become due stays until they leave it, with the receipt they are reading.
  const [last, setLast] = useState<string | null>(null)
  const stays = !due || last === path ? path : null
  if (stays !== last) setLast(stays)
  const first = due && stays === null && waitsForFeedback(path, test?.receipts ?? [])
  useLayoutEffect(() => { if (first) navigate(FEEDBACK_PATH, { replace: true }) }, [first, path])
  return first
}
