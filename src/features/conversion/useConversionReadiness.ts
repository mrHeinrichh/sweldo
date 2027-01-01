import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ConversionPair, ConversionQuote } from '../../lib/claim-convert'
import { allAnswered, conversionReadiness, readConversion, type ConversionFacts, type ConversionReadiness } from '../../lib/conversion-readiness'
import { server } from '../../lib/stellar'
import { quietAccount } from '../../lib/wallets'
import { isOnTestnet } from '../../lib/wallets/signing'
import { unlockTimeFor, type Payout } from '../../state/payouts'
import { useWallet } from '../../state/wallet'
import { useNow } from '../../ui/hooks'

/** Coming back to the page looks again, but not at every click between windows. */
const LOOK_AGAIN_MS = 5000

export type Look = {
  /** As it stands this second. */
  readiness: ConversionReadiness
  /** What is in front of people: the same, or what the look before came to for as long as this one is under way. */
  shown: ConversionReadiness
  /** What that look would have paid, also once its rate has run out. */
  quote: ConversionQuote | null
  /** Which look this is. */
  count: number
}

/**
 * Looks at everything a conversion depends on, when it opens and whenever `again` is called. It also looks by itself once
 * the wallet is back on Testnet, when somebody returns to a page that had something in the way, and as soon as whatever
 * kept the page `busy` is over: test money that came, or a try that didn't go through.
 */
export function useConversionReadiness({ address, payout, pair, busy }: { address: string; payout: Payout; pair: ConversionPair; busy: boolean }): Look & { again: () => void } {
  const { session, leftTestnet } = useWallet()
  const { balanceId, amount } = payout
  const now = useNow().getTime()
  const [look, setLook] = useState<{ count: number; facts: ConversionFacts; before: ConversionFacts | null }>({ count: 1, facts: {}, before: null })
  const { count, facts, before } = look
  const readiness = conversionReadiness(facts, { address, amount, pair, now })
  const inFront = readiness.state === 'checking' && before ? before : facts
  const shown = inFront === facts ? readiness : conversionReadiness(inFront, { address, amount, pair, now })
  // The rate it was read at doesn't change with the clock, only whether it still holds.
  const { quote } = conversionReadiness(inFront, { address, amount, pair, now: 0 })

  const again = useCallback(() => setLook((was) => ({ count: was.count + 1, facts: {}, before: allAnswered(was.facts) ? was.facts : was.before })), [setLook])

  const connected = useRef(session)
  useEffect(() => { connected.current = session })
  const lookedAt = useRef(0)
  const opensAt = unlockTimeFor(payout, address)?.getTime() ?? null
  useEffect(() => {
    lookedAt.current = Date.now()
    return readConversion(server, {
      address, balanceId, amount, opensAt, pair,
      wallet: async () => {
        // What a wallet that can't be looked into said when it connected is all there is until it signs.
        const account = await quietAccount() ?? connected.current
        if (!account) throw new Error('No wallet is connected.')
        if (!isOnTestnet(account)) leftTestnet(account.network)
        return account
      },
    }, (facts) => setLook((was) => ({ ...was, facts })))
  }, [count, address, balanceId, amount, opensAt, pair, leftTestnet])

  const onTestnet = session?.onTestnet ?? false
  const was = useRef({ onTestnet, busy })
  // Before anything is drawn, so that nobody is shown what no longer holds.
  useLayoutEffect(() => {
    const { onTestnet: wasOnTestnet, busy: wasBusy } = was.current
    was.current = { onTestnet, busy }
    if ((onTestnet && !wasOnTestnet) || (wasBusy && !busy)) again()
  }, [onTestnet, busy, again])

  // A rate that has run out is renewed when they ask for it. Everything else may have been put right meanwhile.
  const stuck = !busy && readiness.state === 'attention' && Object.values(readiness.checks).some((check) => check.state === 'attention' && check.why.is !== 'expired')
  useEffect(() => {
    if (!stuck) return
    const back = () => { if (!document.hidden && Date.now() - lookedAt.current > LOOK_AGAIN_MS) again() }
    window.addEventListener('focus', back)
    // Phones coming back from the wallet app only say this.
    document.addEventListener('visibilitychange', back)
    return () => {
      window.removeEventListener('focus', back)
      document.removeEventListener('visibilitychange', back)
    }
  }, [stuck, again])

  return { readiness, shown, quote, count, again }
}
