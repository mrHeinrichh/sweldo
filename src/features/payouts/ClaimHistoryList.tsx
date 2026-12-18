import { formatAmount } from '../../state/amount'
import { explorer } from '../../state/config'
import { claimProofKey, type ClaimRecord } from '../../state/payouts'
import { ExternalLink } from '../../ui/ExternalLink'
import { formatDateTime, shortKey } from '../../ui/format'
import { PayrollPaper, PunchSlot } from '../../ui/Paper'

/** Completed claims for this wallet, each punched through and linked to its transaction. */
export function ClaimHistoryList({ history, assetLabel, freshKey }: { history: ClaimRecord[]; assetLabel: string; freshKey: string | null }) {
  return (
    <div className="claimed-list">
      <PayrollPaper>
        {history.map((record) => (
          <div key={claimProofKey(record)} className={`claimed-line ${claimProofKey(record) === freshKey ? 'is-new' : ''}`}>
            <PunchSlot state="punched" />
            <span className="claimed-text">
              <span className="t-figures">{record.amount ? `${formatAmount(record.amount)} ${record.asset ?? assetLabel}` : 'Payroll payout'}</span>
              <span className="t-caption">{formatDateTime(new Date(record.claimedAt))}</span>
            </span>
            {record.transactionHash
              ? <ExternalLink href={explorer.transaction(record.transactionHash)} label="Receipt" small />
              : record.balanceId && <span className="t-mono">{shortKey(record.balanceId, 6)}</span>}
          </div>
        ))}
      </PayrollPaper>
    </div>
  )
}
