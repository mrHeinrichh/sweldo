import type { WalletKind } from '../wallets/types.ts'

// What an opt-in activity record may hold, and nothing else. A record with any
// other field is rejected, so a name, email, wallet address or key can't end up
// in the log or an export. Documented in docs/sprint-2-activity-event-schema.md.

export const ACTIVITY_TYPES = ['wallet_connected', 'schedule_funding_confirmed', 'worker_claim_confirmed'] as const
export type ActivityType = (typeof ACTIVITY_TYPES)[number]
/** Recorded only once Stellar confirms the transaction. */
export type LedgerActivityType = Exclude<ActivityType, 'wallet_connected'>

export const ACTIVITY_WALLETS = ['varial-extension', 'varial-app', 'xbull'] as const
export type ActivityWallet = (typeof ACTIVITY_WALLETS)[number]

export type ActivityEvent = {
  schemaVersion: 1
  /** Random ID for this record. */
  eventId: string
  type: ActivityType
  /** UTC. Funding and claims use the time their ledger closed. */
  time: string
  /** Random ID for one browser session. It is not derived from a wallet or a person. */
  sessionId: string
  wallet: ActivityWallet
  network: 'testnet'
  /** Funding and claims only. */
  transactionHash?: string
}

const PUBLIC_WALLET_NAMES: Record<WalletKind, ActivityWallet> = {
  // The app's saved sessions still use Freighter, Varial's former name.
  'freighter-extension': 'varial-extension',
  'freighter-mobile': 'varial-app',
  xbull: 'xbull',
}
export const activityWallet = (kind: WalletKind) => PUBLIC_WALLET_NAMES[kind]

const FIELDS = ['schemaVersion', 'eventId', 'type', 'time', 'sessionId', 'wallet', 'network', 'transactionHash']
const oneOf = (values: readonly string[], value: unknown) => typeof value === 'string' && values.includes(value)
const matches = (pattern: RegExp, value: unknown): value is string => typeof value === 'string' && pattern.test(value)

export const isUuid = (value: unknown): value is string => matches(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, value)
export const isTransactionHash = (value: unknown): value is string => matches(/^[0-9a-f]{64}$/, value)
export const isUtcTime = (value: unknown): value is string => (
  matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/, value) && Number.isFinite(Date.parse(value))
)
export const isActivityWallet = (value: unknown): value is ActivityWallet => oneOf(ACTIVITY_WALLETS, value)
export const isLedgerActivity = (value: unknown): value is LedgerActivityType => oneOf(ACTIVITY_TYPES, value) && value !== 'wallet_connected'

export function isActivityEvent(value: unknown): value is ActivityEvent {
  if (typeof value !== 'object' || value === null) return false
  const event = value as Record<string, unknown>
  return Object.keys(event).every((field) => FIELDS.includes(field))
    && event.schemaVersion === 1
    && isUuid(event.eventId)
    && isUuid(event.sessionId)
    && isUtcTime(event.time)
    && isActivityWallet(event.wallet)
    && event.network === 'testnet'
    && (isLedgerActivity(event.type)
      ? isTransactionHash(event.transactionHash)
      : event.type === 'wallet_connected' && event.transactionHash === undefined)
}

/** What one record looks like. Shown before anyone turns recording on; it is not real activity. */
export const SAMPLE_EVENT: ActivityEvent = {
  schemaVersion: 1,
  eventId: '5e0c7a52-8d41-4f6b-9a3e-2b7d10c4f8a6',
  type: 'schedule_funding_confirmed',
  time: '2026-12-17T04:30:05.000Z',
  sessionId: 'c2f1b6d8-03a9-4e57-8b1c-6d9e4a7f2035',
  wallet: 'varial-extension',
  network: 'testnet',
  transactionHash: '0123456789abcdef'.repeat(4),
}

/** Adds a valid event once. A repeated event ID or transaction hash changes nothing. */
export function addEvent(events: ActivityEvent[], event: ActivityEvent): ActivityEvent[] {
  const repeated = events.some((item) => item.eventId === event.eventId
    || (event.transactionHash !== undefined && item.transactionHash === event.transactionHash))
  return repeated || !isActivityEvent(event) ? events : [...events, event]
}
