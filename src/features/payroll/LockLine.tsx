import { MOST_AT_ONCE } from '../../lib/refill'
import { payrollNeeds } from '../../lib/wallet-funds'
import { useAccount } from '../../state/account'
import { usePayrollForm } from '../../state/payroll-form'
import { useRefill } from '../../state/refill'
import { FundingBreakdown } from './FundingBreakdown'

/** Whether this wallet can pay for it all: one line, and the numbers behind it. */
export function Coverage() {
  const { cover, totalLockedUnits, balanceCount } = usePayrollForm()
  const { balances, asset, assetCode, checkedAt, checking, unanswered, refresh } = useAccount()
  const { gives } = useRefill()
  const isFree = cover?.freeXlmCovers ? 'XLM' : gives && cover?.short?.of === 'asset' && cover.short.units <= MOST_AT_ONCE ? assetCode : null
  return (
    <FundingBreakdown
      funds={balances && payrollNeeds(balances, { total: totalLockedUnits, paydays: balanceCount, native: asset.isNative() })}
      cover={cover}
      asset={assetCode}
      isFree={isFree}
      checkedAt={checkedAt}
      checking={checking}
      unanswered={unanswered}
      onRefresh={refresh}
    />
  )
}
