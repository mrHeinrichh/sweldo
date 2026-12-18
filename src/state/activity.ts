import { useSyncExternalStore } from 'react'
import { checkOnLedger } from '../lib/activity/ledger'
import { createActivityLog } from '../lib/activity/log'
import { horizonReader } from '../lib/payroll-ledger'

// The browser's one activity log. Providers report to it directly; it decides
// whether anything may be recorded.

function browserStorage(name: 'localStorage' | 'sessionStorage') {
  // Reading the property throws when the browser blocks site data.
  try { return window[name] } catch {
    return { getItem: () => null, setItem: () => { throw new Error('This browser blocks site storage.') }, removeItem: () => {} }
  }
}

export const activityLog = createActivityLog({
  local: browserStorage('localStorage'),
  session: browserStorage('sessionStorage'),
  check: (type, transactionHash) => checkOnLedger(type, transactionHash, horizonReader()),
})

// Recording can be turned on or off from another tab.
window.addEventListener('storage', activityLog.reload)
void activityLog.resume()

export const useActivityLog = () => useSyncExternalStore(activityLog.subscribe, activityLog.state)
