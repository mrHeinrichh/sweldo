import { varialIsHere, type WalletKind } from '../../lib/wallets'
import { Guide } from './Guide'
import { APPROVE, APPROVE_IN_BROWSER, APPROVE_ON_PHONE } from './shots'

/** How to say yes to a payroll or a claim, for the wallet it's waiting in. xBull's screens aren't drawn, so it has none. */
export function approveGuide(kind: WalletKind | undefined) {
  if (kind === 'freighter-extension') return <Guide shots={APPROVE_IN_BROWSER} device="window" label="How to approve it in Varial" />
  if (kind === 'freighter-mobile') return <Guide shots={varialIsHere() ? APPROVE : APPROVE_ON_PHONE} label="How to approve it in Varial" />
  return null
}
