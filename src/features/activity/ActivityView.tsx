import { useId, useState } from 'react'
import { ChevronDown, Download, Wallet } from 'lucide-react'
import { ACTIVITY_TYPES, SAMPLE_EVENT, type ActivityEvent, type ActivityType, type ActivityWallet } from '../../lib/activity/events'
import type { ActivityState } from '../../lib/activity/log'
import { explorer } from '../../lib/explorer'
import type { ExportState } from '../../state/activity'
import { Button } from '../../ui/Button'
import { ExternalLink } from '../../ui/ExternalLink'
import { formatDateTime, plural } from '../../ui/format'
import { useWide } from '../../ui/hooks'
import { KeyText } from '../../ui/KeyText'
import { AnimatedNotice, Collapse } from '../../ui/Notice'
import { PayrollPaper, PunchSlot, type PunchState } from '../../ui/Paper'
import { Question } from '../../ui/Question'
import { OpenSlip, Stage } from '../../ui/Stage'
import { FileLine } from './FileLine'
import { Tally } from './Tally'
import './activity.css'

/** What can be recorded, in the words the app's own buttons use, and when. */
const KINDS: Record<ActivityType, { title: string; when: string }> = {
  wallet_connected: { title: 'Wallet connected', when: 'Once you approve it' },
  schedule_funding_confirmed: { title: 'Payroll locked', when: 'Once Stellar confirms it' },
  worker_claim_confirmed: { title: 'Pay claimed', when: 'Once Stellar confirms it' },
}
const WALLETS: Record<ActivityWallet, string> = { 'varial-extension': 'Varial extension', 'varial-app': 'Varial app', xbull: 'xBull' }

/**
 * The activity log, asked as one question. The slip always shows what the
 * answer means: slots are empty while the log is off, ringed while it is
 * waiting for something to record, and punched once it has.
 */
export function ActivityView({ state, connected, connecting, blocked, shared, file, onTurnOn, onTurnOff, onConnect, onDownload, onClear, onLeave }: {
  state: ActivityState
  connected: boolean
  connecting?: boolean
  /** This browser wouldn't save the answer. */
  blocked?: boolean
  /** People also share their test with the Sweldo team. That is separate from this log. */
  shared?: boolean
  /** Where saving the records as a file has got to. */
  file: ExportState
  onTurnOn: () => void
  onTurnOff: () => void
  onConnect: () => void
  onDownload: () => void
  /** Asks first, then removes every record. */
  onClear: () => void
  onLeave: () => void
}) {
  const { events, pending } = state
  const wide = useWide()
  const on = state.consentedAt !== null
  /** Payments Stellar turned out not to have. They stay in view, but they don't count. */
  const left = new Set(file.unconfirmed)
  const counted = events.filter((event) => !left.has(event.eventId)).length
  const count = `${counted} ${plural(counted, 'record')}`
  const payments = events.some((event) => event.transactionHash)
  // While the log is on and holds no payment yet, what comes next is making one. After that, it's taking the records along.
  const downloads = events.length > 0 && (payments || !on)

  const title = on ? 'Your activity log is on.' : events.length ? 'Your activity log is off.' : 'Keep a record of your test?'
  // Not while they're being checked for a download: that file would hold what was just cleared.
  const clear = <button type="button" className="sw-link log-clear" disabled={file.step === 'checking'} onClick={onClear}>{plural(events.length, 'Clear it', 'Clear them')}</button>
  let help
  if (on && events.length) help = <>{count} so far, kept only in this browser. {clear}</>
  else if (on) help = pending.length ? 'Your first record is on its way.' : 'Connect a wallet, lock a payroll or claim your pay, and it’s recorded here.'
  else if (events.length) help = <>Nothing new is recorded. Your {count} {plural(counted, 'is', 'are')} still in this browser. {clear}</>
  else if (shared) help = 'This log is yours and stays in this browser. It never holds your name, email, wallet address or recovery phrase. The test you share with the Sweldo team is separate.'
  else help = 'Sweldo records three things, only in this browser. Never your name, email, wallet address or recovery phrase.'

  return (
    <Stage paper={<Records state={state} left={left} />}>
      <div className="stage-main log-view"><Question
        id={on ? 'on' : 'off'}
        direction={on ? 1 : -1}
        plain
        title={title}
        help={help}
        notice={<AnimatedNotice data={blocked ? { tone: 'error', text: 'This browser is blocking site storage, so nothing can be recorded. Allow it for this site, then try again.' } : null} />}
        detail={downloads ? <FileLine file={file} payments={payments} /> : on ? undefined : 'It also keeps Stellar receipts, which publicly show wallets and amounts.'}
        actions={downloads
          ? (
            <>
              <Button label="Download as CSV" icon={<Download />} large loading={file.step === 'checking'} onClick={onDownload} />
              <Button label={on ? 'Turn it off' : 'Turn it on'} tone="quiet" large onClick={on ? onTurnOff : onTurnOn} />
            </>
          )
          : on
            ? (
              <>
                {connected || events.length || pending.length
                  ? <Button label="Done" large onClick={onLeave} />
                  : <Button label="Connect wallet" icon={<Wallet />} large loading={connecting} onClick={onConnect} />}
                <Button label="Turn it off" tone="quiet" large onClick={onTurnOff} />
              </>
            )
            : (
              <>
                <Button label="Turn on the activity log" large onClick={onTurnOn} />
                <Button label="Not now" tone="quiet" large onClick={onLeave} />
              </>
            )}
      >
        {!wide && <Records state={state} left={left} />}
      </Question></div>
    </Stage>
  )
}

