import type { ReactNode } from 'react'
import { useNow } from './hooks'
import type { Passage } from './ledger-clock'

/** Whole seconds until `at`, each one rolling into place. Says `after` once it has passed. */
function Countdown({ at, say, after }: { at: number; say: string; after: ReactNode }) {
  const left = Math.ceil((at - useNow(200).getTime()) / 1000)
  // A payment that just missed a ledger has a little over five seconds to wait for the next.
  const seconds = Math.min(5, left)
  return <span className="countdown">{seconds > 0 ? <>{say} <span key={seconds} className="countdown-count">{seconds}</span> {seconds === 1 ? 'second' : 'seconds'}.</> : after}</span>
}

/** "Done in 3 seconds." Says nothing while the ledger's clock isn't known. */
export function LedgerCloses({ passage, say = 'Done in', after = 'Almost done.' }: { passage: Passage | null; say?: string; after?: string }) {
  return passage && <Countdown at={passage.closesAt} say={say} after={after} />
}
