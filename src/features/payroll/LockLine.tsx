import { useEffect, useRef, type ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'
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

/** What went wrong and what to do about it, in the same voice as a typed answer's: red, and one shake each time it happens. */
export function Trouble({ text, trigger, children }: { text: string; trigger: unknown; children?: ReactNode }) {
  const line = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const node = line.current
    if (!node) return
    node.classList.remove('shake')
    void node.offsetWidth // restart the animation
    node.classList.add('shake')
  }, [trigger])
  return (
    <span ref={line} className="lock-trouble" role="alert">
      <CircleAlert size={18} />
      <span>{text}{children && <> {children}</>}</span>
    </span>
  )
}
