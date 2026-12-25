import { walletName } from '../../lib/wallets/names'
import { formatAmount } from '../../state/amount'
import { explorer } from '../../state/config'
import type { PayrollProof, RegistryRecord } from '../../state/payroll-form'
import { useWallet } from '../../state/wallet'
import { ExternalLink } from '../../ui/ExternalLink'
import { formatDateTime } from '../../ui/format'
import { KeyText } from '../../ui/KeyText'
import { ClaimedStamp, PaperHeader, PayrollPaper, PunchSlot } from '../../ui/Paper'

/** The receipt stub printed after a payroll is locked. Beside a slip that already carries the stamp, it doesn't need its own. */
export function PayrollProofCard({ proof, registry, stamped, onAddToRegistry }: {
  proof: PayrollProof; registry: RegistryRecord | null; stamped: boolean; onAddToRegistry: () => void
}) {
  const rows: [string, string][] = [
    ['Total locked', `${formatAmount(proof.total)} ${proof.asset}`],
    ['Payouts created', `${proof.balanceCount}`],
    ['Employees', `${proof.employeeCount}`],
    ['Payouts each', `${proof.payouts}`],
    ['First payday', formatDateTime(proof.firstUnlock)],
  ]
  return (
    <PayrollPaper className="is-printing" header={<PaperHeader title="Payroll locked on Stellar Testnet" trailing={stamped && <ClaimedStamp label="Locked" />} />}>
      {rows.map(([label, value]) => (
        <div key={label} className="proof-row">
          <span className="t-body-sm">{label}</span>
          <span className="t-figures">{value}</span>
        </div>
      ))}
      <div className="proof-links">
        <div className="proof-record">
          <span className="proof-record-head t-caption">Payroll transaction</span>
          <KeyText value={proof.hash} edge={8} />
          <ExternalLink href={explorer.transaction(proof.hash)} label="Verify on Stellar Expert" />
        </div>
        {registry && <RegistryLine registry={registry} onAdd={onAddToRegistry} />}
      </div>
    </PayrollPaper>
  )
}

/** The payroll's registry record, catching up on its own on a receipt that is already final. */
function RegistryLine({ registry, onAdd }: { registry: RegistryRecord; onAdd: () => void }) {
  const { session } = useWallet()
  const wallet = session ? walletName(session.kind) : 'your wallet'
  const { status } = registry
  const says = {
    offered: `Optional: say yes once more in ${wallet} for a public record.`,
    approval: `Approve once more in ${wallet} to add it.`,
    recording: 'Adding it now. You don’t have to wait.',
    recorded: 'Added.',
    declined: 'Not added. Your payroll is locked either way.',
    failed: 'That didn’t go through. Your payroll is locked either way.',
  }
  return (
    <div className="proof-record">
      <div className="proof-record-head">
        <span className="t-caption">Soroban payroll registry</span>
        <span className="proof-registry-line" role="status">
          <PunchSlot state={status === 'recorded' ? 'punched' : status === 'approval' || status === 'recording' ? 'working' : 'locked'} />
          <span className="t-label">
            {says[status]}
            {(status === 'offered' || status === 'declined' || status === 'failed') && <> <button type="button" className="text-button" onClick={onAdd}>{status === 'failed' ? 'Try again' : 'Add it'}</button></>}
          </span>
        </span>
      </div>
      {registry.status === 'recorded' && (
        <>
          <KeyText value={registry.contractId} edge={8} />
          <ExternalLink href={explorer.transaction(registry.hash)} label="Verify registry proof" />
        </>
      )}
    </div>
  )
}
