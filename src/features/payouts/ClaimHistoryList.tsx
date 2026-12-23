import { formatMoney } from '../../state/amount'
import { explorer } from '../../state/config'
import { claimProofKey, type ClaimRecord } from '../../state/payouts'
import { ExternalLink } from '../../ui/ExternalLink'
import { formatDateTime, shortKey } from '../../ui/format'
import { useWide } from '../../ui/hooks'
import { PayrollPaper, PunchSlot } from '../../ui/Paper'
import { OpenSlip } from '../../ui/Stage'

/** Completed claims for this wallet, each punched through and linked to its transaction. */
export function ClaimHistoryList({ history, assetLabel, freshKey }: { history: ClaimRecord[]; assetLabel: string; freshKey: string | null }) {
  const wide = useWide()
  const lines = history.map((record) => (
    <div key={claimProofKey(record)} className={`claimed-line ${claimProofKey(record) === freshKey ? 'is-new' : ''}`}>
      <PunchSlot state="punched" />
      <span className="claimed-text">
        <span className="t-figures">{record.amount ? `${formatMoney(record.amount)} ${record.asset ?? assetLabel}` : 'Payroll payout'}</span>
        <span className="t-caption">{formatDateTime(new Date(record.claimedAt))}</span>
      </span>
      {record.transactionHash
        ? <ExternalLink href={explorer.transaction(record.transactionHash)} label="Receipt" small />
        : record.balanceId && <span className="t-mono">{shortKey(record.balanceId, 6)}</span>}
    </div>
  ))
  return wide
    ? <OpenSlip label="Claimed paydays" header={<><span className="t-title">Claimed</span><span className="t-amount">{history.length}</span></>}>{lines}</OpenSlip>
    : <PayrollPaper>{lines}</PayrollPaper>
}
