import type { ActivityEvent, ActivityType } from './events.ts'

export type ActivitySummary = { payrolls: number; claims: number; connections: number; sessions: number }

/**
 * Four counts that are never added together. Stellar confirmed the payrolls and the claims. A connection was approved
 * in a wallet, and a session is one browser tab, so neither says how many people there were.
 */
export function summarize(events: ActivityEvent[]): ActivitySummary {
  const count = (type: ActivityType) => events.filter((event) => event.type === type).length
  return {
    payrolls: count('schedule_funding_confirmed'),
    claims: count('worker_claim_confirmed'),
    connections: count('wallet_connected'),
    sessions: new Set(events.map((event) => event.sessionId)).size,
  }
}
