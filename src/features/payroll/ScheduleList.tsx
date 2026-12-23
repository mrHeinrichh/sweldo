import { useEffect, useId, useState } from 'react'
import { Check, ChevronDown, RefreshCw, Search, Undo2 } from 'lucide-react'
import { formatMoney } from '../../state/amount'
import { explorer } from '../../state/config'
import { useSchedules } from '../../state/schedules'
import type { PayrollPayout, PayrollSchedule } from '../../state/schedules-store'
import { useWallet } from '../../state/wallet'
import { walletName } from '../../lib/wallets/names'
import { Button, IconButton } from '../../ui/Button'
import { AlertDialog } from '../../ui/Dialog'
import { ExternalLink } from '../../ui/ExternalLink'
import { formatDateTime, formatDay, plural } from '../../ui/format'
import { useNow, useWide } from '../../ui/hooks'
import { KeyText } from '../../ui/KeyText'
import { AnimatedNotice, Collapse } from '../../ui/Notice'
import { PayrollPaper, PunchSlot } from '../../ui/Paper'
import { ActivityProgress, TransactionActivity } from '../../ui/ActivityProgress'
import { OpenSlip } from '../../ui/Stage'

/** Shown before "Show all", so a long history doesn't bury the page. */
const FIRST_FEW = 5

/** What just happened to a past payroll, or is happening to it now. */
export function ScheduleNotices() {
  const schedules = useSchedules()
  const { session } = useWallet()
  return (
    <>
      <AnimatedNotice data={schedules.notice} />
      {schedules.cancellingId && <TransactionActivity phase={schedules.transactionPhase ?? 'preparing'} title="Returning future payouts" wallet={session ? walletName(session.kind) : undefined} />}
    </>
  )
}

/** Payrolls already locked, read back from public Stellar Testnet history. One opens at a time. */
export function ScheduleList() {
  const schedules = useSchedules()
  const wide = useWide()
  const [open, setOpen] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const count = schedules.schedules.length
  const shown = all ? schedules.schedules : schedules.schedules.slice(0, FIRST_FEW)
  const refresh = schedules.address && <IconButton icon={<RefreshCw />} label="Check the ledger again" loading={schedules.loading} onClick={schedules.refresh} size={44} />
  const empty = schedules.balancesLoaded ? 'No payrolls yet from this wallet.' : 'Connect your wallet and the ones you’ve locked show up here.'
  const lines = count > 0 && (
    <>
      {shown.map((schedule) => (
        <ScheduleLine key={schedule.id} schedule={schedule} open={open === schedule.id} onToggle={() => setOpen(open === schedule.id ? null : schedule.id)} />
      ))}
      {count > shown.length && <button type="button" className="past-more" onClick={() => setAll(true)}>Show all {count} payrolls</button>}
    </>
  )

  return (
    <section className="past" aria-labelledby="past-title">
      {wide ? (
        <OpenSlip header={<><h2 id="past-title" className="t-title m0">Past payrolls</h2>{refresh}</>}>
          {lines || (
            <>
              <p role="status" className="past-empty">{schedules.loading ? 'Reading your payrolls from Stellar…' : empty}</p>
              {Array.from({ length: 4 }, (_, index) => <div key={index} className="slip-line" aria-hidden />)}
            </>
          )}
        </OpenSlip>
      ) : (
        <>
          <div className="past-head"><h2 id="past-title" className="past-title">Past payrolls</h2>{refresh}</div>
          <ScheduleNotices />
          {schedules.loading && !count && <ActivityProgress title="Reading payroll history" steps={['Read your payrolls', 'Check every payday']} current={0} detail="Straight from the Stellar ledger, so it’s the same on any device." />}
          {lines && <PayrollPaper>{lines}</PayrollPaper>}
          {!count && !schedules.loading && <p role="status" className="past-empty">{empty}</p>}
        </>
      )}
      <Lookup />
    </section>
  )
}