type Line = { key: string; type: ActivityType; slot: PunchState; note: string; record?: ActivityEvent; sample?: boolean }

/** Newest first. Until there is something to show, the three things that can be recorded. */
function linesOf({ consentedAt, events, pending }: ActivityState, left: Set<string>): Line[] {
  if (!events.length && !pending.length) {
    return ACTIVITY_TYPES.map((type) => ({
      key: type, type, slot: consentedAt ? 'ready' : 'locked', note: KINDS[type].when, sample: true,
      record: { ...SAMPLE_EVENT, type, transactionHash: type === 'wallet_connected' ? undefined : SAMPLE_EVENT.transactionHash },
    }))
  }
  return [
    ...events.map((record): Line => ({
      key: record.transactionHash ?? record.eventId, type: record.type, record,
      ...(left.has(record.eventId)
        ? { slot: 'locked', note: 'Not on Stellar, so it isn’t counted.' }
        : { slot: 'punched', note: formatDateTime(new Date(record.time)) }),
    })),
    ...pending.map((item): Line => ({ key: item.transactionHash, type: item.type, slot: 'ready', note: 'Waiting for Stellar. Not counted yet.' })),
  ].reverse()
}

/** One line opens at a time, to show everything that record holds. */
function Records({ state, left }: { state: ActivityState; left: Set<string> }) {
  const wide = useWide()
  const lines = linesOf(state, left)
  const [open, setOpen] = useState<string | null>(null)
  // Only a record that arrives while someone is looking prints itself.
  const [seen] = useState(() => new Set(lines.map((line) => line.key)))
  const counted = state.events.filter((event) => !left.has(event.eventId))
  const title = state.events.length ? 'Your records' : 'What gets recorded'
  const list = (
    <>
      {state.events.length > 0 && <Tally events={counted} />}
      <ul className="log-lines">
        {lines.map((line) => (
          <LogLine key={line.key} line={line} fresh={!line.sample && !seen.has(line.key)} open={open === line.key} onToggle={() => setOpen(open === line.key ? null : line.key)} />
        ))}
      </ul>
    </>
  )
  return wide
    ? <OpenSlip label={title} header={<><h2 className="t-title m0">{title}</h2>{counted.length > 0 && <span className="t-amount">{counted.length}</span>}</>}>{list}</OpenSlip>
    : <PayrollPaper>{list}</PayrollPaper>
}

function LogLine({ line, fresh, open, onToggle }: { line: Line; fresh: boolean; open: boolean; onToggle: () => void }) {
  const details = useId()
  const words = (
    <>
      <PunchSlot state={line.slot} />
      <span className="log-line-text">
        <span className="t-subtitle">{KINDS[line.type].title}</span>
        <span className="t-body-sm">{line.note}</span>
      </span>
    </>
  )
  // Until Stellar confirms it there is no record to open.
  if (!line.record) return <li className="log-line"><div className="log-line-row" role="status">{words}</div></li>
  return (
    <li className={`log-line ${fresh ? 'is-new' : ''}`}>
      <button type="button" className="log-line-row" aria-expanded={open} aria-controls={details} onClick={onToggle}>
        {words}
        <ChevronDown size={20} className={open ? 'open' : ''} />
      </button>
      <Collapse open={open}>
        <div id={details} className="log-details">{open && <RecordDetails record={line.record} sample={line.sample} />}</div>
      </Collapse>
    </li>
  )
}

/** Every field of one record, so people can see exactly what is kept. */
function RecordDetails({ record, sample }: { record: ActivityEvent; sample?: boolean }) {
  return (
    <>
      {sample && <p className="t-body-sm m0 log-sample">A sample, with everything a record holds.</p>}
      <dl className="log-fields">
        {sample && <div><dt>Time</dt><dd>{formatDateTime(new Date(record.time))}</dd></div>}
        <div><dt>Wallet</dt><dd>{WALLETS[record.wallet]}</dd></div>
        <div><dt>Network</dt><dd>Testnet</dd></div>
        {record.transactionHash && <div><dt>Transaction</dt><dd><KeyText value={record.transactionHash} copyable={!sample} /></dd></div>}
        <div><dt>Session ID</dt><dd><KeyText value={record.sessionId} copyable={!sample} /></dd></div>
        <div><dt>Event ID</dt><dd><KeyText value={record.eventId} copyable={!sample} /></dd></div>
      </dl>
      {!sample && record.transactionHash && <ExternalLink href={explorer.transaction(record.transactionHash)} label="See the receipt" />}
    </>
  )
}
