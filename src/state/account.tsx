import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Asset } from '@stellar/stellar-sdk'
import { addTrustline, fundWithFriendbot, getBalances, server, type WalletBalances } from '../lib/stellar'
import { readInSight } from '../lib/in-sight'
import { payrollAssets } from './config'
import { friendlyError, isNotFound } from './errors'
import { useWallet } from './wallet'
import { requestTestUsdc, testUsdcFaucet, type TestFaucet, type TestFundingReceipt } from '../lib/test-faucet'
import type { TransactionPhase } from '../lib/transaction-progress'

// Port of AccountSetupCubit: the "Get free money" and "Enable USDC"
// prompts, plus balances for the payroll coverage check.

type AccountState = {
  address: string | null
  balances: WalletBalances | null
  /** When Stellar last said what this wallet holds. */
  checkedAt: number | null
  /** Asking Stellar right now. */
  checking: boolean
  /** The last time it was asked, no answer came: what's shown is from `checkedAt`. */
  unanswered: boolean
  needsTrustline: boolean
  funding: boolean
  enabling: boolean
  error: string | null
  faucet: TestFaucet | null
  fundingAsset: boolean
  fundingReceipt: TestFundingReceipt | null
  transactionPhase?: TransactionPhase
}

type AccountContextValue = AccountState & {
  /** This wallet is new: it needs its free test money before it can do anything. */
  needsFunding: boolean
  assetCode: string
  asset: Asset
  assetId: string
  selectAsset: (id: string) => boolean
  /** True once the test money can be seen on the ledger. */
  fund: () => Promise<boolean>
  enableAsset: () => Promise<void>
  refresh: () => void
  fundAsset: () => Promise<void>
}

const EMPTY: AccountState = { address: null, balances: null, checkedAt: null, checking: false, unanswered: false, needsTrustline: false, funding: false, enabling: false, error: null, faucet: null, fundingAsset: false, fundingReceipt: null }
const AccountContext = createContext<AccountContextValue | null>(null)
type Scope = { address: string | null; asset: Asset }

/** Coming back to the page looks again, but not at every click between windows. */
const LOOK_AGAIN_MS = 5000
/** After this, no answer is the answer. One that still comes is used. */
const ANSWER_MS = 15_000

