import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import * as wallets from '../lib/wallets'
import type { WalletKind } from '../lib/wallets'
import { getXlmBalance } from '../lib/stellar'
import { activityLog } from './activity'
import { formatAmount } from './amount'
import { friendlyError, isNotFound } from './errors'
import { testSharing } from './sharing'
import { useToast } from './toast'
import { Networks } from '@stellar/stellar-sdk'
import { pendingWallet } from '../lib/wallets/pending'

// Wallet session and the optional mobile pairing request.

export type WalletStatus = 'initial' | 'restoring' | 'disconnected' | 'connecting' | 'connected'
export type WalletSession = { address: string; network: string; kind: WalletKind; onTestnet: boolean }

type WalletContextValue = {
  status: WalletStatus
  session: WalletSession | null
  connectingKind: WalletKind | null
  pairingUri: string | null
  /** Testnet has never heard of this wallet, so it's empty and can't sign for anything yet. */
  isNew: boolean
  /** For whoever last looked `address` up on the ledger. */
  setNew: (address: string, isNew: boolean) => void
  isBusy: boolean
  sheetOpen: boolean
  /** The sheet stayed open after a new wallet connected, to offer it free test money. */
  offersMoney: boolean
  openSheet: () => void
  closeSheet: () => void
  connect: (kind: WalletKind) => void
  dismissPairing: () => void
  disconnect: () => void
}

const WalletContext = createContext<WalletContextValue | null>(null)

/** A connected wallet isn't held up for longer than this to see what's in it. */
const LOOK_MS = 2500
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
  const [pairingUri, setPairingUri] = useState<string | null>(null)
  const [isNew, setIsNew] = useState(false)
  const newRef = useRef(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [offersMoney, setOffersMoney] = useState(false)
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

  const openSheet = useCallback(() => {
    setOffersMoney(false)
    setSheetOpen(true)
  }, [])

  const connect = useCallback(async (kind: WalletKind) => {
    if (statusRef.current === 'connecting') return
    if (testSharing.needsAgreement()) { openSheet(); return }
    pairing.current?.abort()
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(new Error('Your wallet has not replied after 2 minutes. Reopen Varial and approve the connection, or try connecting again.')), 120_000)
    pairing.current = controller
    statusRef.current = 'connecting'
    setStatus('connecting')
    setConnectingKind(kind)
    setPairingUri(null)
    try {
      const connected = toSession(await pendingWallet(wallets.connect(kind, { onPairingUri: (uri) => { if (!controller.signal.aborted) setPairingUri(uri) }, signal: controller.signal }), controller.signal))
      window.clearTimeout(timeout)
      if (controller.signal.aborted) return
      enter(connected)
      setStatus('connected')
      if (connected.onTestnet) {
        activityLog.walletConnected(kind)
        testSharing.connected(kind)
      }
      let text = 'Connected.'
      if (connected.onTestnet) {
        try {
          text = `Connected. ${formatAmount(await inTime(getXlmBalance(connected.address)))} XLM available.`
        } catch (error) {
          if (isNotFound(error)) setNew(connected.address, true)
        }
      }
      if (controller.signal.aborted) return
      setConnectingKind(null)
      setPairingUri(null)
      // Offered right there, before anything needs it.
      if (newRef.current) { setOffersMoney(true); return }
      setSheetOpen(false)
      toast(text)
    } catch (error) {
      if (controller.signal.aborted && controller.signal.reason?.name === 'AbortError') return
      setStatus(sessionRef.current ? 'connected' : 'disconnected')
      setConnectingKind(null)
      setPairingUri(null)
      const missing = error instanceof wallets.FreighterMissingError
      toast(friendlyError(error), {
        isError: true,
        action: missing ? { label: 'Get Varial', href: 'https://varialwallet.com/' } : undefined,
      })
    } finally {
      window.clearTimeout(timeout)
    }
  }, [toast, enter, setNew, openSheet])

  const dismissPairing = useCallback(() => {
    if (statusRef.current !== 'connecting') return
    pairing.current?.abort()
    setStatus(sessionRef.current ? 'connected' : 'disconnected')
    setConnectingKind(null)
    setPairingUri(null)
  }, [])

  const disconnect = useCallback(async () => {
    pairing.current?.abort()
    await wallets.disconnect()
    enter(null)
    setStatus('disconnected')
    toast('Wallet disconnected.')
  }, [toast, enter])

  const closeSheet = useCallback(() => {
    setSheetOpen(false)
    dismissPairing()
  }, [dismissPairing])

  const value = useMemo<WalletContextValue>(() => ({
    status, session, connectingKind, pairingUri, isNew, setNew,
    isBusy: status === 'connecting' || status === 'restoring',
    sheetOpen,
    offersMoney,
    openSheet,
    closeSheet,
    connect: (kind) => { void connect(kind) },
    dismissPairing,
    disconnect: () => { void disconnect() },
  }), [status, session, connectingKind, pairingUri, isNew, setNew, sheetOpen, offersMoney, openSheet, closeSheet, connect, dismissPairing, disconnect])

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
}

export function useWallet() {
  const value = useContext(WalletContext)
  if (!value) throw new Error('useWallet needs a WalletProvider.')
  return value
}
