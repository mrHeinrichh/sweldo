import SignClient from '@walletconnect/sign-client'
import { getSdkError } from '@walletconnect/utils'
import type { SessionTypes } from '@walletconnect/types'
import { pairings } from './pairing'
import { joinTabs, restWhileAway } from './shared-relay'
import type { WalletAccount } from './types'

// Varial Mobile over WalletConnect v2. Varial Mobile implements the
// `stellar` namespace: `stellar_signXDR` takes `{ xdr }` and returns
// `{ signedXDR }`, on the `stellar:testnet` chain. Its deep-link scheme is
// `freighterwallet://`.

const NAMESPACE = 'stellar'
export const TESTNET_CHAIN = 'stellar:testnet'
const SIGN_METHOD = 'stellar_signXDR'

export function walletConnectProjectId() {
  return import.meta.env.VITE_WALLETCONNECT_PROJECT_ID?.trim() ?? ''
}

export function isMobileBrowser() {
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
}

const isAndroid = () => /Android/i.test(navigator.userAgent)
const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent)

/** Varial's own browser: the app is in front already, and shows what it's asked over the page. */
export function insideVarial() {
  return (window as { stellar?: { platform?: string } }).stellar?.platform === 'mobile'
}

/** The browser to use instead, when this page is open inside an app like Messenger. Those may not open Varial. */
export function properBrowser() {
  if (isAndroid()) return /; wv\)/.test(navigator.userAgent) ? 'Chrome' : null
  return isIOS() && !/Safari\//.test(navigator.userAgent) ? 'Safari' : null
}

const FREIGHTER_PACKAGE = 'org.stellar.freighterwallet'
export const FREIGHTER_STORES = {
  ios: 'https://apps.apple.com/app/varial-wallet/id6743947720',
  android: `https://play.google.com/store/apps/details?id=${FREIGHTER_PACKAGE}`,
}

/** Where to get Varial on this device: the App Store, Google Play, or varialwallet.com. */
export function freighterStoreUrl() {
  if (isIOS()) return FREIGHTER_STORES.ios
  if (isAndroid()) return FREIGHTER_STORES.android
  return 'https://varialwallet.com/'
}

export function freighterStoreName() {
  if (isIOS()) return 'the App Store'
  if (isAndroid()) return 'Google Play'
  return 'varialwallet.com'
}

/**
 * Varial's registered WalletConnect link (its `mobile.native` entry in the
 * WalletConnect registry). The app only pairs when the link contains it, so
 * the generic `freighterwallet://wc?uri=` is ignored.
 */
const FREIGHTER_NATIVE_LINK = 'freighterwallet://wc-redirect'

/** Opens Varial Mobile, with a pairing link when one is given. */
export function freighterDeepLink(pairingUri?: string) {
  return pairingUri ? `${FREIGHTER_NATIVE_LINK}?uri=${encodeURIComponent(pairingUri)}` : 'freighterwallet://'
}

/**
 * Opens the Varial app on this phone, and says whether the phone was asked to.
 * Without the app, Android shows its page in Google Play and an iPhone says it
 * can't; either way this page stays where it is.
 */
export function openFreighter(pairingUri?: string) {
  if (!isAndroid()) {
    window.location.href = freighterDeepLink(pairingUri)
    return true
  }
  // Too long after the last tap, Chrome would refuse. The button on the page still works.
  if (navigator.userActivation?.isActive === false) return false
  const path = pairingUri ? `wc-redirect?uri=${encodeURIComponent(pairingUri)}` : ''
  window.location.href = `intent://${path}#Intent;scheme=freighterwallet;package=${FREIGHTER_PACKAGE};end`
  return true
}

let clientPromise: Promise<SignClient> | null = null
/** Makes this the tab the phone answers. Set once the client is ready. */
let comeForward: () => Promise<void>
let session: SessionTypes.Struct | null = null
/** How many answers from the phone this tab is waiting for. */
let expecting = 0
/** An answer that's there already takes about a second after coming back from Varial. */
const STILL_WAITING_MS = 3_000
const disconnectListeners = new Set<() => void>()

async function expect<T>(answer: Promise<T>) {
  expecting += 1
  try { return await answer } finally { expecting -= 1 }
}

function client() {
  const projectId = walletConnectProjectId()
  if (!projectId) throw new Error('Varial Mobile needs a WalletConnect project ID in VITE_WALLETCONNECT_PROJECT_ID.')
  clientPromise ??= SignClient.init({
    projectId,
    metadata: {
      name: 'Sweldo',
      description: 'Payroll locked on Stellar. Claim pay on payday.',
      url: window.location.origin,
      icons: [`${window.location.origin}/icon-192.png`],
    },
  }).then((instance) => {
    const dropped = ({ topic }: { topic: string }) => {
      if (session?.topic !== topic) return
      session = null
      disconnectListeners.forEach((listener) => listener())
    }
    instance.on('session_delete', dropped)
    instance.on('session_expire', dropped)
    comeForward = joinTabs(instance.core.relayer, typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('sweldo-phone'))
    if (isMobileBrowser()) {
      restWhileAway(instance.core.relayer, document)
      // A connection can also be dead without anyone noticing. Whoever is back and still waits gets a new one.
      document.addEventListener('visibilitychange', () => {
        window.setTimeout(() => { if (expecting && document.visibilityState === 'visible') void comeForward() }, STILL_WAITING_MS)
      })
    }
    return instance
  })
  return clientPromise
}