/** Anyone's payroll is public on Stellar, so any employer address can be looked up. */
function Lookup() {
  const schedules = useSchedules()
  const { session } = useWallet()
  const [asked, setAsked] = useState(false)
  const [address, setAddress] = useState('')
  useEffect(() => { setAddress(schedules.address === session?.address ? '' : schedules.address ?? '') }, [schedules.address, session?.address])

  if (!asked) return <div className="past-lookup"><Button label="Look up an employer" icon={<Search />} tone="quiet" onClick={() => setAsked(true)} /></div>
  return (
    <form className="past-lookup-form" onSubmit={(event) => { event.preventDefault(); schedules.inspect(address) }}>
      <label className="field">
        <span className="t-label">Employer’s wallet address</span>
        <span className="input-box"><input autoFocus value={address} onChange={(event) => setAddress(event.target.value)} placeholder="G…" spellCheck={false} autoComplete="off" /></span>
      </label>
      <Button type="submit" label="Look up" tone="secondary" loading={schedules.loading} disabled={!address.trim() || schedules.cancellingId !== null} />
      {schedules.checkedAt && <p className="t-caption past-checked">Checked {formatDateTime(new Date(schedules.checkedAt))}</p>}
    </form>
  )
}

/** The one thing worth knowing about a payroll before opening it. */
function standing(schedule: PayrollSchedule, now: Date) {
  const payouts = schedule.payouts ?? []
  const next = payouts.filter((payout) => payout.active && Date.parse(payout.unlockAt) > now.getTime())
    .sort((a, b) => Date.parse(a.unlockAt) - Date.parse(b.unlockAt))[0]
  if (next) return `Next payday ${formatDay(new Date(next.unlockAt))}`
  if (payouts.some((payout) => payout.active)) return 'Waiting to be claimed'
  if (payouts.length > 0 && payouts.every((payout) => payout.status === 'claimed')) return 'All claimed'
  if (schedule.cancelledAt || payouts.some((payout) => payout.status === 'cancelled')) return 'Cancelled'
  return `Locked ${formatDay(new Date(schedule.createdAt))}`
}

function ScheduleLine({ schedule, open, onToggle }: { schedule: PayrollSchedule; open: boolean; onToggle: () => void }) {
  const now = useNow()
  const details = useId()
  const [fresh] = useState(() => Date.now() - Date.parse(schedule.createdAt) < 4000)
  return (
    <div className={`past-line ${fresh ? 'is-new' : ''}`}>
      <button type="button" className="past-line-button" aria-expanded={open} aria-controls={details} onClick={onToggle}>
        <span className="past-line-text">
          <span className="t-subtitle">{schedule.name}</span>
          <span className="t-body-sm">{standing(schedule, now)}</span>
        </span>
        <span className="t-figures past-line-total">{formatMoney(schedule.total)} {schedule.asset}</span>
        <ChevronDown size={20} className={open ? 'open' : ''} />
      </button>
      <Collapse open={open}>
        <div id={details} className="past-details">
          {open && (
            <>
              <KeyText value={schedule.employee} edge={8} />
              <PayoutStatusList schedule={schedule} now={now} />
              <ScheduleControl schedule={schedule} now={now} />
              <ExternalLink href={explorer.transaction(schedule.hash)} label="View payroll transaction" />
            </>
          )}
        </div>
      </Collapse>
    </div>
  )
}

function payoutLabel(payout: PayrollPayout, now: Date) {
  if (payout.active) return Date.parse(payout.unlockAt) > now.getTime() ? 'Locked' : 'Ready to claim'
  return { claimed: 'Claimed', cancelled: 'Cancelled', unknown: 'Unverified', scheduled: 'Locked', claimable: 'Ready to claim' }[payout.status]
}

