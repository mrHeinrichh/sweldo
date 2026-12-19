import { useSyncExternalStore } from 'react'
import { activityWallet } from '../lib/activity/events'
import { checkOnLedger } from '../lib/activity/ledger'
import { explorer } from '../lib/explorer'
import { horizonReader } from '../lib/payroll-ledger'
import { createTestSharing, filledForm, receiptHash, type SaveResult, type SharedMessage, type SharedReceipt } from '../lib/sharing/share'
import type { WalletKind } from '../lib/wallets'

// The browser's one shared test. Both addresses are set when Sweldo is built:
// without the first, nobody is asked to share and nothing is ever sent.

const saveUrl = import.meta.env.VITE_TEST_SAVE_URL?.trim() ?? ''
const formUrl = import.meta.env.VITE_TEST_FORM_URL?.trim() ?? ''

function browserStorage() {
  // Reading the property throws when the browser blocks site data.
  try { return window.localStorage } catch {
    return { getItem: () => null, setItem: () => { throw new Error('This browser blocks site storage.') }, removeItem: () => {} }
  }
}

async function send(message: SharedMessage): Promise<SaveResult> {
  // Plain text, because the script can't answer the permission check browsers make first for JSON.
  const response = await fetch(saveUrl, { method: 'POST', body: JSON.stringify(message), signal: AbortSignal.timeout(30_000) })
  const { result } = await response.json() as { result?: SaveResult }
  return result === 'saved' || result === 'refused' ? result : 'again'
}

const sharing = createTestSharing({
  local: browserStorage(),
  send,
  alone: (work) => navigator.locks ? navigator.locks.request('sweldo-test-sharing', work) : work(),
})

if (saveUrl) {
  // Agreeing, starting over and sending can happen in another tab.
  window.addEventListener('storage', sharing.reload)
  window.addEventListener('online', sharing.resume)
  sharing.resume()
}

export const testSharing = {
  ...sharing,
  /** Whether this build asks people to share their test. */
  required: saveUrl !== '',
  /** Nothing may connect until this person has agreed. */
  needsAgreement: () => saveUrl !== '' && sharing.state() === null,
  connected: (kind: WalletKind) => sharing.connected(activityWallet(kind)),
  submitted: (kind: 'payroll' | 'claim', hash: string, wallet: WalletKind) => sharing.submitted(kind, hash, activityWallet(wallet)),
}

export type PasteResult = 'added' | 'no link' | 'already here' | 'not on Stellar' | 'not ours'

/** Adds a pasted Stellar link, once Stellar says it is a payroll or a claim. */
export async function pasteReceipt(text: string): Promise<PasteResult> {
  const hash = receiptHash(text)
  if (!hash) return 'no link'
  if (sharing.state()?.receipts.some((item) => item.hash === hash)) return 'already here'
  try {
    const read = horizonReader()
    const payroll = await checkOnLedger('schedule_funding_confirmed', hash, read)
    if (payroll.status === 'pending') return 'not on Stellar'
    if (payroll.status !== 'confirmed') {
      const claim = await checkOnLedger('worker_claim_confirmed', hash, read)
      if (claim.status !== 'confirmed') return 'not ours'
    }
    sharing.pasted(hash, payroll.status === 'confirmed' ? 'payroll' : 'claim')
  } catch {
    // Stellar can't be asked right now. The script that saves the test checks it again.
    sharing.pasted(hash, 'pasted')
  }
  return 'added'
}

/** The shared test, or null until someone agrees. */
export const useSharedTest = () => useSyncExternalStore(testSharing.subscribe, testSharing.state)

/** The Google Form with the Stellar links already in it, or null when this build has no form. */
export const formWith = (receipts: Pick<SharedReceipt, 'hash' | 'kind'>[]) => formUrl ? filledForm(formUrl, receipts, explorer.transaction) : null
