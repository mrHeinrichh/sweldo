import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import * as wallets from '../lib/wallets'
import type { WalletKind, Ways } from '../lib/wallets'
import { getXlmBalance } from '../lib/stellar'
import { activityLog } from './activity'
import { formatAmount } from './amount'
import { friendlyError, isNotFound, wasDeclined } from './errors'
import { testSharing } from './sharing'
import { useToast } from './toast'
import { Networks } from '@stellar/stellar-sdk'
import { pendingWallet } from '../lib/wallets/pending'
import type { NoticeData } from '../ui/Notice'

// Wallet session and the optional mobile pairing request.

export type WalletStatus = 'initial' | 'restoring' | 'disconnected' | 'connecting' | 'connected'
export type WalletSession = {
  address: string
  network: string
  kind: WalletKind
  onTestnet: boolean
  /** It was on Testnet, and somebody switched it since. Coming back isn't connecting again. */
  left?: true
}

type WalletContextValue = {
  status: WalletStatus
  session: WalletSession | null
  connectingKind: WalletKind | null
  /** How the Varial app can answer, while it's waited for. */
  ways: Ways | null
  /** The phone that can be asked to connect without scanning anything. */
  phone: { address: string } | null
  /** Why the last try didn't connect. It stays in the sheet, for whoever is still on the way back from their wallet. */
  problem: NoticeData | null
  /** Testnet has never heard of this wallet, so it's empty and can't sign for anything yet. */
  isNew: boolean
  /** Connected and on Testnet, and being looked into: what it holds decides what comes next. */
  looking: boolean
  /** For whoever last looked `address` up on the ledger. */
  setNew: (address: string, isNew: boolean) => void
  isBusy: boolean
  sheetOpen: boolean
  /** The sheet stayed open after a new wallet connected, to offer it free test money. */
  offersMoney: boolean
  openSheet: () => void
  closeSheet: () => void
  connect: (kind: WalletKind) => void
  /** Reads the network of a wallet that was on another one again, and says whether it's on Testnet now. */
  recheck: () => Promise<boolean>
  /** For whoever looked and found the wallet on another network than it connected on. Everything waits for Testnet from here on. */
  leftTestnet: (network: string) => void
  dismissPairing: () => void
  /** `forget` when somebody else is next: their phone is another one. */
  disconnect: (options?: { forget?: boolean }) => void
  forgetPhone: () => void
}

const WalletContext = createContext<WalletContextValue | null>(null)

/** How often a wallet that's on another network is looked at again. */
const RECHECK_MS = 1500
/** How long a connected wallet is looked into before going on. Long enough for slow internet: an empty one is offered its free money right there. */
const LOOK_MS = 8000
/** Everything the page itself needs comes first. */
const PRELOAD_MS = 4000
/** Test Net is what people get stuck on, so that it worked stays in front of them for this long at least. */
const SWITCHED_MS = 1200
const inTime = <T,>(work: Promise<T>) => Promise.race([work, new Promise<never>((_, reject) => { window.setTimeout(() => reject(new Error('Still looking.')), LOOK_MS) })])

