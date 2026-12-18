import { Wallet } from 'lucide-react'
import { PingDot, Tilt3D } from './Motion'
import { PayrollPaper } from './Paper'

/** Sweldo's violet tile, as a wallet you can tip in the light. */
export function WalletTile() {
  return (
    <Tilt3D maxTilt={18} baseX={8} radius={28} className="wallet-tile-tilt">
      <span className="wallet-tile">
        <Wallet size={46} color="#fff" strokeWidth={1.75} />
        <span className="wallet-tile-ping"><PingDot color="#fff" size={9} /></span>
      </span>
    </Tilt3D>
  )
}

/** A slip with nothing on it yet. */
export function BlankSlip() {
  return <PayrollPaper className="blank-slip"><span /><span /><span /><span /></PayrollPaper>
}
