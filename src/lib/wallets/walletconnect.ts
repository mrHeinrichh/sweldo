import SignClient from '@walletconnect/sign-client'
import { getSdkError } from '@walletconnect/utils'
import type { SessionTypes } from '@walletconnect/types'
import { inSight } from '../in-sight'
import { answerAtOnce, skipEmptyRefusals } from './answers'
import { phoneQuestions } from './ask-phone'
import { connectionMemory } from './connection-memory'
import { isAndroid, isIOS, isMobileBrowser, isPhone } from './device'
import { pairings } from './pairing'
import { joinTabs, restWhileAway } from './shared-relay'
import type { WalletAccount } from './types'
import { connectAnyWay, type Ways } from './ways'

// Varial Mobile over WalletConnect v2. Varial Mobile implements the
// `stellar` namespace: `stellar_signXDR` takes `{ xdr }` and returns
// `{ signedXDR }`, on the `stellar:testnet` chain. `stellar_signMessage` takes
// `{ message }`. Its deep-link scheme is `freighterwallet://`.

const NAMESPACE = 'stellar'
export const TESTNET_CHAIN = 'stellar:testnet'
const SIGN_METHOD = 'stellar_signXDR'
const ASK_METHOD = 'stellar_signMessage'
/** What Varial shows on a phone that's asked to come back. Only that phone can answer, so what it signs is never needed. */
const COME_BACK = 'Connect this wallet to Sweldo again.\n\nThis moves no money.'

export function walletConnectProjectId() {
  return import.meta.env.VITE_WALLETCONNECT_PROJECT_ID?.trim() ?? ''
}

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

function browserStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  // Reading the property throws when the browser blocks site data. Then every connection takes a scan.
  try { return window.localStorage } catch { return { getItem: () => null, setItem: () => {}, removeItem: () => {} } }
}
const memory = connectionMemory(browserStorage())

/** The phone that scanned a code for this browser, and can be asked to come back. */
export function knownPhone() {
  const known = memory.current()
  return known && !known.here ? known : null
}

/** Says when that changes, here or in another tab. */
export function onKnownPhone(listener: () => void) {
  const off = memory.subscribe(listener)
  window.addEventListener('storage', listener)
  return () => { off(); window.removeEventListener('storage', listener) }
}

/** Varial is on this device, so it can be opened when it's asked for something. */
export function varialIsHere() {
  const known = memory.current()
  return known && known.topic === session?.topic ? known.here : isMobileBrowser()
}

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
      memory.forget(topic)
      questions.lost(topic)
      if (session?.topic !== topic) return
      session = null
      disconnectListeners.forEach((listener) => listener())
    }
    instance.on('session_delete', dropped)
    instance.on('session_expire', dropped)
    skipEmptyRefusals(instance.core)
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

/** Asks the person at Varial for something, and waits for what they say. */
function ask<T>(instance: SignClient, topic: string, method: string, params: object) {
  return answerAtOnce<T>(instance.core.history, params, () => instance.request<T>({ topic, chainId: TESTNET_CHAIN, request: { method, params } }))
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
  const found = (await client()).session.getAll().filter((item) => item.namespaces[NAMESPACE])
  const known = memory.current()
  // A connection that could be asked but isn't remembered is one Varial has forgotten. The ones from before can't be asked.
  const existing = found.find(({ topic }) => topic === known?.topic) ?? found.find((item) => !canAsk(item))
  if (!existing) return null
  session = existing
  return toAccount(existing)
}

/** A link runs out while somebody installs Varial. The next one waits for them: a page out of sight may have no connection. */
const newRequests = () => pairings<SessionTypes.Struct>({
  ask: async () => {
    await inSight()
    const instance = await client()
    await comeForward()
    return instance.connect({
      optionalNamespaces: {
        [NAMESPACE]: {
          chains: [TESTNET_CHAIN],
          methods: [SIGN_METHOD, 'stellar_signAndSubmitXDR', ASK_METHOD],
          events: ['accountsChanged'],
        },
      },
    })
  },
  leave: ({ topic }) => { void end(topic) },
})
/** One to open on this device and another to scan, so that the answer says where Varial is. */
const links = newRequests()
const codes = newRequests()

const canAsk = (item: SessionTypes.Struct) => item.namespaces[NAMESPACE]?.methods.includes(ASK_METHOD) ?? false

const questions = phoneQuestions(async (topic, onSent) => {
  await inSight()
  const instance = await client()
  const known = instance.session.getAll().find((item) => item.topic === topic)
  if (!known || !canAsk(known)) {
    memory.forget(topic)
    return false
  }
  await comeForward()
  const sent = (request: { topic: string }) => { if (request.topic === topic) onSent() }
  instance.on('session_request_sent', sent)
  try {
    await ask(instance, topic, ASK_METHOD, { message: COME_BACK })
    return true
  } finally {
    instance.off('session_request_sent', sent)
  }
})

