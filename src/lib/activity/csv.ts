import { isLedgerActivity, type ActivityEvent } from './events.ts'

// The log as a spreadsheet: one line per record, with the fields a record holds
// and nothing else. Documented in docs/sprint-2-activity-event-schema.md.

const COLUMNS: [name: string, value: (event: ActivityEvent) => string][] = [
  ['time_utc', (event) => event.time],
  ['event_type', (event) => event.type],
  // A connection is approved in the wallet. Only payments are on the ledger.
  ['confirmed_by', (event) => (isLedgerActivity(event.type) ? 'horizon' : 'wallet')],
  ['transaction_hash', (event) => event.transactionHash ?? ''],
  ['wallet', (event) => event.wallet],
  ['network', (event) => event.network],
  ['session_id', (event) => event.sessionId],
  ['event_id', (event) => event.eventId],
  ['schema_version', (event) => String(event.schemaVersion)],
]
export const CSV_COLUMNS = COLUMNS.map(([name]) => name)

/** No cell needs quoting: the schema only lets IDs, hashes, UTC times and fixed words into a record. */
export function activityCsv(events: ActivityEvent[]) {
  const lines = events.map((event) => COLUMNS.map(([, value]) => value(event)))
  return [CSV_COLUMNS, ...lines].map((cells) => `${cells.join(',')}\r\n`).join('')
}

/** "sweldo-activity-2026-12-24.csv", dated where the person is. */
export function activityFileName(now: Date) {
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0'))
  return `sweldo-activity-${day.join('-')}.csv`
}