export function AccountProvider({ children, assetOverride }: { children: ReactNode; assetOverride?: Asset }) {
  const { session, isNew, setNew } = useWallet()
  const [selected, setSelected] = useState(payrollAssets[0])
  const asset = assetOverride ?? selected.asset
  const address = session?.onTestnet ? session.address : null
  const scope = useMemo<Scope>(() => ({ address, asset }), [address, asset])
  const current = useRef(scope)
  current.current = scope
  const [snapshot, setSnapshot] = useState<{ scope: Scope | null; value: AccountState }>({ scope: null, value: EMPTY })
  const state = useMemo(() => snapshot.scope === scope ? snapshot.value : { ...EMPTY, address }, [snapshot, scope, address])
  const busy = useRef(false)
  const stateRef = useRef(state)
  stateRef.current = state
  // Discard reads for a previous wallet or asset, even after switching back.
  const patch = useCallback((target: Scope, next: Partial<AccountState>) => {
    if (current.current !== target) return
    setSnapshot((previous) => ({ scope: target, value: { ...(previous.scope === target ? previous.value : { ...EMPTY, address: target.address }), ...next } }))
  }, [])

  const lookedAt = useRef(0)
  const looks = useRef(0)
  const check = useCallback(async (target: Scope) => {
    const { address, asset } = target
    if (!address) return
    const look = looks.current += 1
    lookedAt.current = Date.now()
    /** Only the last look says how looking went. */
    const settle = (unanswered: boolean) => { if (looks.current === look) patch(target, { checking: false, ...(unanswered && { unanswered }) }) }
    // Out of sight, the page is cut off from Stellar, and coming back asks again.
    const patience = window.setTimeout(() => { if (!document.hidden) settle(true) }, ANSWER_MS)
    patch(target, { checking: true })
    try {
      const balances = await readInSight(() => getBalances(address, asset))
      if (current.current !== target) return
      const receipt = stateRef.current.fundingReceipt
      if (receipt?.status === 'pending' && receipt.hash) {
        void server.transactions().transaction(receipt.hash).call().then((record) => {
          if (stateRef.current.fundingReceipt?.hash !== receipt.hash) return
          if (record.successful) patch(target, { fundingReceipt: { ...receipt, status: 'funded' } })
          else patch(target, { fundingReceipt: null, error: 'Stellar declined the test-USDC refill. Try again.' })
        }).catch((error) => {
          if (!isNotFound(error)) return
          if (!receipt.expiresAt || Date.now() < receipt.expiresAt || stateRef.current.fundingReceipt?.hash !== receipt.hash) return
          patch(target, { fundingReceipt: null, error: 'The refill expired. Try again.' })
        })
      }
      setNew(address, balances === null)
      patch(target, { balances, checkedAt: Date.now(), unanswered: false, needsTrustline: balances?.trusted === false })
      settle(false)
    } catch {
      settle(true) // it must not block the page
    } finally {
      window.clearTimeout(patience)
    }
  }, [patch, setNew])

  useEffect(() => {
    setSnapshot({ scope, value: { ...EMPTY, address } })
    if (address) {
      void check(scope)
      const issuer = asset.getIssuer()
      if (issuer && asset.getCode() === 'USDC') void testUsdcFaucet(issuer).then((faucet) => patch(scope, { faucet }))
    }
  }, [address, asset, scope, check, patch])

  // The money may have been added somewhere else in Sweldo, or with the wallet's own button.
  const wasNew = useRef(isNew)
  useEffect(() => {
    if (wasNew.current && !isNew && !stateRef.current.balances) void check(scope)
    wasNew.current = isNew
  }, [isNew, check, scope])
  useEffect(() => {
    if (!address) return
    const look = () => { if (!document.hidden && !busy.current && Date.now() - lookedAt.current > LOOK_AGAIN_MS) void check(scope) }
    window.addEventListener('focus', look)
    // Phones coming back from the wallet app only say this.
    document.addEventListener('visibilitychange', look)
    return () => {
      window.removeEventListener('focus', look)
      document.removeEventListener('visibilitychange', look)
    }
  }, [address, check, scope])

  const selectAsset = useCallback((id: string) => {
    const option = payrollAssets.find((candidate) => candidate.id === id)
    if (!option || assetOverride || busy.current) return false
    setSelected(option)
    return true
  }, [assetOverride])

  const refresh = useCallback(() => check(scope), [check, scope])

  const fund = useCallback(async () => {
    const target = scope
    if (!target.address || busy.current) return false
    busy.current = true
    patch(target, { funding: true, error: null })
    try {
      await fundWithFriendbot(target.address)
      await check(target)
      return current.current === target
    } catch (error) {
      patch(target, { error: friendlyError(error) })
      return false
    } finally {
      busy.current = false
      patch(target, { funding: false })
    }
  }, [scope, patch, check])

  const enableAsset = useCallback(async () => {
    const target = scope
    if (!target.address || target.asset.isNative() || busy.current) return
    busy.current = true
    patch(target, { enabling: true, transactionPhase: 'preparing', error: null })
    try {
      await addTrustline(target.address, target.asset, (transactionPhase) => patch(target, { transactionPhase }))
      await check(target)
    } catch (error) {
      patch(target, { error: friendlyError(error) })
    } finally {
      busy.current = false
      patch(target, { enabling: false })
    }
  }, [scope, patch, check])

  const fundAsset = useCallback(async () => {
    const target = scope
    const faucet = stateRef.current.faucet
    if (!target.address || target.asset.isNative() || !faucet || busy.current || stateRef.current.fundingReceipt?.status === 'pending') return
    busy.current = true
    patch(target, { fundingAsset: true, error: null })
    try {
      const receipt = await requestTestUsdc(faucet, target.address)
      patch(target, { fundingReceipt: receipt })
      if (receipt.status === 'pending') return
      await check(target)
    } catch (error) {
      patch(target, { error: friendlyError(error) })
      void check(target)
    } finally {
      busy.current = false
      patch(target, { fundingAsset: false })
    }
  }, [scope, patch, check])

  const value = useMemo<AccountContextValue>(() => ({
    ...state,
    needsFunding: isNew && address !== null,
    asset,
    assetId: asset.isNative() ? 'native' : `${asset.getCode()}:${asset.getIssuer()}`,
    assetCode: asset.getCode(),
    selectAsset,
    fund,
    enableAsset,
    refresh: () => { void refresh() },
    fundAsset,
  }), [state, isNew, address, asset, selectAsset, fund, enableAsset, refresh, fundAsset])

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>
}

export function useAccount() {
  const value = useContext(AccountContext)
  if (!value) throw new Error('useAccount needs an AccountProvider.')
  return value
}
