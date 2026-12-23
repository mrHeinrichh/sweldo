import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { StrKey } from '@stellar/stellar-sdk'
import { createBatchSchedule, prepareScheduleProof, readAhead, recordScheduleProof, type ScheduleProof } from '../lib/stellar'
import { SubmissionUncertain } from '../lib/submission'
import { lowFundsTip, payrollCover, type PayrollCover } from '../lib/wallet-funds'
import { preloadWallet, varialIsHere, walletName } from '../lib/wallets'
import { CADENCES, capacity, firstPayday, isNamed, paydays, rollSample, type Cadence } from '../lib/schedule'
import type { RosterImport } from '../lib/roster-import'
import type { NoticeData } from '../ui/Notice'
import { plural } from '../ui/format'
import { activityLog } from './activity'
import { keepPrivate } from './evidence'
import { testSharing } from './sharing'
import { amountString, perPayout, tryUnits } from './amount'
import { explorer, hasRegistry, MAX_OPERATIONS, MAX_PAYOUTS_PER_EMPLOYEE } from './config'
import { useAccount } from './account'
import { friendlyError, resultCodes, wasDeclined } from './errors'
import { noteRegistryRecord, prependSchedules, type PayrollSchedule } from './schedules-store'
import { useWallet, type WalletSession } from './wallet'
import type { TransactionPhase } from '../lib/transaction-progress'

// The "New payroll" form and its one-signature submission. Lives above the
// router so it survives tab switches.

export type PayrollRecipient = {
  id: string
  name: string
  /** The made-up name they opened with. It is their `name` until somebody types another. */
  sampleName?: string
  employee: string
  total: string
}

export type PayrollProof = {
  hash: string
  total: string
  balanceCount: number
  employeeCount: number
  payouts: number
  firstUnlock: Date
  asset: string
}

/** The payroll's record in the Soroban registry. It follows the payroll and never holds it up. */
export type RegistryRecord =
  /** Waiting for a tap. On a phone the wallet would cover the page, so nobody is sent there unasked. */
  | { status: 'offered' }
  | { status: 'approval' | 'recording' | 'declined' | 'failed' }
  | { status: 'recorded'; hash: string; contractId: string }

export type PayrollFormState = {
  recipients: PayrollRecipient[]
  payouts: number
  cadence: Cadence
  firstPaydayIn: number
  firstPaydayAt: Date | null
  submitting: boolean
  transactionPhase?: TransactionPhase
  /** The first payday as it was signed. "Right away" keeps moving until then. */
  signedFirst: Date | null
  notice: NoticeData | null
  lastProof: PayrollProof | null
  registry: RegistryRecord | null
}

/** What still blocks locking, checked without a wallet. */
export type PayrollProblems = { missingAddresses: number; invalidAmounts: number; ownWallet: number; overLimit: boolean }

/** The message shown when an employee's address is the connected wallet's own. */
export const OWN_WALLET_MESSAGE = 'This is your connected wallet. Enter the employee’s own wallet address.'

export type ScheduleChange = { cadence?: Cadence; payouts?: number; firstPaydayIn?: number; firstPaydayAt?: Date | null }

type PayrollFormApi = {
  state: PayrollFormState
  assetLabel: string
  selectAsset: (id: string) => void
  capacity: number
  balanceCount: number
  overOperationLimit: boolean
  totalLockedUnits: bigint
  /** Whether the connected wallet can pay for this payroll. Null until its balance is known. */
  cover: PayrollCover | null
  firstPayday: (now: Date) => Date
  paydays: (now: Date) => Date[]
  /** The paydays as they were signed. None until then. */
  signedPaydays: Date[]
  amountPerPayout: (total: string) => string
  /** Adds a blank person and returns their id. */
  addRecipient: () => string
  removeRecipient: (id: string) => void
  /** Drops people who were added but never filled in. */
  dropBlankRecipients: () => void
  changeRecipient: (id: string, change: Partial<Omit<PayrollRecipient, 'id'>>) => void
  changeSchedule: (change: ScheduleChange) => void
  /** Opens the draft someone already started, or a fresh one with new sample values. */
  startDraft: () => void
  started: boolean
  problems: PayrollProblems
  importRoster: (roster: RosterImport) => void
  dismissNotice: () => void
  /** Gets everything ready that locking needs, so the wallet opens the moment the button is pressed. */
  getReady: (session: WalletSession) => void
  submit: (session: WalletSession) => void
  /** Stops waiting for the wallet. An approval that still arrives is never sent. */
  stopWaiting: () => void
  /** Asks for the registry record's own approval: after a lock on a phone, or again after it didn't work. */
  addToRegistry: () => void
  /** Leaves the record out for now. It can still be added from the receipt. */
  skipRegistry: () => void
}

