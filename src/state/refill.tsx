import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { HELPING, refillOffer } from '../lib/refill'
import { server } from '../lib/stellar'
import { useAccount } from './account'
import { TEST_ASSET } from './config'
import { useWallet } from './wallet'

/** What somebody came for: to look at their wallet, or to get this much (in stroops) of the test asset right away. */
type Asked = { get: bigint | null }

type RefillContextValue = {
  /** False once Stellar's test market has said that it has none of the test asset to give. */
  gives: boolean
  asked: Asked | null
  /** Shows what test money the wallet has, with more of it a tap away. */
  openRefill: () => void
  /** Goes straight to the wallet for the test asset, for at least as much as is missing. */
  getAsset: (missing: bigint) => void
  closeRefill: () => void
}

const nothing = () => {}
const RefillContext = createContext<RefillContextValue>({ gives: false, asked: null, openRefill: nothing, getAsset: nothing, closeRefill: nothing })

export function RefillProvider({ children }: { children: ReactNode }) {
  const { session } = useWallet()
  const { asset, checkedAt } = useAccount()
  const address = session?.onTestnet ? session.address : null
  const [state, setState] = useState<{ asked: Asked; address: string } | null>(null)
  const [answer, setAnswer] = useState<boolean | null>(null)
  // It was asked for one wallet, and goes with it.
  const asked = state && state.address === address ? state.asked : null

  const wanted = TEST_ASSET !== null && (asked !== null || !asset.isNative())
  useEffect(() => {
    // A yes stands. After a no, or no answer, it's asked again whenever the wallet has been looked at.
    if (!wanted || answer) return
    let current = true
    refillOffer(server, TEST_ASSET!, HELPING).then((offer) => { if (current) setAnswer(offer !== null) }, nothing)
    return () => { current = false }
  }, [wanted, answer, checkedAt])

  const openRefill = useCallback(() => { if (address) setState({ address, asked: { get: null } }) }, [address])
  const getAsset = useCallback((missing: bigint) => { if (address) setState({ address, asked: { get: missing } }) }, [address])
  const closeRefill = useCallback(() => setState(null), [])
  const gives = TEST_ASSET !== null && answer !== false
  const value = useMemo(() => ({ gives, asked, openRefill, getAsset, closeRefill }), [gives, asked, openRefill, getAsset, closeRefill])
  return <RefillContext.Provider value={value}>{children}</RefillContext.Provider>
}

export const useRefill = () => useContext(RefillContext)
