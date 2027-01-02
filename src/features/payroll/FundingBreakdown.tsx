import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, RefreshCw } from 'lucide-react'
import type { PayrollCover, PayrollNeed, PayrollNeeds } from '../../lib/wallet-funds'
import { formatUnits, roughUnits } from '../../state/amount'
import { IconButton } from '../../ui/Button'
import { formatClock } from '../../ui/format'
import { useReducedMotion } from '../../ui/hooks'
import { Collapse } from '../../ui/Notice'
import { PunchSlot } from '../../ui/Paper'
import './funds.css'

type Props = {
  /** Null until Stellar has said what the wallet holds. */
  funds: PayrollNeeds | null
  cover: PayrollCover | null
  /** The code of the asset the payroll is paid in. */
  asset: string
  /** What is missing, when the button under it gives it away: "XLM" or the payroll's asset. */
  isFree?: string | null
  checkedAt: number | null
  checking: boolean
  unanswered: boolean
  onRefresh: () => void
}

/** How long the numbers take to unfold. */
const UNFOLD_MS = 280

/**
 * Right above the last button: whether the wallet covers the payroll, in one line, with what is missing in it. Tapped, it
 * opens into the subtraction behind it, pay and XLM apart: what it takes, what the wallet can spend, what is left or
 * missing. It never opens by itself: there's no room for it beside the payroll on most screens.
 */
export function FundingBreakdown({ funds, cover, asset, isFree, checkedAt, checking, unanswered, onRefresh }: Props) {
  const numbers = useId()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const still = useReducedMotion()
  // They push the button down. Once they have, both are brought into view.
  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => box.current?.closest('.question-foot')?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' }), still ? 0 : UNFOLD_MS)
    return () => window.clearTimeout(timer)
  }, [open, still])

  if (!funds || !cover || checkedAt === null) {
    return unanswered && !checking
      ? <>Stellar didn’t answer, so your balance isn’t checked yet. <button type="button" className="sw-link funds-again" onClick={onRefresh}>Check again</button></>
      : <>Checking this wallet’s Testnet balance.</>
  }

  const time = formatClock(new Date(checkedAt))
  const code = (need: PayrollNeed) => (need.of === 'xlm' ? 'XLM' : asset)
  const missing = funds.needs.filter((need) => need.shortfall > 0n).map((need) => `${formatUnits(need.shortfall)} ${code(need)}`)
  return (
    <div className="funds-detail" ref={box}>
      <button type="button" className={`funds-line ${unanswered || missing.length ? 'is-short' : ''}`} aria-expanded={open} aria-controls={numbers} onClick={() => setOpen(!open)}>
        <span>
          {unanswered
            ? `Stellar didn’t answer just now. Your balance is from ${time}.`
            : missing.length
              ? `Short by ${missing.join(' and ')}.${isFree ? ` More test ${isFree} is free, and has no real value.` : ''}`
              : `Your wallet covers it, with ${roughUnits(cover.spare, 'less')} ${asset} to spare.`}
        </span>
        <ChevronDown size={20} className={open ? 'open' : ''} aria-hidden />
      </button>
      <Collapse open={open}>
        <div id={numbers} className={`funds ${unanswered ? 'is-old' : ''}`} inert={!open}>
          {funds.needs.map((need) => (
            <div key={need.of} className="funds-need">
              <span className="funds-strip"><PunchSlot state={unanswered || need.shortfall > 0n ? 'locked' : 'punched'} /></span>
              <dl>
                {subtraction(funds, need).map(({ what, amount, kind }) => (
                  <div key={what} className={kind}><dt>{what}</dt><dd>{formatUnits(amount)} {code(need)}</dd></div>
                ))}
              </dl>
            </div>
          ))}
          <div className="funds-foot">
            <p>Stellar holds 1 XLM for each payday until it’s claimed. <span role="status">{unanswered ? `Not checked since ${time}.` : `Checked at ${time}.`}</span></p>
            <IconButton icon={<RefreshCw />} label="Check the ledger again" loading={checking} onClick={onRefresh} size={44} />
          </div>
        </div>
      </Collapse>
    </div>
  )
}

type Line = { what: string; amount: bigint; kind?: string }

/** What it takes, what there is to spend, and what that leaves. */
function subtraction({ payroll, reserves, fees, needs }: PayrollNeeds, need: PayrollNeed): Line[] {
  const onlyXlm = needs.length === 1
  const lines: (Line | false)[] = [
    (onlyXlm || need.of === 'asset') && { what: 'Payroll', amount: payroll, kind: 'is-need' },
    need.of === 'xlm' && { what: 'Reserves and fees', amount: reserves + fees, kind: 'is-need' },
    onlyXlm && { what: 'Total', amount: need.required, kind: 'is-need is-total' },
    { what: 'You can spend', amount: need.available },
    need.shortfall > 0n ? { what: 'Short', amount: need.shortfall, kind: 'is-short' } : { what: 'Left over', amount: need.available - need.required },
  ]
  return lines.filter((line) => line !== false)
}