function PayoutStatusList({ schedule, now }: { schedule: PayrollSchedule; now: Date }) {
  if (!schedule.payouts) return null
  return (
    <ol className="past-payouts">
      {schedule.payouts.map((payout) => {
        const label = payoutLabel(payout, now)
        return (
          <li key={payout.balanceId}>
            <PunchSlot state={payout.status === 'claimed' ? 'punched' : label === 'Ready to claim' ? 'ready' : 'locked'} />
            <span className="past-payout-text">
              <span className="t-figures">{formatMoney(payout.amount)} {schedule.asset}</span>
              <span className="t-caption">{formatDateTime(new Date(payout.unlockAt))}</span>
            </span>
            <span className="past-payout-proof">
              <span className={`t-caption ledger-status ${payout.status}`}>{label}</span>
              {payout.settlementHash
                ? <ExternalLink href={explorer.transaction(payout.settlementHash)} label={payout.status === 'cancelled' ? 'Cancellation' : 'Claim'} small />
                : <ExternalLink href={explorer.claimableBalance(payout.balanceId)} label="On-chain" small />}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** The cancellation status line, re-evaluated every second. */
function ScheduleControl({ schedule, now }: { schedule: PayrollSchedule; now: Date }) {
  const schedules = useSchedules()
  const { session } = useWallet()
  const [confirming, setConfirming] = useState<number | null>(null)
  const remaining = schedules.cancellableFor(schedule, now)
  const cancelled = !!schedule.cancelledAt

  let content
  let contentKey: string
  if (!schedule.revocable) {
    contentKey = 'original'
    content = <Status text="This payroll was locked without a way to cancel." />
  } else if (!schedules.balancesLoaded) {
    contentKey = 'checking'
    content = <Status text={schedules.loading ? 'Checking payouts on Stellar…' : 'Refresh to see what can still be cancelled.'} />
  } else if (!session) {
    contentKey = 'connect'
    content = <Status text="Connect the employer’s wallet to manage this payroll." />
  } else if (schedule.employer !== session.address) {
    contentKey = 'other'
    content = <Status text="Connect the wallet that paid for this payroll to manage it." />
  } else if (!session.onTestnet) {
    contentKey = 'network'
    content = <Status text="Switch the employer’s wallet to Testnet, then reconnect." />
  } else if (remaining.length > 0) {
    contentKey = `remaining${remaining.length}`
    content = (
      <div className="schedule-control-wrap">
        <Status text={`${remaining.length} ${plural(remaining.length, 'payday')} can still be cancelled.`} />
        <Button
          label="Cancel the rest"
          icon={<Undo2 />}
          tone="danger"
          loading={schedules.cancellingId === schedule.id}
          disabled={schedules.cancellingId !== null}
          onClick={() => setConfirming(remaining.length)}
        />
      </div>
    )
  } else {
    contentKey = 'done'
    content = (
      <div className="schedule-control-wrap">
        <Status text={cancelled ? `${schedule.cancelledPayouts} ${plural(schedule.cancelledPayouts ?? 0, 'payday')} returned to you. Nothing left to cancel.` : 'Every payday here has arrived, so nothing can be cancelled.'} icon={cancelled ? <Check size={14} /> : undefined} />
        {schedule.cancelHash && <ExternalLink href={explorer.transaction(schedule.cancelHash)} label="Cancellation proof" small />}
      </div>
    )
  }

  return (
    <div className={`schedule-control ${cancelled ? 'cancelled' : ''}`}>
      <div key={contentKey} className="schedule-control-content">{content}</div>
      {schedule.registryContractId && (
        <ExternalLink href={explorer.contract(schedule.registryContractId)} label="Recorded in the Soroban payroll registry" small className="schedule-registry" />
      )}
      {confirming !== null && session && (
        <AlertDialog
          title={`Cancel future payouts for ${schedule.name}?`}
          body={`Sweldo re-checks all ${confirming} eligible ${plural(confirming, 'payout')} on Stellar, then returns ${confirming === 1 ? 'it' : 'them'} to your wallet. Payouts at or past payday stay with the employee.`}
          onClose={() => setConfirming(null)}
          actions={(
            <>
              <Button label={`Cancel ${confirming} ${plural(confirming, 'payout')}`} tone="danger" className="is-filled" large onClick={() => { setConfirming(null); schedules.cancel(schedule, session) }} />
              <Button label="Keep payroll" tone="quiet" large onClick={() => setConfirming(null)} />
            </>
          )}
        />
      )}
    </div>
  )
}

function Status({ text, icon }: { text: string; icon?: React.ReactNode }) {
  return (
    <span className="schedule-status t-caption">
      {icon}
      <span>{text}</span>
    </span>
  )
}