const newId = () => crypto.randomUUID()
/** A draft counts as started once it holds a typed name or an address; everything before that is sample data. */
const hasStarted = (state: PayrollFormState) => state.lastProof === null && state.recipients.some((row) => row.employee.length > 0 || isNamed(row))
export const hasValidAddress = (recipient: PayrollRecipient) =>
  recipient.employee.length === 56 && StrKey.isValidEd25519PublicKey(recipient.employee)

/**
 * New sample values for every field except the wallet addresses people typed:
 * locking pay to invented keys would strand it after payday.
 */
function rolled(from: PayrollFormState): PayrollFormState {
  const sample = rollSample(from.recipients.length)
  return {
    ...from,
    recipients: from.recipients.map((row, index) => ({ ...row, name: sample.names[index], sampleName: sample.names[index], total: sample.totals[index] })),
    payouts: sample.payouts,
    cadence: sample.cadence,
    firstPaydayIn: sample.firstDelay,
    firstPaydayAt: null,
    notice: null,
  }
}

function initialState(): PayrollFormState {
  // Every visit starts from a fresh random sample.
  return rolled({
    recipients: [{ id: newId(), name: '', employee: '', total: '' }],
    payouts: 4,
    cadence: 'minute',
    firstPaydayIn: 1,
    firstPaydayAt: null,
    submitting: false,
    signedFirst: null,
    notice: null,
    lastProof: null,
    registry: null,
  })
}

type ProofTerms = Omit<Parameters<typeof prepareScheduleProof>[0], 'account'>
/** One press of the lock button, and the registry record that follows it. */
type Attempt = {
  stop: AbortController
  phase: TransactionPhase
  terms: ProofTerms | null
  proof: Promise<ScheduleProof> | null
  proofMadeAt: number
  schedule: PayrollSchedule | null
}

/** A prepared record expires after ten minutes. This leaves time to approve it. */
const PROOF_KEEPS_MS = 4 * 60_000

/** An XLM payroll has no asset to enable, only an amount to cover. */
const NOT_ENOUGH_XLM = 'There isn’t enough XLM in this wallet. Add test XLM, or lower the total.'

/** What became of a payroll that didn't lock. Whether anything moved comes first, because that's what people need to know. */
function notLocked(error: unknown, { tip, native }: { tip: string; native: boolean }): NoticeData {
  if (error instanceof SubmissionUncertain) {
    return { tone: 'error', text: 'We couldn’t reach Stellar to check this payroll. Look at the transaction before you lock it again.', link: explorer.transaction(error.transactionHash), linkLabel: 'Check the transaction' }
  }
  // Saying no in the wallet is a choice, not something that went wrong.
  if (wasDeclined(error)) return { tone: 'info', text: `You didn’t approve it, so nothing was locked.${tip}` }
  const text = native && resultCodes(error)?.operations?.includes('op_underfunded') ? NOT_ENOUGH_XLM : friendlyError(error)
  // A wallet that never answered already says that nothing was sent.
  return { tone: 'error', text: /nothing was sent/i.test(text) ? text : `Nothing was locked. ${text}` }
}

const PayrollFormContext = createContext<PayrollFormApi | null>(null)