function toAccount(active: SessionTypes.Struct): WalletAccount {
  const accounts = active.namespaces[NAMESPACE]?.accounts ?? []
  // CAIP-10: stellar:<network>:<address>
  const parsed = accounts.map((account) => account.split(':')).filter((parts) => parts.length === 3)
  const pick = parsed.find((parts) => `${parts[0]}:${parts[1]}` === TESTNET_CHAIN) ?? parsed[0]
  if (!pick) throw new Error('Varial did not share a Stellar account. Try pairing again.')
  const testnet = `${pick[0]}:${pick[1]}` === TESTNET_CHAIN
  return { address: pick[2], network: testnet ? 'TESTNET' : 'PUBLIC' }
}

export function onMobileDisconnect(listener: () => void) {
  disconnectListeners.add(listener)
  return () => disconnectListeners.delete(listener)
}

/** Reconnects to a Varial Mobile session from a previous visit. */
export async function restoreMobile(): Promise<WalletAccount | null> {
  if (!walletConnectProjectId()) return null
  const instance = await client()
  const existing = instance.session.getAll().find((item) => item.namespaces[NAMESPACE])
  if (!existing) return null
  session = existing
  return toAccount(existing)
}

/** A link runs out while somebody installs Varial. The next one waits for them: a page out of sight may have no connection. */
const inSight = () => new Promise<void>((resolve) => {
  const look = () => {
    if (document.visibilityState !== 'visible') return
    document.removeEventListener('visibilitychange', look)
    resolve()
  }
  document.addEventListener('visibilitychange', look)
  look()
})

const requests = pairings<SessionTypes.Struct>({
  ask: async () => {
    await inSight()
    const instance = await client()
    await comeForward()
    return instance.connect({
      optionalNamespaces: {
        [NAMESPACE]: {
          chains: [TESTNET_CHAIN],
          methods: [SIGN_METHOD, 'stellar_signAndSubmitXDR'],
          events: ['accountsChanged'],
        },
      },
    })
  },
  leave: ({ topic }) => {
    client().then((instance) => instance.disconnect({ topic, reason: getSdkError('USER_DISCONNECTED') })).catch(() => {})
  },
})

/** Has a request to connect ready, so that the tap on Varial opens it straight away. */
export function prepareMobile() {
  if (walletConnectProjectId()) requests.prepare()
}

/** The link that asks Varial to connect, and whether the app was already asked to open with it. */
export type PairingLink = { uri: string; opened: boolean }

/**
 * Asks Varial to connect: opens the app on a phone. `onLink` receives the link
 * behind that, to open again or to show as a QR code. When it runs out there's
 * none for a moment, and then a new one. The promise resolves once Varial approves.
 */
export async function connectMobile(onLink: (link: PairingLink | null) => void, signal: AbortSignal): Promise<WalletAccount> {
  const onPhone = isMobileBrowser()
  // Before anything is waited for, so it's still part of the tap.
  const waiting = onPhone ? requests.link() : null
  if (waiting) openFreighter(waiting)
  let first = true
  try {
    session = await expect(requests.connect((uri) => {
      if (!uri) { onLink(null); return }
      // A link that came later opens Varial by itself too, if the tap was only just now.
      const opened = uri === waiting || (onPhone && first && openFreighter(uri))
      first = false
      onLink({ uri, opened })
    }, signal))
  } catch (error) {
    if (signal.aborted) throw error
    const message = (error as { message?: string })?.message ?? ''
    // Varial's Cancel says nothing. It only refuses by itself, when there's no wallet open in it.
    if (/authenticated/i.test(message)) throw new Error('Varial has no wallet open. Log in there, then connect again.')
    throw new Error(/reject/i.test(message) ? 'You declined the connection in Varial.' : `Varial did not connect: ${message || 'the request expired'}`)
  }
  return toAccount(session)
}

export function mobileAccount(): WalletAccount {
  if (!session) throw new Error('The Varial app is not connected. Pair it again.')
  return toAccount(session)
}

export async function signWithMobile(xdr: string) {
  const instance = await client()
  if (!session) throw new Error('The Varial app is not connected. Pair it again.')
  // Bring Varial forward on a phone so the request is in front of the person. That
  // pauses this page, so there's no time to connect again; coming back does it.
  const covered = isMobileBrowser() && openFreighter()
  if (!covered) await comeForward()
  try {
    const result = await expect(instance.request<{ signedXDR?: string }>({
      topic: session.topic,
      chainId: TESTNET_CHAIN,
      request: { method: SIGN_METHOD, params: { xdr } },
    }))
    if (!result?.signedXDR) throw new Error('Varial returned no signature. Nothing was submitted.')
    return result.signedXDR
  } catch (error) {
    const message = (error as { message?: string })?.message ?? ''
    if (/reject/i.test(message)) throw new Error('You declined it in Varial. Nothing was sent.')
    throw error instanceof Error ? error : new Error(message || 'Varial could not sign the transaction.')
  }
}

export async function disconnectMobile() {
  const active = session
  session = null
  if (!active || !clientPromise) return
  try {
    const instance = await clientPromise
    await instance.disconnect({ topic: active.topic, reason: getSdkError('USER_DISCONNECTED') })
  } catch {
    // The relay may already have dropped the session.
  }
}
