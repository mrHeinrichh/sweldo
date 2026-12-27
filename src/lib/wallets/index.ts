import { Networks } from '@stellar/stellar-sdk'
import { isMobileBrowser } from './device'
import { restoreExtension } from './freighter-extension'
import { connectKit, currentKitAccount, preloadKit, signKit } from './kit'
import { requireTestnetAccount, reviewedTransaction, verifiedSignature } from './signing'
import {
  connectMobile,
  disconnectMobile,
  forgetMobile,
  mobileAccount,
  onMobileDisconnect,
  prepareMobile,
  restoreMobile,
  signWithMobile,
  walletConnectProjectId,
} from './walletconnect'
import type { WalletAccount, WalletKind, WalletState } from './types'
import type { Ways } from './ways'

export type { WalletAccount, WalletKind, WalletState } from './types'
export type { Ways } from './ways'
export { isMobileBrowser, isPhone } from './device'
export { walletName } from './names'
export { FREIGHTER_MISSING, FreighterMissingError } from './freighter-extension'
export { forgetMobile, freighterDeepLink, freighterStoreName, freighterStoreUrl, insideVarial, knownPhone, onKnownPhone, openFreighter, properBrowser, varialIsHere, walletConnectProjectId } from './walletconnect'

// All payroll signatures use the same account, Testnet and envelope checks.

const LAST_WALLET_KEY = 'sweldo-last-wallet-v1'
let active: WalletKind | null = null
let connectionVersion = 0

export function mobileAvailable() {
  return walletConnectProjectId().length > 0
}

export async function connect(kind: WalletKind, options: { onWays: (ways: Ways) => void; signal: AbortSignal }): Promise<WalletState> {
  const version = ++connectionVersion
  const reason = unavailableReason(kind)
  if (reason) throw new Error(reason)
  const account = kind === 'freighter-mobile'
    ? await connectMobile(options.onWays, options.signal)
    : await connectKit(kind, options.signal)
  if (options.signal.aborted || version !== connectionVersion) throw new DOMException('Connection cancelled.', 'AbortError')
  if (active === 'freighter-mobile' && kind !== 'freighter-mobile') await disconnectMobile()
  active = kind
  try { localStorage.setItem(LAST_WALLET_KEY, kind) } catch { /* storage may be blocked */ }
  return { ...account, kind }
}

/** Reconnects to the wallet used last time, without prompting. */
export async function restore(signal?: AbortSignal): Promise<WalletState | null> {
  const version = connectionVersion
  let last: string | null = null
  try { last = localStorage.getItem(LAST_WALLET_KEY) } catch { /* ignore */ }
  if (last !== 'freighter-mobile' && last !== 'freighter-extension') return null
  if (!walletAvailable(last)) return null
  const account = last === 'freighter-mobile'
    ? await restoreMobile().catch(() => null)
    : await restoreExtension()
  if (!account || signal?.aborted || version !== connectionVersion) return null
  active = last
  return { ...account, kind: last }
}

/** Has the wallet's code ready, so asking for a signature opens it straight away. */
export function preloadWallet(kind: WalletKind) {
  if (kind !== 'freighter-mobile') preloadKit()
}

/** Gets the Varial app's side ready while the wallets are on screen, so that a tap on it doesn't have to wait. */
export const prepareConnection = prepareMobile

export const WALLET_KINDS: Record<WalletKind, { title: string; description: string }> = {
  'freighter-extension': { title: 'Varial extension', description: 'Sign in this browser with the Varial extension.' },
  'freighter-mobile': { title: 'Varial app', description: 'Scan a code with Varial on your phone.' },
  xbull: { title: 'xBull', description: 'Connect your xBull wallet on Stellar Testnet.' },
}

/** Why a wallet can't be used here, phrased as what to do about it. */
export function unavailableReason(kind: WalletKind): string | null {
  if (kind === 'xbull') return null
  if (kind === 'freighter-extension') {
    return isMobileBrowser() ? 'Browser extensions aren’t available on phones. Use the Varial app.' : null
  }
  return mobileAvailable() ? null : 'Pairing with the Varial app isn’t switched on for this version of Sweldo yet.'
}

export function walletAvailable(kind: WalletKind) {
  return unavailableReason(kind) === null
}

/** `forget` also ends the connection that a phone could be asked to come back over. */
export async function disconnect({ forget = false } = {}) {
  connectionVersion += 1
  if (forget) forgetMobile().catch(() => {})
  else if (active === 'freighter-mobile') await disconnectMobile()
  active = null
  try { localStorage.removeItem(LAST_WALLET_KEY) } catch { /* ignore */ }
}

export function onWalletDisconnected(listener: () => void) {
  return onMobileDisconnect(() => {
    if (active !== 'freighter-mobile') return
    active = null
    listener()
  })
}

/** The connected wallet's current account and network, re-read before sensitive signatures. */
export async function currentAccount(): Promise<WalletAccount> {
  if (active === 'freighter-mobile') return mobileAccount()
  if (active === 'freighter-extension' || active === 'xbull') return currentKitAccount(active)
  throw new Error('Connect a wallet to continue.')
}

/**
 * The same, for looking only: nobody is ever asked for anything. xBull can't say which account it's on without opening
 * itself, so there's no answer for it here. It's asked when it signs.
 */
export async function quietAccount(): Promise<WalletAccount | null> {
  return active === 'xbull' ? null : currentAccount()
}

export async function signXdr(xdr: string, address: string, networkPassphrase: string = Networks.TESTNET) {
  const selected = active
  const version = connectionVersion
  reviewedTransaction(xdr, address, networkPassphrase)
  let signed: string
  if (selected === 'freighter-mobile') {
    requireTestnetAccount(mobileAccount(), address)
    signed = verifiedSignature(xdr, await signWithMobile(xdr), address)
  } else if (selected === 'freighter-extension' || selected === 'xbull') {
    signed = await signKit(xdr, address, networkPassphrase, selected)
  } else {
    throw new Error('Connect a wallet to continue.')
  }
  if (version !== connectionVersion || active !== selected) throw new Error('The connected wallet changed while signing. Nothing was submitted.')
  return signed
}