export function PayrollFormProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(initialState)
  const { asset, assetCode, assetId, balances, selectAsset: selectAccountAsset } = useAccount()
  const submitting = useRef(false)
  // The connected wallet pays; an employee using it would be paying themselves.
  const { session } = useWallet()
  const employer = session?.address ?? null
  const stateRef = useRef(state)
  stateRef.current = state
  // Before the page can be captured with them on it.
  const names = state.recipients.map((row) => row.name).join('\n')
  useLayoutEffect(() => keepPrivate(names.split('\n')), [names])
  const update = useCallback((change: (previous: PayrollFormState) => PayrollFormState) => {
    setState((previous) => {
      const next = change(previous)
      stateRef.current = next
      return next
    })
  }, [])

  const amountPerPayout = useCallback((total: string) => perPayout(total, stateRef.current.payouts), [])

  const validate = useCallback((session: WalletSession): string | null => {
    const current = stateRef.current
    if (!session.onTestnet) return 'Switch your wallet to Testnet, then reconnect.'
    const rows = current.recipients
    if (rows.some((row) => !hasValidAddress(row))) {
      return 'Every employee needs a valid 56-character Stellar public key (starts with G).'
    }
    if (rows.some((row) => row.employee === session.address)) return 'An employee has your own wallet address. Use their wallet instead.'
    if (rows.some((row) => (tryUnits(row.total) ?? 0n) <= 0n) || current.payouts < 1 || current.payouts > MAX_PAYOUTS_PER_EMPLOYEE) {
      return 'Use positive payroll amounts and 1–50 payouts.'
    }
    if (rows.some((row) => (tryUnits(perPayout(row.total, current.payouts)) ?? 0n) <= 0n)) {
      return `An amount is too small to split into ${current.payouts} payouts.`
    }
    if (rows.length * current.payouts > MAX_OPERATIONS) {
      return 'This batch is too large for one Stellar transaction. Keep employees × payouts at 100 or less.'
    }
    return null
  }, [])

  const attempt = useRef<Attempt | null>(null)

  /** Sees the registry record through, and tells whoever is still looking at this payroll how it's going. */
  const record = useCallback(async (run: Attempt, employer: string, proof: Promise<ScheduleProof>, landed?: Promise<unknown>) => {
    const tell = (registry: RegistryRecord) => { if (attempt.current === run) update((previous) => ({ ...previous, registry })) }
    tell({ status: 'approval' })
    try {
      const { hash, contractId } = await recordScheduleProof(employer, proof, { landed, signal: run.stop.signal, onProgress: (status) => tell({ status }) })
      tell({ status: 'recorded', hash, contractId })
      if (run.schedule) noteRegistryRecord({ ...run.schedule, registryHash: hash, registryContractId: contractId })
    } catch (error) {
      tell({ status: wasDeclined(error) ? 'declined' : 'failed' })
    }
  }, [update])

  const getReady = useCallback((session: WalletSession) => {
    if (submitting.current) return
    preloadWallet(session.kind)
    if (session.onTestnet) readAhead(session.address)
  }, [])

  const submit = useCallback(async (session: WalletSession) => {
    const current = stateRef.current
    if (submitting.current) return
    const problem = validate(session)
    if (problem) {
      update((previous) => ({ ...previous, notice: { tone: 'error', text: problem } }))
      return
    }
    const rows = current.recipients
    const payrollAsset = asset
    const assetLabel = payrollAsset.getCode()
    const { payouts, cadence } = current
    const firstUnlock = firstPayday(new Date(), cadence, current.firstPaydayIn, current.firstPaydayAt)
    const totalLocked = rows.reduce((sum, row) => sum + (tryUnits(row.total) ?? 0n), 0n)
    const run: Attempt = { stop: new AbortController(), phase: 'preparing', terms: null, proof: null, proofMadeAt: 0, schedule: null }
    attempt.current = run
    submitting.current = true
    update((previous) => ({ ...previous, submitting: true, transactionPhase: 'preparing', signedFirst: firstUnlock, notice: null, registry: null }))
    // Varial on this same phone takes over the screen when it's asked for something. Not while money is moving.
    const coversPage = session.kind === 'freighter-mobile' && varialIsHere()
    let landed = ''
    try {
      const locking = createBatchSchedule({
        employer: session.address,
        recipients: rows.map((row) => ({ employee: row.employee, amountPerPayout: perPayout(row.total, payouts) })),
        payouts,
        firstUnlock,
        intervalSeconds: CADENCES[cadence].seconds,
        asset: payrollAsset,
        signal: run.stop.signal,
        onBuilt: ({ hash, balanceIds, account }) => {
          if (!hasRegistry) return
          // The registry keeps the first schedule's terms.
          run.terms = {
            employer: session.address, employee: rows[0].employee, total: amountString(tryUnits(rows[0].total) ?? 0n), asset: assetLabel,
            cadenceSeconds: CADENCES[cadence].seconds, claimableBalanceId: balanceIds[0], payoutTxHash: hash,
          }
          run.proof = prepareScheduleProof({ ...run.terms, account })
          run.proof.catch(() => {})
          run.proofMadeAt = Date.now()
        },
        onProgress: (transactionPhase) => {
          run.phase = transactionPhase
          if (attempt.current !== run) return
          update((previous) => ({ ...previous, transactionPhase }))
          // Its approval fits in the seconds the ledger needs anyway.
          if (transactionPhase === 'submitting' && run.proof && !coversPage) void record(run, session.address, run.proof, locking)
        },
      })
      const result = await locking
      landed = result.hash
      void activityLog.transactionSubmitted('schedule_funding_confirmed', result.hash, session.kind)
      testSharing.submitted('payroll', result.hash, session.kind)
      const createdAt = new Date().toISOString()
      const schedules: PayrollSchedule[] = rows.map((row, index) => ({
        id: newId(),
        employee: row.employee,
        name: row.name.trim() || 'Team member',
        total: amountString(tryUnits(row.total) ?? 0n),
        tranches: payouts,
        asset: assetLabel,
        createdAt,
        hash: result.hash,
        employer: session.address,
        balanceIds: result.balanceIds.slice(index * payouts, (index + 1) * payouts),
        firstUnlock: firstUnlock.toISOString(),
        intervalSeconds: CADENCES[cadence].seconds,
        revocable: true,
      }))
      run.schedule = schedules[0]
      prependSchedules(schedules, result.balanceIds)
      update((previous) => ({
        ...previous,
        submitting: false,
        registry: run.terms && coversPage ? { status: 'offered' } : previous.registry,
        lastProof: {
          hash: result.hash,
          total: amountString(totalLocked),
          balanceCount: rows.length * payouts,
          employeeCount: rows.length,
          payouts,
          firstUnlock,
          asset: assetLabel,
        },
        notice: {
          tone: 'success',
          text: `Payroll locked for ${rows.length} ${plural(rows.length, 'employee')}. You can cancel future payouts until each payday.`,
          link: explorer.transaction(result.hash),
          linkLabel: 'View payroll transaction',
        },
      }))
    } catch (error) {
      // Someone who stopped waiting is already back at the review.
      if (attempt.current !== run) return
      attempt.current = null
      // Once it's in, no other trouble makes it any less locked.
      const notice: NoticeData = landed
        ? { tone: 'caution', text: 'Your payroll is locked. Something went wrong afterwards, so look at the transaction and don’t lock it again.', link: explorer.transaction(landed), linkLabel: 'View payroll transaction' }
        : notLocked(error, { tip: lowFundsTip(session.kind, balances), native: payrollAsset.isNative() })
      update((previous) => ({ ...previous, submitting: false, registry: null, notice }))
    } finally {
      if (attempt.current === run || attempt.current === null) submitting.current = false
    }
  }, [update, validate, asset, balances, record])

  const stopWaiting = useCallback(() => {
    const run = attempt.current
    if (!submitting.current || !run || (run.phase !== 'preparing' && run.phase !== 'approval')) return
    run.stop.abort()
    attempt.current = null
    submitting.current = false
    update((previous) => ({
      ...previous, submitting: false, registry: null,
      notice: { tone: 'info', text: `Nothing was locked. If ${session ? walletName(session.kind) : 'your wallet'} is still asking, you can close it.` },
    }))
  }, [update, session])

  const addToRegistry = useCallback(() => {
    const run = attempt.current
    const status = stateRef.current.registry?.status
    if (!run?.terms || (status !== 'offered' && status !== 'declined' && status !== 'failed')) return
    // The one prepared with the payroll opens the wallet at once.
    if (status === 'failed' || !run.proof || Date.now() - run.proofMadeAt > PROOF_KEEPS_MS) {
      run.proof = prepareScheduleProof(run.terms)
      run.proofMadeAt = Date.now()
    }
    void record(run, run.terms.employer, run.proof)
  }, [record])

  const skipRegistry = useCallback(() => {
    if (stateRef.current.registry?.status === 'offered') update((previous) => ({ ...previous, registry: { status: 'declined' } }))
  }, [update])

  const api = useMemo<PayrollFormApi>(() => {
    const balanceCount = state.recipients.length * state.payouts
    const totalLockedUnits = state.recipients.reduce((sum, row) => sum + (tryUnits(row.total) ?? 0n), 0n)
    // Once signed, the paydays are the ones that were signed.
    const signed = state.submitting || state.lastProof ? state.signedFirst : null
    const firstFrom = (now: Date) => signed ?? firstPayday(now, state.cadence, state.firstPaydayIn, state.firstPaydayAt)
    return {
      state,
      started: hasStarted(state),
      assetLabel: assetCode,
      selectAsset: (id) => {
        if (submitting.current || id === assetId || !selectAccountAsset(id)) return
        update((previous) => ({ ...previous, notice: null, lastProof: null }))
      },
      capacity: capacity(state.recipients.length),
      balanceCount,
      overOperationLimit: balanceCount > MAX_OPERATIONS,
      totalLockedUnits,
      cover: balances && payrollCover(balances, { total: totalLockedUnits, paydays: balanceCount, native: asset.isNative() }),
      firstPayday: firstFrom,
      paydays: (now) => paydays(firstFrom(now), state.cadence, state.payouts),
      signedPaydays: signed ? paydays(signed, state.cadence, state.payouts) : [],
      amountPerPayout,
      addRecipient: () => {
        const id = newId()
        update((previous) => ({ ...previous, recipients: [...previous.recipients, { id, name: '', employee: '', total: '' }] }))
        return id
      },
      removeRecipient: (id) => update((previous) => (previous.recipients.length === 1 ? previous : { ...previous, recipients: previous.recipients.filter((row) => row.id !== id) })),
      dropBlankRecipients: () => update((previous) => {
        const filled = previous.recipients.filter((row) => row.name.trim() || row.employee || row.total)
        return filled.length === 0 || filled.length === previous.recipients.length ? previous : { ...previous, recipients: filled }
      }),
      changeRecipient: (id, change) => update((previous) => ({
        ...previous,
        recipients: previous.recipients.map((row) => (row.id === id
          ? { ...row, ...change, ...(change.employee !== undefined ? { employee: change.employee.trim() } : {}) }
          : row)),
      })),
      changeSchedule: (change) => update((previous) => ({
        ...previous,
        cadence: change.cadence ?? previous.cadence,
        payouts: change.payouts !== undefined ? Math.max(1, Math.min(999, change.payouts)) : previous.payouts,
        firstPaydayIn: change.firstPaydayIn !== undefined ? Math.max(0, Math.min(9999, change.firstPaydayIn)) : previous.firstPaydayIn,
        // Choosing "in N intervals" replaces a picked date unless a new date comes with it.
        firstPaydayAt: change.firstPaydayAt !== undefined ? change.firstPaydayAt : change.firstPaydayIn !== undefined ? null : previous.firstPaydayAt,
      })),
      startDraft: () => update((previous) => {
        if (previous.submitting) return previous
        // Someone who stepped out half way finds their answers where they left them.
        if (hasStarted(previous)) return { ...previous, notice: null }
        return { ...rolled({ ...previous, recipients: [{ id: newId(), name: '', employee: '', total: '' }] }), signedFirst: null, lastProof: null, registry: null }
      }),
      problems: {
        missingAddresses: state.recipients.filter((row) => !hasValidAddress(row)).length,
        invalidAmounts: state.recipients.filter((row) => (tryUnits(row.total) ?? 0n) <= 0n
          || (tryUnits(perPayout(row.total, state.payouts)) ?? 0n) <= 0n).length,
        ownWallet: employer ? state.recipients.filter((row) => row.employee === employer).length : 0,
        overLimit: balanceCount > MAX_OPERATIONS,
      },
      importRoster: (roster) => update((previous) => previous.submitting ? previous : ({
        ...previous, recipients: roster.rows.map((row) => ({ ...row, id: newId() })),
        // A bigger team leaves room for fewer paydays in one signature.
        payouts: Math.min(previous.payouts, capacity(roster.rows.length)),
        cadence: roster.cadence, notice: null, lastProof: null,
      })),
      dismissNotice: () => update((previous) => ({ ...previous, notice: null })),
      getReady,
      submit: (session) => { void submit(session) },
      stopWaiting,
      addToRegistry,
      skipRegistry,
    }
  }, [state, amountPerPayout, update, getReady, submit, stopWaiting, addToRegistry, skipRegistry, employer, asset, assetCode, assetId, balances, selectAccountAsset])

  return <PayrollFormContext.Provider value={api}>{children}</PayrollFormContext.Provider>
}

export function usePayrollForm() {
  const value = useContext(PayrollFormContext)
  if (!value) throw new Error('usePayrollForm needs a PayrollFormProvider.')
  return value
}