/** Has a request to connect ready, so that the tap on Varial opens it straight away. */
export function prepareMobile() {
  if (!walletConnectProjectId()) return
  if (isMobileBrowser()) links.prepare()
  // A computer has its code to show, which can wait. Whether the phone still knows this browser can't.
  else if (knownPhone()) client().catch(() => {})
}

/**
 * Asks Varial to connect: on the phone that connected before, by opening the app on this device, and with a code for
 * any other phone. `onWays` says what there is to answer, every time that changes. Resolves once Varial approves.
 */
export async function connectMobile(onWays: (ways: Ways) => void, signal: AbortSignal): Promise<WalletAccount> {
  const phone = knownPhone()
  // The tap opens Varial where it's sure to be meant: on a phone, unless it's another phone that is asked.
  let opens = isPhone() && !phone
  // Before anything is waited for, so it's still part of the tap.
  const ready = opens ? links.link() : null
  if (ready) openFreighter(ready)
  try {
    const { session: connected, here } = await expect(connectAnyWay({
      phone: phone && {
        address: phone.address,
        ask: async (onSent, until) => {
          const answer = await questions.confirm(phone.topic, onSent, until)
          if (answer === 'gone') return null
          return answer === 'yes' ? (await client()).session.get(phone.topic) : answer
        },
      },
      link: isMobileBrowser() ? {
        pair: links.connect,
        open: (uri) => {
          // A link that came later opens Varial by itself too, if the tap was only just now.
          const opened = uri === ready || (opens && openFreighter(uri))
          opens = false
          return opened
        },
      } : null,
      code: { pair: codes.connect, atOnce: !isPhone() },
      onWays,
      signal,
    }))
    const account = toAccount(connected)
    session = connected
    if (connected.topic !== phone?.topic) memory.keep({ topic: connected.topic, address: account.address, here, until: connected.expiry * 1000 })
    keepLonger().catch(() => {})
    return account
  } catch (error) {
    if (signal.aborted) throw error
    const message = (error as { message?: string })?.message ?? ''
    // Varial's Cancel says nothing. It only refuses by itself, when there's no wallet open in it.
    if (/authenticated/i.test(message)) throw new Error('Varial has no wallet open. Log in there, then connect again.')
    throw new Error(/reject/i.test(message) ? 'You declined the connection in Varial.' : `Varial did not connect: ${message || 'the request expired'}`)
  }
}

const DAY_MS = 24 * 60 * 60_000
/** Varial forgets a browser that long after it connected. */
const KEPT_MS = 7 * DAY_MS

/** A phone that's used every week never needs another code: whenever it answers, its 7 days start again. Once a day is enough. */
async function keepLonger() {
  const known = knownPhone()
  if (!known || known.topic !== session?.topic || known.until - Date.now() > KEPT_MS - DAY_MS) return
  const until = Date.now() + KEPT_MS
  const { acknowledged } = await (await client()).extend({ topic: known.topic })
  // WalletConnect takes a yes for granted on this side. Only the phone's own answer counts.
  await acknowledged()
  if (knownPhone()?.topic === known.topic) memory.keep({ ...known, until })
}

export function mobileAccount(): WalletAccount {
  if (!session) throw new Error('The Varial app is not connected. Pair it again.')
  return toAccount(session)
}

export async function signWithMobile(xdr: string) {
  const instance = await client()
  if (!session) throw new Error('The Varial app is not connected. Pair it again.')
  // Bring Varial forward if it's on this device, so the request is in front of the person.
  // That pauses this page, so there's no time to connect again; coming back does it.
  const covered = varialIsHere() && openFreighter()
  if (!covered) await comeForward()
  try {
    const result = await expect(ask<{ signedXDR?: string }>(instance, session.topic, SIGN_METHOD, { xdr }))
    if (!result?.signedXDR) throw new Error('Varial returned no signature. Nothing was submitted.')
    keepLonger().catch(() => {})
    return result.signedXDR
  } catch (error) {
    const message = (error as { message?: string })?.message ?? ''
    if (/reject/i.test(message)) throw new Error('You declined it in Varial. Nothing was sent.')
    throw error instanceof Error ? error : new Error(message || 'Varial could not sign the transaction.')
  }
}

async function end(topic: string) {
  try {
    await (await client()).disconnect({ topic, reason: getSdkError('USER_DISCONNECTED') })
  } catch {
    // The relay may already have dropped the session.
  }
}

/** Lets go of the wallet. A phone stays known, so that it can be asked to come back; Varial on this device is only a tap away. */
export async function disconnectMobile() {
  const active = session
  session = null
  if (!active || (knownPhone()?.topic === active.topic && canAsk(active))) return
  memory.forget(active.topic)
  await end(active.topic)
}

/** Ends every connection with Varial, also one that was only let go of. The next one takes a scan. */
export async function forgetMobile() {
  const known = memory.current()
  session = null
  memory.forget()
  if (known) questions.lost(known.topic)
  if (!known && !clientPromise) return
  const connections = (await client()).session.getAll()
  await Promise.all(connections.map(({ topic }) => end(topic)))
}
