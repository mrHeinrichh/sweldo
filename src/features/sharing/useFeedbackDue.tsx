import { useLayoutEffect, useState, type ReactNode } from 'react'
import { navigate } from '../../app/router'
import { testSharing, useSharedTest } from '../../state/sharing'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { unbroken } from '../../ui/format'
import { useTour } from '../tour/tour'
import type { PictureName } from '../../ui/Picture'
import { FEEDBACK_PATH, lastDone, waitsForFeedback } from './steps'

/**
 * Saying how it went is part of the test, so nobody can skip it. From someone's first payroll or claim until they have
 * answered, this is the only thing to do next, and it looks like the next step of what they were doing: what to do, and
 * the same button every step has. `about` says it on a page of its own, where nothing else tells what the questions are
 * about. `null` when nothing is due. Disconnecting ends the test, and this with it.
 */
export function useFeedbackDue(): { help: string; about: string; picture: PictureName; button: ReactNode } | null {
  const test = useSharedTest()
  const { session } = useWallet()
  const did = test?.answeredAt === null ? lastDone(test.receipts) : null
  if (!testSharing.required || !session || !did) return null
  return {
    help: `${unbroken('One more step:')} ${unbroken('4 quick questions.')}`,
    about: `Answer 4 quick questions about your last ${did}.`,
    picture: 'talk',
    button: <Button label="Next" large onClick={() => navigate(FEEDBACK_PATH)} />,
  }
}

/** True from someone's first question until they have said how it went: the last step of what they're doing. */
export function useFeedbackAhead() {
  const test = useSharedTest()
  return testSharing.required && (test?.answeredAt ?? null) === null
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
