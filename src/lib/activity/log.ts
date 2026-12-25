import type { WalletKind } from '../wallets/types.ts'
import {
  activityWallet, addEvent, isActivityEvent, isActivityWallet, isLedgerActivity, isTransactionHash, isUtcTime, isUuid,
  type ActivityEvent, type ActivityWallet, type LedgerActivityType,
} from './events.ts'
import type { LedgerCheck } from './ledger.ts'

// The opt-in activity log. It stays in this browser. Consent is read from
// storage before every write, so without it there is no session ID, no record
// and no Horizon request.

export const CONSENT_KEY = 'sweldo-activity-consent-v1'
export const LOG_KEY = 'sweldo-activity-log-v1'
export const SESSION_KEY = 'sweldo-activity-session-v1'

/** Sweldo's transactions are valid for 3 minutes, so one Horizon can't find an hour later never landed. */
const PENDING_LIFETIME_MS = 60 * 60_000
const RETRY_DELAYS_MS = [3_000, 10_000]

/** A submitted transaction Stellar hasn't confirmed yet. It is not an event and is never counted as one. */
export type PendingTransaction = {
  type: LedgerActivityType
  transactionHash: string
  sessionId: string
  wallet: ActivityWallet
  submittedAt: string
}

export type ActivityState = {
  /** When recording was turned on, or null while it is off. */
  consentedAt: string | null
  events: ActivityEvent[]
  pending: PendingTransaction[]
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
type Options = {
  /** Consent and records: kept between visits. */
  local: Store
  /** The session ID: gone when the tab closes. */
  session: Store
  check: (type: LedgerActivityType, transactionHash: string) => Promise<LedgerCheck>
  now?: () => Date
  newId?: () => string
  wait?: (milliseconds: number) => Promise<unknown>
}

function parse(text: string | null): Record<string, unknown> {
  try {
    const value = JSON.parse(text ?? 'null')
    return typeof value === 'object' && value !== null ? value : {}
  } catch {
    return {}
  }
}

function isPending(value: unknown): value is PendingTransaction {
  const item = (value ?? {}) as Record<string, unknown>
  return isLedgerActivity(item.type) && isTransactionHash(item.transactionHash) && isUuid(item.sessionId)
    && isActivityWallet(item.wallet) && isUtcTime(item.submittedAt)
}

export function createActivityLog({
  local, session, check,
  now = () => new Date(),
  newId = () => crypto.randomUUID(),
  wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
}: Options) {
  const listeners = new Set<() => void>()

  function read(): ActivityState {
    const { grantedAt } = parse(local.getItem(CONSENT_KEY))
    const { events, pending } = parse(local.getItem(LOG_KEY))
    return {
      consentedAt: isUtcTime(grantedAt) ? grantedAt : null,
      // Each one once, whatever storage was made to hold.
      events: Array.isArray(events) ? events.filter(isActivityEvent).reduce<ActivityEvent[]>(addEvent, []) : [],
      pending: Array.isArray(pending) ? pending.filter(isPending) : [],
    }
  }

  let state = read()
  function reload() {
    state = read()
    // A session ends with its consent, and with the records that name it, in every open tab.
    if (!state.consentedAt || !(state.events.length || state.pending.length)) session.removeItem(SESSION_KEY)
    listeners.forEach((listener) => listener())
  }

  function save(change: Partial<Pick<ActivityState, 'events' | 'pending'>>) {
    const { events, pending } = { ...read(), ...change }
    if (events.length || pending.length) local.setItem(LOG_KEY, JSON.stringify({ events, pending }))
    else local.removeItem(LOG_KEY)
    reload()
  }

  function sessionId() {
    const existing = session.getItem(SESSION_KEY)
    if (isUuid(existing)) return existing
    const created = newId()
    session.setItem(SESSION_KEY, created)
    return created
  }

  /** The transaction as it stands now, or nothing once it is settled or recording is off. */
  function waiting(transactionHash: string) {
    const current = read()
    const item = current.pending.find((entry) => entry.transactionHash === transactionHash)
    return current.consentedAt && item ? { current, item } : null
  }

  async function settle(transactionHash: string) {
    for (let attempt = 0; ; attempt += 1) {
      const before = waiting(transactionHash)
      if (!before) return
      // Horizon being unreachable says nothing about the transaction, so it stays pending.
      const result = await check(before.item.type, transactionHash).catch(() => null)
      // Recording may have been turned off meanwhile, or another tab may have settled this one.
      const after = waiting(transactionHash)
      if (!after) return
      const { current, item } = after
      const pending = current.pending.filter((entry) => entry !== item)
      if (result?.status === 'confirmed') {
        const { type, sessionId: id, wallet } = item
        save({ pending, events: addEvent(current.events, {
          schemaVersion: 1, eventId: newId(), type, time: result.time, sessionId: id, wallet, network: 'testnet', transactionHash,
        }) })
        return
      }
      const expired = now().getTime() - Date.parse(item.submittedAt) > PENDING_LIFETIME_MS
      if (result?.status === 'rejected' || (result?.status === 'pending' && expired)) {
        save({ pending })
        return
      }
      if (attempt >= RETRY_DELAYS_MS.length) return
      await wait(RETRY_DELAYS_MS[attempt])
    }
  }

  return {
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    /** Re-reads storage after another tab changed it. */
    reload,

    /** Starts recording from now on. False when this browser won't let Sweldo save anything. */
    optIn() {
      if (read().consentedAt) return true
      try { local.setItem(CONSENT_KEY, JSON.stringify({ grantedAt: now().toISOString() })) } catch { return false }
      reload()
      return true
    },

    /** Stops recording at once, including transactions still being checked. Saved records stay. */
    optOut() {
      local.removeItem(CONSENT_KEY)
      save({ pending: [] })
    },

    /** Removes every record, and forgets transactions still being checked. Whether anything new is recorded doesn't change. */
    clear() {
      save({ events: [], pending: [] })
    },

    // Recording must never interrupt a payment, so the methods below swallow storage failures.

    walletConnected(kind: WalletKind) {
      try {
        const current = read()
        if (!current.consentedAt) return
        save({ events: addEvent(current.events, {
          schemaVersion: 1, eventId: newId(), type: 'wallet_connected', time: now().toISOString(),
          sessionId: sessionId(), wallet: activityWallet(kind), network: 'testnet',
        }) })
      } catch { /* full or blocked storage */ }
    },

    /** Call with the hash of a signed, submitted transaction. It becomes an event only if the ledger agrees. */
    async transactionSubmitted(type: LedgerActivityType, hash: string, kind: WalletKind) {
      try {
        const transactionHash = hash.toLowerCase()
        const current = read()
        if (!current.consentedAt || !isTransactionHash(transactionHash)) return
        if ([...current.events, ...current.pending].some((item) => item.transactionHash === transactionHash)) return
        save({ pending: [...current.pending, {
          type, transactionHash, sessionId: sessionId(), wallet: activityWallet(kind), submittedAt: now().toISOString(),
        }] })
        await settle(transactionHash)
      } catch { /* full or blocked storage */ }
    },

    /** Checks again for transactions Stellar hadn't confirmed. */
    async resume() {
      const { consentedAt, pending } = read()
      if (!consentedAt) return
      await Promise.all(pending.map((item) => settle(item.transactionHash).catch(() => {})))
    },
  }
}
