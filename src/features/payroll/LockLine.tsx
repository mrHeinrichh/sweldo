import { useAccount } from '../../state/account'
import { formatUnits, roughUnits } from '../../state/amount'
import { usePayrollForm } from '../../state/payroll-form'

/** Whether this wallet can pay for it all, said in one line. */
export function Coverage() {
  const { cover } = usePayrollForm()
  const { assetCode } = useAccount()
  if (!cover) return <>Checking this wallet’s Testnet balance.</>
  if (!cover.short) return <>Your wallet covers it, with {roughUnits(cover.spare, 'less')} {assetCode} to spare.</>
  const by = `Short by ${roughUnits(cover.short.units, 'more')} ${cover.short.of === 'xlm' ? 'XLM' : assetCode}`
  return (
    <span className="is-short">
      {cover.freeXlmCovers
        ? `${by}. More test XLM is free, and has no real value.`
        : cover.short.of === 'xlm'
          ? `${by}, counting the ${formatUnits(cover.reserves)} XLM Stellar holds until each payday is claimed.`
          : `${by}.`}
    </span>
  )
}
