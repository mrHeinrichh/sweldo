import { payrollNeeds } from '../../lib/wallet-funds'
import { useAccount } from '../../state/account'
import { usePayrollForm } from '../../state/payroll-form'
import { FundingBreakdown } from './FundingBreakdown'

/** Whether this wallet can pay for it all: one line, and the numbers behind it. */
export function Coverage() {
  const { cover, totalLockedUnits, balanceCount } = usePayrollForm()
  const { balances, asset, assetCode, checkedAt, checking, unanswered, refresh } = useAccount()
  return (
    <FundingBreakdown
      funds={balances && payrollNeeds(balances, { total: totalLockedUnits, paydays: balanceCount, native: asset.isNative() })}
      cover={cover}
      asset={assetCode}
      checkedAt={checkedAt}
      checking={checking}
      unanswered={unanswered}
      onRefresh={refresh}
    />
  )
}