function toSession(state: wallets.WalletState): WalletSession {
  const onTestnet = state.networkPassphrase ? state.networkPassphrase === Networks.TESTNET : state.network === 'TESTNET'
  return { address: state.address, network: state.network, kind: state.kind, onTestnet }
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const toast = useToast()
  const [status, setStatus] = useState<WalletStatus>('initial')
  const [session, setSession] = useState<WalletSession | null>(null)
  const [connectingKind, setConnectingKind] = useState<WalletKind | null>(null)
  const [ways, setWays] = useState<Ways | null>(null)
  const phone = useSyncExternalStore(wallets.onKnownPhone, wallets.knownPhone)
  const [problem, setProblem] = useState<NoticeData | null>(null)
  const [isNew, setIsNew] = useState(false)
  const newRef = useRef(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const sheetRef = useRef(sheetOpen)
  sheetRef.current = sheetOpen
  const [offersMoney, setOffersMoney] = useState(false)
  const [looking, setLooking] = useState(false)
  const pairing = useRef<AbortController | null>(null)
  const statusRef = useRef(status)
  statusRef.current = status
  const sessionRef = useRef(session)
  sessionRef.current = session

  const setNew = useCallback((address: string, value: boolean) => {
    if (sessionRef.current?.address !== address) return
    newRef.current = value
    setIsNew(value)
  }, [])
  /** Another wallet, or none: nobody has looked it up yet. */
  const enter = useCallback((next: WalletSession | null) => {
    sessionRef.current = next
    newRef.current = false
    setSession(next)
    setIsNew(false)
    setOffersMoney(false)
    setLooking(false)
  }, [])

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 12_000)
    setStatus('restoring')
    // Someone connected before sharing was required agrees first, like everyone else.
    const earlier = testSharing.needsAgreement() ? Promise.resolve(null) : wallets.restore(controller.signal)
    pendingWallet(earlier, controller.signal).then((restored) => {
      if (cancelled || pairing.current) return
      window.clearTimeout(timeout)
      if (!restored) { setStatus('disconnected'); return }
      enter(toSession(restored))
      setStatus('connected')
    }).catch(() => { if (!cancelled && !pairing.current) setStatus('disconnected') }).finally(() => window.clearTimeout(timeout))
    const off = wallets.onWalletDisconnected(() => {
      enter(null)
      setStatus('disconnected')
    })
    return () => { cancelled = true; controller.abort(); window.clearTimeout(timeout); off() }
  }, [enter])

  // On a computer, the wallets' code comes along once the page has settled, so it's here when somebody connects.
  useEffect(() => {
    if (wallets.isMobileBrowser()) return
    const timer = window.setTimeout(() => wallets.preloadWallet('freighter-extension'), PRELOAD_MS)
    return () => window.clearTimeout(timer)
  }, [])

  const openSheet = useCallback(() => {
    setProblem(null)
    setOffersMoney(false)
    setSheetOpen(true)
  }, [])

  /** Connected, and on Testnet: a look at what it holds, then on to the free money or back to the page. */
  const arrive = useCallback(async (connected: WalletSession, signal?: AbortSignal, least = 0, back = false) => {
    if (!back) {
      activityLog.walletConnected(connected.kind)
      testSharing.connected(connected.kind)
    }
    setLooking(true)
    const read = new Promise((resolve) => { window.setTimeout(resolve, sheetRef.current ? least : 0) })
    let text = 'Connected.'
    try {
      text = `Connected. ${formatAmount(await inTime(getXlmBalance(connected.address)))} XLM available.`
    } catch (error) {
      if (isNotFound(error)) setNew(connected.address, true)
    }
    await read
    // Another wallet, or none, has taken its place.
    if (signal?.aborted || sessionRef.current !== connected) return
    setLooking(false)
    setConnectingKind(null)
    setWays(null)
    // Offered right there, before anything needs it.
    if (newRef.current && sheetRef.current) { setOffersMoney(true); return }
    setSheetOpen(false)
    toast(text)
  }, [toast, setNew])

  const connect = useCallback(async (kind: WalletKind) => {
    if (statusRef.current === 'connecting') return
    if (testSharing.needsAgreement()) { openSheet(); return }
    pairing.current?.abort()
    const controller = new AbortController()
    // Varial's app is waited for as long as the person is there. Only getting the request out has a limit.
    const [limit, late] = kind === 'freighter-mobile'
      ? [30_000, 'Sweldo couldn’t set up the connection to Varial. Check your internet, then try again.'] as const
      : [120_000, 'Your wallet has not replied after 2 minutes. Reopen Varial and approve the connection, or try connecting again.'] as const
    const timeout = window.setTimeout(() => controller.abort(new Error(late)), limit)
    pairing.current = controller
    statusRef.current = 'connecting'
    setStatus('connecting')
    setConnectingKind(kind)
    setWays(null)
    setProblem(null)
    try {
      const onWays = (now: Ways) => {
        if (now.link || now.code || now.phone?.sent) window.clearTimeout(timeout)
        setWays(now)
      }
      const connected = toSession(await pendingWallet(wallets.connect(kind, { onWays, signal: controller.signal }), controller.signal))
      window.clearTimeout(timeout)
      if (controller.signal.aborted) return
      enter(connected)
      setStatus('connected')
      if (connected.onTestnet) { await arrive(connected, controller.signal); return }
      // The sheet stays, to show how the network is changed.
      setConnectingKind(null)
      setWays(null)
    } catch (error) {
      if (controller.signal.aborted && controller.signal.reason?.name === 'AbortError') return
      setStatus(sessionRef.current ? 'connected' : 'disconnected')
      setConnectingKind(null)
      setWays(null)
      setProblem({
        tone: wasDeclined(error) ? 'info' : 'error',
        text: friendlyError(error),
        ...(error instanceof wallets.FreighterMissingError && { link: 'https://varialwallet.com/', linkLabel: 'Get Varial' }),
      })
    } finally {
      window.clearTimeout(timeout)
    }
  }, [arrive, enter, openSheet])

  const recheck = useCallback(async () => {
    const before = sessionRef.current
    if (!before || before.onTestnet) return before !== null
    const now = toSession({ ...await wallets.currentAccount(), kind: before.kind })
    if (sessionRef.current !== before || !now.onTestnet) return false
    enter(now)
    await arrive(now, undefined, SWITCHED_MS, before.left && now.address === before.address)
    return true
  }, [arrive, enter])
  const leftTestnet = useCallback((network: string) => {
    const before = sessionRef.current
    if (before?.onTestnet) enter({ ...before, network, onTestnet: false, left: true })
  }, [enter])
  // The extension says which network it's on without asking anybody anything, so nobody has to connect a second time.
  const elsewhere = session !== null && !session.onTestnet && session.kind === 'freighter-extension'
  useEffect(() => {
    if (!elsewhere) return
    const timer = window.setInterval(() => { recheck().catch(() => {}) }, RECHECK_MS)
    return () => window.clearInterval(timer)
  }, [elsewhere, recheck])

  const dismissPairing = useCallback(() => {
    if (statusRef.current !== 'connecting') return
    pairing.current?.abort()
    setStatus(sessionRef.current ? 'connected' : 'disconnected')
    setConnectingKind(null)
    setWays(null)
  }, [])

  const disconnect = useCallback(async (options?: { forget?: boolean }) => {
    pairing.current?.abort()
    const byPhone = sessionRef.current?.kind === 'freighter-mobile'
    await wallets.disconnect(options)
    enter(null)
    setStatus('disconnected')
    toast(byPhone && wallets.knownPhone() ? 'Wallet disconnected. Next time, your phone gets the request.' : 'Wallet disconnected.')
  }, [toast, enter])

  const closeSheet = useCallback(() => {
    setSheetOpen(false)
    dismissPairing()
  }, [dismissPairing])

  const value = useMemo<WalletContextValue>(() => ({
    status, session, connectingKind, ways, phone, problem, isNew, setNew,
    isBusy: status === 'connecting' || status === 'restoring',
    sheetOpen,
    looking,
    offersMoney,
    openSheet,
    closeSheet,
    connect: (kind) => { void connect(kind) },
    recheck,
    leftTestnet,
    dismissPairing,
    disconnect: (options) => { void disconnect(options) },
    forgetPhone: () => { wallets.forgetMobile().catch(() => {}) },
  }), [status, session, connectingKind, ways, phone, problem, isNew, setNew, sheetOpen, looking, offersMoney, openSheet, closeSheet, connect, recheck, leftTestnet, dismissPairing, disconnect])

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
}

export function useWallet() {
  const value = useContext(WalletContext)
  if (!value) throw new Error('useWallet needs a WalletProvider.')
  return value
}
