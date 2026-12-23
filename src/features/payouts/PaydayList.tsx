import { useEffect, useRef } from 'react'
import { formatMoney } from '../../state/amount'
import { formatDayTime } from '../../ui/format'
import { PunchSlot } from '../../ui/Paper'
import { Slip } from '../../ui/Stage'
import type { Payday } from './EmployeePage'

const SLOT = { claimed: 'punched', ready: 'ready', locked: 'locked' } as const

/** The whole schedule beside the wheel on wide screens. Pick a line and the wheel turns to it. */
export function PaydayList({ paydays, index, onPick, total }: { paydays: Payday[]; index: number; onPick: (index: number) => void; total: string }) {
  const lines = useRef<HTMLDivElement>(null)
  useEffect(() => {
    lines.current?.children[index]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [index])
  return (
    <Slip label="Every payday" count={paydays.length} scrolls header={<><span className="t-title">Every payday</span><span className="t-amount">{total}</span></>}>
      {() => (
        <div className="payday-lines" ref={lines}>
          {paydays.map((payday, i) => (
            <button key={payday.payout.balanceId} type="button" className={`slip-line payday-line ${i === index ? 'is-current' : ''}`} aria-current={i === index ? 'true' : undefined} onClick={() => onPick(i)}>
              <PunchSlot state={SLOT[payday.status]} />
              <span className="t-figures">{payday.at ? formatDayTime(payday.at) : 'Any time'}</span>
              <span className="t-figures payday-line-amount">{formatMoney(payday.payout.amount)} {payday.payout.assetCode}</span>
            </button>
          ))}
        </div>
      )}
    </Slip>
  )
}
