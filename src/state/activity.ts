import { useState, useSyncExternalStore } from 'react'
import { activityCsv, activityFileName } from '../lib/activity/csv'
import type { LedgerActivityType } from '../lib/activity/events'
import { checkOnLedger } from '../lib/activity/ledger'
import { createActivityLog } from '../lib/activity/log'
import { reconcile } from '../lib/activity/reconcile'
import { horizonReader } from '../lib/payroll-ledger'
import { downloadCsv } from '../ui/download'

// The browser's one activity log. Providers report to it directly; it decides
// whether anything may be recorded.

function browserStorage(name: 'localStorage' | 'sessionStorage') {
  // Reading the property throws when the browser blocks site data.
  try { return window[name] } catch {
    return { getItem: () => null, setItem: () => { throw new Error('This browser blocks site storage.') }, removeItem: () => {} }
  }
}

const check = (type: LedgerActivityType, transactionHash: string) => checkOnLedger(type, transactionHash, horizonReader())

export const activityLog = createActivityLog({ local: browserStorage('localStorage'), session: browserStorage('sessionStorage'), check })

// Recording can be turned on or off from another tab.
window.addEventListener('storage', activityLog.reload)
void activityLog.resume()

export const useActivityLog = () => useSyncExternalStore(activityLog.subscribe, activityLog.state)

/** `unconfirmed` names the events the last check left out, because Stellar doesn't confirm them. */
export type ExportState = { unconfirmed: string[] } & (
  | { step: 'ready' }
  | { step: 'checking'; checked: number; of: number }
  | { step: 'saved'; records: number; payments: number }
  /** Horizon couldn't be read, so nothing was saved. */
  | { step: 'failed' }
)

/** Saves the log as a CSV file, once Stellar has confirmed every payment in it again. */
export function useActivityExport() {
  const [state, setState] = useState<ExportState>({ step: 'ready', unconfirmed: [] })
  const save = async () => {
    try {
      const { events, unconfirmed } = await reconcile(activityLog.state().events, check,
        (checked, of) => setState((last) => ({ step: 'checking', checked, of, unconfirmed: last.unconfirmed })))
      if (events.length) downloadCsv(activityFileName(new Date()), activityCsv(events))
      setState({
        step: 'saved', records: events.length, payments: events.filter((event) => event.transactionHash).length,
        unconfirmed: unconfirmed.map((event) => event.eventId),
      })
    } catch {
      setState((last) => ({ step: 'failed', unconfirmed: last.unconfirmed }))
    }
  }
  /** Forgets how the last download went, once the records it was about are gone. */
  const reset = () => setState({ step: 'ready', unconfirmed: [] })
  return { state, save: () => { void save() }, reset }
}
